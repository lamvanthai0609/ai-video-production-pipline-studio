import fs from 'fs';
import path from 'path';
import { spawn, exec, ChildProcess } from 'child_process';
import { ITTSStatus, ITTSGpuInfo, ITTSOutputsInfo, ITTSOutputsClearResult } from '../types/index.js';

let ttsProcess: ChildProcess | null = null;
let currentMode: 'bat' | 'docker' | null = null;
let currentStatus: 'offline' | 'starting' | 'online' | 'stopping' = 'offline';

const MAX_LOGS = 250;
let ttsLogs: string[] = [];

export function appendTtsLog(text: string): void {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const timestamp = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  for (const line of lines) {
    ttsLogs.push(`[${timestamp}] ${line}`);
  }
  if (ttsLogs.length > MAX_LOGS) {
    ttsLogs = ttsLogs.slice(-MAX_LOGS);
  }
}

export function getTtsLogs(): string[] {
  return [...ttsLogs];
}

export function clearTtsLogs(): void {
  ttsLogs = [];
}

export function getTtsDirectory(): string {
  const candidates = [
    path.resolve(process.cwd(), 'services/tts'),
    path.resolve(process.cwd(), '../tts'),
    path.resolve(__dirname, '../../../tts'),
    path.resolve(__dirname, '../../../../services/tts'),
    'D:\\code\\tool\\ai-video-production-pipline-studio\\services\\tts',
  ];

  for (const dir of candidates) {
    if (
      fs.existsSync(dir) &&
      (fs.existsSync(path.join(dir, 'run.bat')) || fs.existsSync(path.join(dir, 'docker-compose.yml')))
    ) {
      return dir;
    }
  }
  return candidates[0];
}

export async function getTTSStatus(): Promise<ITTSStatus> {
  try {
    const res = await fetch('http://127.0.0.1:8000/api/health', {
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      const data = (await res.json()) as { status: string; service: string; gpu: ITTSGpuInfo };
      currentStatus = 'online';
      return {
        online: true,
        status: 'online',
        service: data.service,
        port: 8000,
        mode: currentMode || 'bat',
        gpu: data.gpu,
        pid: ttsProcess?.pid || null,
      };
    }
  } catch (_err) {
    // Service not responding
  }

  if (currentStatus === 'starting') {
    return {
      online: false,
      status: 'starting',
      port: 8000,
      mode: currentMode,
      gpu: null,
      pid: ttsProcess?.pid || null,
    };
  }

  currentStatus = 'offline';
  return {
    online: false,
    status: 'offline',
    port: 8000,
    mode: null,
    gpu: null,
    pid: null,
  };
}

export async function startTTSService(mode: 'bat' | 'docker' = 'bat'): Promise<{
  success: boolean;
  message: string;
  status: ITTSStatus;
}> {
  // Check if already online
  const current = await getTTSStatus();
  if (current.online) {
    appendTtsLog('[TTS Manager] TTS Microservice đã đang hoạt động online.');
    return {
      success: true,
      message: 'TTS Microservice đang hoạt động.',
      status: current,
    };
  }

  currentStatus = 'starting';
  currentMode = mode;
  const ttsDir = getTtsDirectory();
  appendTtsLog(`[TTS Manager] Bắt đầu khởi động TTS Service qua ${mode.toUpperCase()} tại: ${ttsDir}...`);

  if (mode === 'docker') {
    console.log(`[TTS Manager] Khởi động TTS container qua Docker tại: ${ttsDir}`);
    await new Promise<void>((resolve, reject) => {
      exec('docker compose up -d', { cwd: ttsDir }, (err, stdout, stderr) => {
        if (stdout) appendTtsLog(stdout);
        if (stderr) appendTtsLog(stderr);
        if (err) {
          console.error('[TTS Manager] Lỗi docker compose up:', stderr || err.message);
          appendTtsLog(`[LỖI DOCKER] ${err.message}`);
          return reject(new Error(stderr || err.message));
        }
        console.log('[TTS Manager] Docker stdout:', stdout);
        resolve();
      });
    });
  } else {
    // Mode BAT / Silent
    const batPath = path.join(ttsDir, 'run.bat');

    if (!fs.existsSync(batPath)) {
      currentStatus = 'offline';
      const msg = `Không tìm thấy file khởi chạy: ${batPath}`;
      appendTtsLog(`[LỖI] ${msg}`);
      throw new Error(msg);
    }

    console.log(`[TTS Manager] Khởi động TTS qua BAT: ${batPath}`);
    appendTtsLog(`[TTS Manager] Đang thực thi cmd.exe /c run.bat silent...`);

    ttsProcess = spawn('cmd.exe', ['/c', 'run.bat', 'silent'], {
      cwd: ttsDir,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PYTHONUTF8: '1',
        PYTHONIOENCODING: 'utf-8',
      },
    });

    ttsProcess.stdout?.on('data', (chunk) => {
      appendTtsLog(chunk.toString());
    });

    ttsProcess.stderr?.on('data', (chunk) => {
      appendTtsLog(chunk.toString());
    });

    ttsProcess.on('error', (err) => {
      appendTtsLog(`[LỖI TIẾN TRÌNH TTS] ${err.message}`);
    });

    ttsProcess.on('exit', (code) => {
      appendTtsLog(`[TTS Process] Tiến trình kết thúc với mã thoát: ${code}`);
    });
  }

  // Poll for health up to 35 seconds
  const maxAttempts = 35;
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const res = await fetch('http://127.0.0.1:8000/api/health', {
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const data = (await res.json()) as { status: string; service: string; gpu: ITTSGpuInfo };
        currentStatus = 'online';
        const finalStatus: ITTSStatus = {
          online: true,
          status: 'online',
          service: data.service,
          port: 8000,
          mode: currentMode,
          gpu: data.gpu,
          pid: ttsProcess?.pid || null,
        };
        console.log('[TTS Manager] TTS Microservice đã online thành công!');
        appendTtsLog('[TTS Manager] TTS Microservice đã khởi động online thành công trên cổng 8000!');
        return {
          success: true,
          message: 'Khởi động TTS Microservice thành công.',
          status: finalStatus,
        };
      }
    } catch (_e) {
      // Still booting up...
    }
  }

  currentStatus = 'offline';
  appendTtsLog('[TTS Manager] CẢNH BÁO: Quá thời gian chờ (35s) khởi động TTS Microservice. Vui lòng kiểm tra log lỗi.');
  return {
    success: false,
    message: 'Quá thời gian chờ (35s) khởi động TTS Microservice. Vui lòng kiểm tra Python/Docker logs.',
    status: {
      online: false,
      status: 'offline',
      port: 8000,
      mode: currentMode,
      gpu: null,
      pid: null,
    },
  };
}

export async function stopTTSService(): Promise<{
  success: boolean;
  message: string;
  status: ITTSStatus;
}> {
  currentStatus = 'stopping';
  console.log('[TTS Manager] Đang gửi yêu cầu tắt TTS Microservice để giải phóng VRAM GPU...');
  appendTtsLog('[TTS Manager] Đang gửi yêu cầu tắt TTS Microservice để giải phóng GPU VRAM...');

  try {
    await fetch('http://127.0.0.1:8000/api/system/shutdown', {
      method: 'POST',
      signal: AbortSignal.timeout(3000),
    });
  } catch (_e) {
    // Shutdown API triggers process termination shortly
  }

  if (currentMode === 'docker') {
    const ttsDir = getTtsDirectory();
    try {
      await new Promise<void>((resolve) => {
        exec('docker compose down', { cwd: ttsDir }, () => resolve());
      });
    } catch (_e) {
      // Ignore
    }
  }

  // Wait up to 5 seconds to ensure port 8000 is freed
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const res = await fetch('http://127.0.0.1:8000/api/health', {
        signal: AbortSignal.timeout(1000),
      });
      if (!res.ok) break;
    } catch (_err) {
      // Successfully closed
      break;
    }
  }

  if (ttsProcess && !ttsProcess.killed && ttsProcess.pid) {
    try {
      exec(`taskkill /pid ${ttsProcess.pid} /T /F`, () => {});
    } catch (_err) {
      // Ignore
    }
  }

  ttsProcess = null;
  currentMode = null;
  currentStatus = 'offline';

  console.log('[TTS Manager] Đã dừng TTS Microservice và giải phóng VRAM GPU.');
  appendTtsLog('[TTS Manager] Đã dừng TTS Microservice và giải phóng VRAM GPU.');
  return {
    success: true,
    message: 'Đã dừng TTS Microservice và giải phóng bộ nhớ GPU VRAM.',
    status: {
      online: false,
      status: 'offline',
      port: 8000,
      mode: null,
      gpu: null,
      pid: null,
    },
  };
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function getOutputsInfo(): ITTSOutputsInfo {
  const ttsDir = getTtsDirectory();
  const outputsDir = path.join(ttsDir, 'outputs');

  if (!fs.existsSync(outputsDir)) {
    try {
      fs.mkdirSync(outputsDir, { recursive: true });
    } catch (_err) {
      // Ignore
    }
    return {
      sizeBytes: 0,
      sizeFormatted: '0 B',
      fileCount: 0,
      folderPath: outputsDir,
    };
  }

  try {
    const files = fs.readdirSync(outputsDir);
    let totalSize = 0;
    let fileCount = 0;

    for (const file of files) {
      const filePath = path.join(outputsDir, file);
      try {
        const stat = fs.statSync(filePath);
        if (stat.isFile()) {
          totalSize += stat.size;
          fileCount++;
        }
      } catch (_err) {
        // Skip unreadable files
      }
    }

    return {
      sizeBytes: totalSize,
      sizeFormatted: formatBytes(totalSize),
      fileCount,
      folderPath: outputsDir,
    };
  } catch (err: any) {
    return {
      sizeBytes: 0,
      sizeFormatted: '0 B',
      fileCount: 0,
      folderPath: outputsDir,
    };
  }
}

export function clearOutputs(): ITTSOutputsClearResult {
  const ttsDir = getTtsDirectory();
  const outputsDir = path.join(ttsDir, 'outputs');

  if (!fs.existsSync(outputsDir)) {
    return {
      success: true,
      freedBytes: 0,
      freedFormatted: '0 B',
      deletedCount: 0,
    };
  }

  const files = fs.readdirSync(outputsDir);
  let freedBytes = 0;
  let deletedCount = 0;

  for (const file of files) {
    const filePath = path.join(outputsDir, file);
    try {
      const stat = fs.statSync(filePath);
      if (stat.isFile()) {
        const size = stat.size;
        fs.unlinkSync(filePath);
        freedBytes += size;
        deletedCount++;
      }
    } catch (err) {
      console.warn(`[TTS Manager] Không thể xoá file ${filePath}:`, err);
    }
  }

  return {
    success: true,
    freedBytes,
    freedFormatted: formatBytes(freedBytes),
    deletedCount,
  };
}
