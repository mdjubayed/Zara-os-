const { app, BrowserWindow, session, shell, dialog } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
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

function checkHealthOnce() {
  return new Promise((resolve) => {
    const req = http.get(`${APP_URL}/api/health`, (res) => {
      res.resume();
      resolve(Boolean(res.statusCode && res.statusCode < 500));
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1200, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function waitForServer(timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const poll = async () => {
      const ok = await checkHealthOnce();
      if (ok) {
        resolve();
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('Zara OS local server did not start in time.'));
        return;
      }
      setTimeout(poll, 400);
    };
    void poll();
  });
}

function startBackendServer() {
  const appRoot = app.isPackaged ? app.getAppPath() : path.resolve(__dirname, '..');
  const bundledServer = path.join(appRoot, 'dist-server', 'server.cjs');
  const env = {
    ...process.env,
    PORT: String(PORT),
    NODE_ENV: 'production',
    DISABLE_HMR: 'true',
  };

  if (fs.existsSync(bundledServer)) {
    // Runs using Electron's embedded Node runtime — no Node.js install needed on user PC
    serverProc = spawn(process.execPath, [bundledServer], {
      cwd: appRoot,
      env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: 'ignore',
      windowsHide: true,
    });
  } else {
    const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    serverProc = spawn(npxBin, ['tsx', 'server.ts'], {
      cwd: appRoot,
      env,
      stdio: 'inherit',
      windowsHide: true,
    });
  }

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
    const alreadyUp = await checkHealthOnce();
    if (!alreadyUp) {
      startBackendServer();
      await waitForServer();
    }
    createWindow();
  } catch (err) {
    console.error('[Zara Electron] Startup error:', err);
    dialog.showErrorBox('Zara OS Startup Error', err instanceof Error ? err.message : String(err));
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
