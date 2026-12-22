import fs from 'fs';
import path from 'path';
import { spawn, execSync, ChildProcess } from 'child_process';
import { CONFIG } from '../config.js';

export interface IImageServiceHealth {
  status: string;
  service: string;
  port: number;
  modules?: string[];
  gpu?: {
    available: boolean;
    device_name?: string | null;
    vram_used_mb?: number | null;
    vram_total_mb?: number | null;
  };
  inpaint?: {
    loaded: boolean;
    provider: 'cuda' | 'cpu' | null;
    device_name?: string | null;
    model_path: string;
    model_available: boolean;
    idle_unload_seconds: number;
    last_error?: string | null;
    cuda_available?: boolean;
  };
}

const STARTUP_TIMEOUT_MS = 20_000;
const STARTUP_COOLDOWN_MS = 60_000;
const POLL_INTERVAL_MS = 400;

let imageProcess: ChildProcess | null = null;
let startingPromise: Promise<{ health: IImageServiceHealth | null; reason?: string }> | null = null;
let startupCooldownUntil = 0;
let lastStartupError: string | undefined;
let cleanupRegistered = false;

export function getImageServiceDirectory(): string {
  const candidates = [
    path.resolve(process.cwd(), 'services/image'),
    path.resolve(process.cwd(), '../image'),
    path.resolve(__dirname, '../../../image'),
    path.resolve(__dirname, '../../../../services/image'),
    'D:\\code\\tool\\ai-video-production-pipline-studio\\services\\image',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir) && fs.existsSync(path.join(dir, 'app', 'main.py'))) {
      return dir;
    }
  }
  return candidates[0];
}

function getImageServicePythonPath(imageDir: string): string {
  if (process.platform === 'win32') {
    return path.join(imageDir, 'venv', 'Scripts', 'python.exe');
  }
  return path.join(imageDir, 'venv', 'bin', 'python');
}

export function isImageServiceInstalled(): boolean {
  const imageDir = getImageServiceDirectory();
  return (
    fs.existsSync(path.join(imageDir, 'app', 'main.py')) &&
    fs.existsSync(getImageServicePythonPath(imageDir))
  );
}

function killSpawnedProcess(): void {
  if (!imageProcess || !imageProcess.pid) return;
  const pid = imageProcess.pid;
  imageProcess = null;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
    } else {
      process.kill(pid, 'SIGTERM');
    }
  } catch {
    // Process may already have exited
  }
}

function registerExitCleanup(): void {
  if (cleanupRegistered) return;
  cleanupRegistered = true;
  process.once('exit', killSpawnedProcess);
  process.once('SIGINT', () => {
    killSpawnedProcess();
    process.exit(0);
  });
  process.once('SIGTERM', () => {
    killSpawnedProcess();
    process.exit(0);
  });
}

export async function checkImageServiceHealth(
  timeoutMs: number = 800
): Promise<IImageServiceHealth | null> {
  const baseUrl = CONFIG.IMAGE_SERVICE_URL.replace(/\/+$/, '');
  try {
    const res = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as IImageServiceHealth;
  } catch {
    return null;
  }
}

export function getLastImageServiceError(): string | undefined {
  return lastStartupError;
}

export async function ensureImageServiceRunning(): Promise<{
  health: IImageServiceHealth | null;
  reason?: string;
}> {
  const existing = await checkImageServiceHealth(800);
  if (existing) {
    lastStartupError = undefined;
    return { health: existing };
  }

  if (!CONFIG.IMAGE_SERVICE_AUTO_START) {
    return {
      health: null,
      reason: `services/image chưa chạy trên ${CONFIG.IMAGE_SERVICE_URL} (auto-start đang tắt)`,
    };
  }

  if (Date.now() < startupCooldownUntil) {
    return {
      health: null,
      reason: lastStartupError || 'services/image đang trong thời gian chờ thử lại sau lỗi khởi động',
    };
  }

  if (!isImageServiceInstalled()) {
    const msg = 'Chưa cài đặt môi trường Python tại services/image/venv';
    lastStartupError = msg;
    return { health: null, reason: msg };
  }

  if (startingPromise) {
    return startingPromise;
  }

  startingPromise = (async () => {
    const imageDir = getImageServiceDirectory();
    const pythonExe = getImageServicePythonPath(imageDir);
    registerExitCleanup();

    console.log(
      `[Image Service] Auto-starting services/image on port ${CONFIG.IMAGE_SERVICE_PORT}...`
    );

    const spawned = spawn(
      pythonExe,
      [
        '-m',
        'uvicorn',
        'app.main:app',
        '--host',
        '127.0.0.1',
        '--port',
        String(CONFIG.IMAGE_SERVICE_PORT),
      ],
      {
        cwd: imageDir,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PYTHONUTF8: '1',
          PYTHONIOENCODING: 'utf-8',
          IMAGE_PORT: String(CONFIG.IMAGE_SERVICE_PORT),
          LAMA_MODEL_PATH: CONFIG.LAMA_MODEL_PATH,
          LAMA_IDLE_UNLOAD_SECONDS: String(CONFIG.LAMA_IDLE_UNLOAD_SECONDS),
        },
      }
    );

    imageProcess = spawned;
    let stderrTail = '';
    spawned.stdout?.on('data', (chunk) => {
      const line = chunk.toString().trim();
      if (line) console.log(`[Image Service] ${line}`);
    });
    spawned.stderr?.on('data', (chunk) => {
      const text = chunk.toString();
      stderrTail = (stderrTail + text).slice(-600);
      const line = text.trim();
      if (line) console.warn(`[Image Service] ${line}`);
    });

    let exitedEarly = false;
    let exitCode: number | null = null;
    spawned.once('exit', (code) => {
      exitedEarly = true;
      exitCode = code;
      if (imageProcess === spawned) {
        imageProcess = null;
      }
    });
    spawned.once('error', (err) => {
      exitedEarly = true;
      stderrTail = err.message;
      if (imageProcess === spawned) {
        imageProcess = null;
      }
    });

    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (exitedEarly) {
        const msg = `services/image thoát sớm (code=${exitCode}): ${stderrTail.trim() || 'không rõ nguyên nhân'}`;
        lastStartupError = msg;
        startupCooldownUntil = Date.now() + STARTUP_COOLDOWN_MS;
        return { health: null, reason: msg };
      }
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      const health = await checkImageServiceHealth(800);
      if (health) {
        lastStartupError = undefined;
        startupCooldownUntil = 0;
        console.log(
          `[Image Service] Ready on ${CONFIG.IMAGE_SERVICE_URL} (GPU: ${health.gpu?.device_name || 'unknown'})`
        );
        return { health };
      }
    }

    const msg = `Quá thời gian chờ (${STARTUP_TIMEOUT_MS / 1000}s) khi khởi động services/image`;
    lastStartupError = msg;
    startupCooldownUntil = Date.now() + STARTUP_COOLDOWN_MS;
    return { health: null, reason: msg };
  })();

  try {
    return await startingPromise;
  } finally {
    startingPromise = null;
  }
}

export async function unloadImageServiceLama(): Promise<boolean> {
  const baseUrl = CONFIG.IMAGE_SERVICE_URL.replace(/\/+$/, '');
  try {
    const res = await fetch(`${baseUrl}/inpaint/unload`, {
      method: 'POST',
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function stopImageService(): Promise<void> {
  const baseUrl = CONFIG.IMAGE_SERVICE_URL.replace(/\/+$/, '');
  try {
    await fetch(`${baseUrl}/system/shutdown`, {
      method: 'POST',
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    // Ignore if offline
  }
  await new Promise((r) => setTimeout(r, 400));
  killSpawnedProcess();
}
