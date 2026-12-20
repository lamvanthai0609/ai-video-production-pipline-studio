import fs from 'fs';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import { CONFIG, FlowProfileId, resolveFlowProfile } from '../config.js';

export interface IFlowImageStatus {
  profileId: FlowProfileId;
  label: string;
  online: boolean;
  status: 'offline' | 'starting' | 'online' | 'stopping';
  port: number;
  profile_name?: string;
  profile_dir?: string;
  busy?: boolean;
  browser_open?: boolean;
  current_flow_project_id?: string | null;
  auth_window_open?: boolean;
  profile_exists?: boolean;
  default_flow_url?: string;
  pid?: number | null;
}

export interface IStartFlowImageOptions {
  profileId?: FlowProfileId;
  startupFlowUrl?: string;
  defaultFlowUrl?: string;
}

interface IFlowProfileRuntime {
  process: ChildProcess | null;
  status: 'offline' | 'starting' | 'online' | 'stopping';
  logs: string[];
}

const MAX_LOGS = 200;

const runtimes: Record<FlowProfileId, IFlowProfileRuntime> = {
  profile1: { process: null, status: 'offline', logs: [] },
  profile2: { process: null, status: 'offline', logs: [] },
};

export function appendFlowLog(text: string, profileId: FlowProfileId = 'profile1'): void {
  const runtime = runtimes[profileId];
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const ts = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  for (const line of lines) {
    runtime.logs.push(`[${ts}] ${line}`);
  }
  if (runtime.logs.length > MAX_LOGS) {
    runtime.logs = runtime.logs.slice(-MAX_LOGS);
  }
}

export function getFlowLogs(profileId: FlowProfileId = 'profile1'): string[] {
  return [...runtimes[profileId].logs];
}

export function clearFlowLogs(profileId: FlowProfileId = 'profile1'): void {
  runtimes[profileId].logs = [];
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

export function getFlowProfilesInfo() {
  return Object.values(CONFIG.FLOW_IMAGE_PROFILES);
}

export async function getFlowImageStatus(profileId: FlowProfileId = 'profile1'): Promise<IFlowImageStatus> {
  const profile = resolveFlowProfile(profileId);
  const runtime = runtimes[profile.id];
  const baseUrl = profile.url.replace(/\/+$/, '');

  try {
    const res = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<IFlowImageStatus>;
      runtime.status = 'online';
      return {
        profileId: profile.id,
        label: profile.label,
        online: true,
        status: 'online',
        port: data.port || profile.port,
        profile_name: data.profile_name || profile.profileDirName,
        profile_dir: data.profile_dir,
        busy: Boolean(data.busy),
        browser_open: Boolean(data.browser_open),
        current_flow_project_id: data.current_flow_project_id || null,
        auth_window_open: Boolean(data.auth_window_open),
        profile_exists: Boolean(data.profile_exists),
        default_flow_url: data.default_flow_url || 'https://flow.google.com/',
        pid: runtime.process?.pid || null,
      };
    }
  } catch {
    // Service offline
  }

  if (runtime.status === 'starting') {
    return {
      profileId: profile.id,
      label: profile.label,
      online: false,
      status: 'starting',
      port: profile.port,
      profile_name: profile.profileDirName,
      pid: runtime.process?.pid || null,
    };
  }

  runtime.status = 'offline';
  return {
    profileId: profile.id,
    label: profile.label,
    online: false,
    status: 'offline',
    port: profile.port,
    profile_name: profile.profileDirName,
    pid: null,
  };
}

export async function getAllFlowImageStatuses(): Promise<IFlowImageStatus[]> {
  return Promise.all([
    getFlowImageStatus('profile1'),
    getFlowImageStatus('profile2'),
  ]);
}

export async function startFlowImageService(options?: IStartFlowImageOptions): Promise<{
  success: boolean;
  message: string;
  status: IFlowImageStatus;
}> {
  const profile = resolveFlowProfile(options?.profileId);
  const runtime = runtimes[profile.id];

  const existing = await getFlowImageStatus(profile.id);
  if (existing.online) {
    if (options?.startupFlowUrl && !existing.busy) {
      try {
        await openFlowAuthWindow(options.startupFlowUrl, profile.id);
      } catch {
        // Ignore if focusing fails while online
      }
    }
    return {
      success: true,
      message: `Flow Image Microservice (${profile.label}) đang chạy sẵn trên cổng ${profile.port}.`,
      status: await getFlowImageStatus(profile.id),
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

  const profileDir = path.join(dir, profile.profileDirName);
  if (!fs.existsSync(profileDir)) {
    fs.mkdirSync(profileDir, { recursive: true });
  }

  runtime.status = 'starting';
  appendFlowLog(
    `[Flow Manager] Đang khởi động ${profile.label} (port ${profile.port}, profile: ${profile.profileDirName})...`,
    profile.id
  );

  runtime.process = spawn('cmd.exe', ['/c', 'run.bat', 'silent'], {
    cwd: dir,
    detached: false,
    windowsHide: true,
    env: {
      ...process.env,
      FLOW_PORT: String(profile.port),
      FLOW_CHROME_PROFILE_DIR: profileDir,
      ...(options?.defaultFlowUrl ? { FLOW_DEFAULT_URL: options.defaultFlowUrl } : {}),
      ...(options?.startupFlowUrl ? { FLOW_STARTUP_URL: options.startupFlowUrl } : {}),
    },
  });

  runtime.process.stdout?.on('data', (chunk: Buffer) => {
    appendFlowLog(chunk.toString('utf-8'), profile.id);
  });
  runtime.process.stderr?.on('data', (chunk: Buffer) => {
    appendFlowLog(chunk.toString('utf-8'), profile.id);
  });
  runtime.process.on('error', (err) => {
    appendFlowLog(`[LỖI TIẾN TRÌNH] ${err.message}`, profile.id);
    runtime.status = 'offline';
  });
  runtime.process.on('exit', (code) => {
    appendFlowLog(`[Flow Process] Tiến trình kết thúc với mã: ${code}`, profile.id);
    runtime.process = null;
    runtime.status = 'offline';
  });

  const baseUrl = profile.url.replace(/\/+$/, '');
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) {
        const finalStatus = await getFlowImageStatus(profile.id);
        appendFlowLog(`[Flow Manager] ${profile.label} đã online trên cổng ${profile.port}!`, profile.id);
        return {
          success: true,
          message: `Khởi động ${profile.label} (cổng ${profile.port}) thành công.`,
          status: finalStatus,
        };
      }
    } catch {
      // waiting
    }
  }

  return {
    success: false,
    message: `Quá thời gian chờ (20s) khởi động ${profile.label} trên cổng ${profile.port}.`,
    status: await getFlowImageStatus(profile.id),
  };
}

export async function stopFlowImageService(profileId: FlowProfileId = 'profile1'): Promise<{
  success: boolean;
  message: string;
  status: IFlowImageStatus;
}> {
  const profile = resolveFlowProfile(profileId);
  const runtime = runtimes[profile.id];
  const baseUrl = profile.url.replace(/\/+$/, '');
  runtime.status = 'stopping';
  try {
    await fetch(`${baseUrl}/system/shutdown`, {
      method: 'POST',
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // ignore
  }

  if (runtime.process && !runtime.process.killed) {
    try {
      runtime.process.kill();
    } catch {
      // ignore
    }
    runtime.process = null;
  }

  runtime.status = 'offline';
  appendFlowLog(`[Flow Manager] Đã dừng ${profile.label}.`, profile.id);
  return {
    success: true,
    message: `Đã dừng ${profile.label}.`,
    status: await getFlowImageStatus(profile.id),
  };
}

export async function openFlowAuthWindow(
  flowUrl?: string,
  profileId: FlowProfileId = 'profile1'
): Promise<{
  success: boolean;
  message: string;
}> {
  const profile = resolveFlowProfile(profileId);
  const baseUrl = profile.url.replace(/\/+$/, '');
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
    message: data.message || `Đã mở cửa sổ Chrome đăng nhập (${profile.label}).`,
  };
}

export async function closeFlowAuthWindow(profileId: FlowProfileId = 'profile1'): Promise<{
  success: boolean;
  message: string;
}> {
  const profile = resolveFlowProfile(profileId);
  const baseUrl = profile.url.replace(/\/+$/, '');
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
    message: data.message || `Đã đóng cửa sổ đăng nhập (${profile.label}).`,
  };
}
