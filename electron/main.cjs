const { app, BrowserWindow, session, shell } = require('electron');
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const APP_URL = `http://127.0.0.1:${PORT}`;
let serverProc = null;
let mainWindow = null;

function isLocalOrigin(origin) {
  return (
    typeof origin === 'string' &&
    (origin.startsWith(`http://127.0.0.1:${PORT}`) || origin.startsWith(`http://localhost:${PORT}`))
  );
}

function waitForServer(timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(`${APP_URL}/api/health`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
        } else {
          retry();
        }
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error('Zara OS local server did not start in time.'));
        return;
      }
      setTimeout(check, 400);
    };

    check();
  });
}

function startBackendServer() {
  const appRoot = app.isPackaged ? path.dirname(app.getAppPath()) : path.resolve(__dirname, '..');
  const tsxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const env = {
    ...process.env,
    PORT: String(PORT),
    NODE_ENV: 'production',
    DISABLE_HMR: 'true',
  };

  serverProc = spawn(tsxBin, ['tsx', 'server.ts'], {
    cwd: app.isPackaged ? app.getAppPath() : appRoot,
    env,
    stdio: 'inherit',
    windowsHide: true,
  });

  serverProc.on('exit', (code) => {
    if (code && code !== 0 && mainWindow) {
      console.error(`[Zara Electron] Backend exited with code ${code}`);
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#050811',
    title: 'Zara OS',
    autoHideMenuBar: true,
    icon: path.resolve(__dirname, '../public/pwa-512x512.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  // Grant camera/mic permissions for local Zara OS window only
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    if (
      isLocalOrigin(url) &&
      (permission === 'media' || permission === 'display-capture' || permission === 'clipboard-read')
    ) {
      callback(true);
      return;
    }
    callback(false);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  void mainWindow.loadURL(APP_URL);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    startBackendServer();
    await waitForServer();
    createWindow();
  } catch (err) {
    console.error('[Zara Electron] Startup error:', err);
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

function stopBackend() {
  if (serverProc && !serverProc.killed) {
    try {
      serverProc.kill();
    } catch {}
    serverProc = null;
  }
}

app.on('before-quit', stopBackend);
app.on('window-all-closed', () => {
  stopBackend();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
