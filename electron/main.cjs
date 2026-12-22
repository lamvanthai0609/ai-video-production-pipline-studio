const { app, BrowserWindow, dialog, shell } = require('electron');
const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

function loadPorts() {
  const defaults = { main: 8000, client: 5173 };
  const candidates = [
    path.resolve(__dirname, '..', 'ports.json'),
    ...(process.resourcesPath ? [path.join(process.resourcesPath, 'ports.json')] : []),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        return {
          main: Number(raw && raw.main) || defaults.main,
          client: Number(raw && raw.client) || defaults.client,
        };
      }
    } catch {
      // Fallback to defaults
    }
  }
  return defaults;
}

const PORTS = loadPorts();
const BACKEND_PORT = process.env.PORT || PORTS.main;
const CLIENT_PORT = PORTS.client;
const BACKEND_HEALTH_URL = `http://127.0.0.1:${BACKEND_PORT}/api/health`;
const DEV_CLIENT_URL = `http://localhost:${CLIENT_PORT}`;
const PROD_CLIENT_URL = `http://127.0.0.1:${BACKEND_PORT}`;

let mainWindow = null;
let childProcess = null;
let isQuitting = false;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function checkUrlReady(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForServices(urls, timeoutMs = 60000) {
  const startTime = Date.now();
  while (Date.now() - startTime < timeoutMs) {
    if (isQuitting) return false;
    const results = await Promise.all(urls.map((u) => checkUrlReady(u)));
    if (results.every(Boolean)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  return false;
}

function killChildTree() {
  if (!childProcess || !childProcess.pid) return;
  const pid = childProcess.pid;
  childProcess = null;

  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
    } else {
      process.kill(-pid, 'SIGTERM');
    }
  } catch {
    // Process may already have exited
  }
}

function getLoadingHtml() {
  const html = `
    <!DOCTYPE html>
    <html lang="vi">
      <head>
        <meta charset="UTF-8" />
        <title>AI Video Studio</title>
        <style>
          body {
            margin: 0;
            height: 100vh;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            background: #090d16;
            color: #e2e8f0;
            font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
          }
          .spinner {
            width: 40px;
            height: 40px;
            border: 3px solid rgba(99, 102, 241, 0.25);
            border-top-color: #6366f1;
            border-radius: 50%;
            animation: spin 0.9s linear infinite;
            margin-bottom: 16px;
          }
          @keyframes spin {
            to { transform: rotate(360deg); }
          }
          h2 { margin: 0 0 6px; font-size: 18px; font-weight: 600; }
          p { margin: 0; font-size: 13px; color: #94a3b8; }
        </style>
      </head>
      <body>
        <div class="spinner"></div>
        <h2>AI Video Production Pipeline Studio</h2>
        <p>Đang khởi động hệ thống, vui lòng chờ...</p>
      </body>
    </html>
  `;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function startProjectBackend() {
  if (app.isPackaged) {
    const resourcesDir = process.resourcesPath;
    const backendEntry = path.join(resourcesDir, 'services', 'main', 'dist', 'index.js');
    const clientDistDir = path.join(resourcesDir, 'client', 'dist');

    if (!fs.existsSync(backendEntry)) {
      throw new Error(`Không tìm thấy backend entry: ${backendEntry}`);
    }

    childProcess = spawn(process.execPath, [backendEntry], {
      cwd: resourcesDir,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        CLIENT_DIST_DIR: clientDistDir,
        CLIENT_URL: PROD_CLIENT_URL,
        PORT: String(BACKEND_PORT),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } else {
    const projectRoot = path.resolve(__dirname, '..');
    childProcess = spawn('yarn start', {
      cwd: projectRoot,
      shell: true,
      env: { ...process.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  }

  childProcess.stdout?.on('data', (data) => {
    process.stdout.write(`[App] ${data}`);
  });

  childProcess.stderr?.on('data', (data) => {
    process.stderr.write(`[App Err] ${data}`);
  });

  childProcess.on('exit', (code) => {
    if (!isQuitting && code !== 0) {
      console.error(`Backend process exited unexpectedly with code ${code}`);
    }
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#090d16',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.loadURL(getLoadingHtml());

  try {
    startProjectBackend();
  } catch (err) {
    dialog.showErrorBox('Lỗi khởi động', err.message || 'Không thể khởi động tiến trình nền.');
    app.quit();
    return;
  }

  const targetUrl = app.isPackaged ? PROD_CLIENT_URL : DEV_CLIENT_URL;
  const urlsToWait = app.isPackaged
    ? [BACKEND_HEALTH_URL]
    : [BACKEND_HEALTH_URL, DEV_CLIENT_URL];

  const ready = await waitForServices(urlsToWait, 60000);
  if (isQuitting) return;

  if (ready && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.loadURL(targetUrl);
  } else {
    dialog.showErrorBox(
      'Khởi động quá thời gian',
      'Không thể kết nối tới Backend/Frontend. Vui lòng kiểm tra MongoDB đã chạy hoặc thử build lại project (yarn build).'
    );
    app.quit();
  }
}

app.whenReady().then(createWindow);

app.on('before-quit', () => {
  isQuitting = true;
  killChildTree();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
