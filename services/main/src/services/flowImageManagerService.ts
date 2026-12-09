import fs from 'fs';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import { CONFIG } from '../config.js';

export interface IFlowImageStatus {
  online: boolean;
  status: 'offline' | 'starting' | 'online' | 'stopping';
  port: number;
  busy?: boolean;
  browser_open?: boolean;
  current_flow_project_id?: string | null;
  auth_window_open?: boolean;
  profile_exists?: boolean;
  default_flow_url?: string;
  pid?: number | null;
}

export interface IStartFlowImageOptions {
  startupFlowUrl?: string;
  defaultFlowUrl?: string;
}

let flowProcess: ChildProcess | null = null;
let currentStatus: 'offline' | 'starting' | 'online' | 'stopping' = 'offline';
const MAX_LOGS = 200;
let flowLogs: string[] = [];

export function appendFlowLog(text: string): void {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const ts = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  for (const line of lines) {
    flowLogs.push(`[${ts}] ${line}`);
  }
  if (flowLogs.length > MAX_LOGS) {
    flowLogs = flowLogs.slice(-MAX_LOGS);
  }
}

export function getFlowLogs(): string[] {
  return [...flowLogs];
}

export function clearFlowLogs(): void {
  flowLogs = [];
}

export function getFlowImageDirectory(): string {
  const candidates = [
    path.resolve(process.cwd(), 'services/flow-image'),
    path.resolve(process.cwd(), '../flow-image'),
    path.resolve(__dirname, '../../../flow-image'),
    path.resolve(__dirname, '../../../../services/flow-image'),
    'D:\\code\\tool\\ai-video-production-pipline-studio\\services\\flow-image',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir) && fs.existsSync(path.join(dir, 'run.bat'))) {
      return dir;
    }
  }
  return candidates[0];
}

export async function getFlowImageStatus(): Promise<IFlowImageStatus> {
  const baseUrl = CONFIG.FLOW_IMAGE_SERVICE_URL.replace(/\/+$/, '');
  try {
    const res = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<IFlowImageStatus>;
      currentStatus = 'online';
      return {
        online: true,
        status: 'online',
        port: 8001,
        busy: Boolean(data.busy),
        browser_open: Boolean(data.browser_open),
        current_flow_project_id: data.current_flow_project_id || null,
        auth_window_open: Boolean(data.auth_window_open),
        profile_exists: Boolean(data.profile_exists),
        default_flow_url: data.default_flow_url || 'https://flow.google.com/',
        pid: flowProcess?.pid || null,
      };
    }
  } catch {
    // Service offline
  }

  if (currentStatus === 'starting') {
    return {
      online: false,
      status: 'starting',
      port: 8001,
      pid: flowProcess?.pid || null,
    };
  }

  currentStatus = 'offline';
  return {
    online: false,
    status: 'offline',
    port: 8001,
    pid: null,
  };
}

export async function startFlowImageService(options?: IStartFlowImageOptions): Promise<{
  success: boolean;
  message: string;
  status: IFlowImageStatus;
}> {
  const existing = await getFlowImageStatus();
  if (existing.online) {
    if (options?.startupFlowUrl && !existing.busy) {
      try {
        await openFlowAuthWindow(options.startupFlowUrl);
      } catch {
        // Ignore if focusing fails while online
      }
    }
    return {
      success: true,
      message: 'Flow Image Microservice đang chạy sẵn trên cổng 8001.',
      status: await getFlowImageStatus(),
    };
  }

  const dir = getFlowImageDirectory();
  const batPath = path.join(dir, 'run.bat');
  if (!fs.existsSync(batPath)) {
    return {
      success: false,
      message: `Không tìm thấy file run.bat tại ${dir}`,
      status: existing,
    };
  }

  currentStatus = 'starting';
  appendFlowLog('[Flow Manager] Đang khởi động Flow Image Microservice & mở Chrome vào Google Flow...');

  flowProcess = spawn('cmd.exe', ['/c', 'run.bat', 'silent'], {
    cwd: dir,
    detached: false,
    windowsHide: true,
    env: {
      ...process.env,
      ...(options?.defaultFlowUrl ? { FLOW_DEFAULT_URL: options.defaultFlowUrl } : {}),
      ...(options?.startupFlowUrl ? { FLOW_STARTUP_URL: options.startupFlowUrl } : {}),
    },
  });

  flowProcess.stdout?.on('data', (chunk: Buffer) => {
    appendFlowLog(chunk.toString('utf-8'));
  });
  flowProcess.stderr?.on('data', (chunk: Buffer) => {
    appendFlowLog(chunk.toString('utf-8'));
  });
  flowProcess.on('error', (err) => {
    appendFlowLog(`[LỖI TIẾN TRÌNH] ${err.message}`);
    currentStatus = 'offline';
  });
  flowProcess.on('exit', (code) => {
    appendFlowLog(`[Flow Process] Tiến trình kết thúc với mã: ${code}`);
    flowProcess = null;
    currentStatus = 'offline';
  });

  const baseUrl = CONFIG.FLOW_IMAGE_SERVICE_URL.replace(/\/+$/, '');
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) {
        const finalStatus = await getFlowImageStatus();
        appendFlowLog('[Flow Manager] Flow Image Microservice đã online trên cổng 8001!');
        return {
          success: true,
          message: 'Khởi động Flow Image Microservice thành công.',
          status: finalStatus,
        };
      }
    } catch {
      // waiting
    }
  }

  return {
    success: false,
    message: 'Quá thời gian chờ (20s) khởi động Flow Image Microservice.',
    status: await getFlowImageStatus(),
  };
}

export async function stopFlowImageService(): Promise<{
  success: boolean;
  message: string;
  status: IFlowImageStatus;
}> {
  const baseUrl = CONFIG.FLOW_IMAGE_SERVICE_URL.replace(/\/+$/, '');
  currentStatus = 'stopping';
  try {
    await fetch(`${baseUrl}/system/shutdown`, {
      method: 'POST',
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // ignore
  }

  if (flowProcess && !flowProcess.killed) {
    try {
      flowProcess.kill();
    } catch {
      // ignore
    }
    flowProcess = null;
  }

  currentStatus = 'offline';
  appendFlowLog('[Flow Manager] Đã dừng Flow Image Microservice.');
  return {
    success: true,
    message: 'Đã dừng Flow Image Microservice.',
    status: await getFlowImageStatus(),
  };
}

export async function openFlowAuthWindow(flowUrl?: string): Promise<{
  success: boolean;
  message: string;
}> {
  const baseUrl = CONFIG.FLOW_IMAGE_SERVICE_URL.replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/auth/open`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ flowUrl }),
    signal: AbortSignal.timeout(10000),
  });
  const data = (await res.json()) as { success?: boolean; message?: string; detail?: string };
  if (!res.ok) {
    throw new Error(data.detail || data.message || `HTTP ${res.status}`);
  }
  return {
    success: Boolean(data.success ?? true),
    message: data.message || 'Đã mở cửa sổ Chrome đăng nhập Google Flow.',
  };
}

export async function closeFlowAuthWindow(): Promise<{
  success: boolean;
  message: string;
}> {
  const baseUrl = CONFIG.FLOW_IMAGE_SERVICE_URL.replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/auth/close`, {
    method: 'POST',
    signal: AbortSignal.timeout(5000),
  });
  const data = (await res.json()) as { success?: boolean; message?: string; detail?: string };
  if (!res.ok) {
    throw new Error(data.detail || data.message || `HTTP ${res.status}`);
  }
  return {
    success: Boolean(data.success ?? true),
    message: data.message || 'Đã đóng cửa sổ đăng nhập.',
  };
}
