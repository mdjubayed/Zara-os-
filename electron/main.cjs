const { app, BrowserWindow, globalShortcut, ipcMain, screen, session, shell, dialog } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const APP_URL = `http://127.0.0.1:${PORT}`;
const PRELOAD_PATH = path.join(__dirname, 'preload.cjs');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
let serverProc = null;
let mainWindow = null;
let overlayWindow = null;
let isQuitting = false;
let currentVoiceHotkey = 'CommandOrControl+Shift+Space';
const EMERGENCY_STOP_HOTKEY = 'CommandOrControl+Shift+X';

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
    ZARA_DESKTOP_LOCAL: '1',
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

function notifyOverlayState(isOpen) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('zara:over-display-changed', Boolean(isOpen));
  }
}

function createOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    return overlayWindow;
  }

  const display = screen.getPrimaryDisplay();
  const area = display.workArea;
  const winW = 112;
  const winH = 112;

  overlayWindow = new BrowserWindow({
    width: winW,
    height: winH,
    x: area.x + area.width - winW - 28,
    y: area.y + area.height - winH - 36,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  // Stay above all Windows desktop apps, browsers, VS Code, etc.
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  overlayWindow.once('ready-to-show', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.showInactive();
      overlayWindow.setAlwaysOnTop(true, 'screen-saver');
      notifyOverlayState(true);
    }
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
    notifyOverlayState(false);
  });

  void overlayWindow.loadURL(`${APP_URL}/?desktopOverlay=1`);
  return overlayWindow;
}

function setOverDisplayVisible(visible) {
  if (visible) {
    const win = createOverlayWindow();
    if (!win.isVisible()) {
      win.showInactive();
      win.setAlwaysOnTop(true, 'screen-saver');
    }
    notifyOverlayState(true);
    return true;
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.hide();
  }
  notifyOverlayState(false);
  return false;
}

function registerDesktopIpc() {
  ipcMain.handle('zara:over-display-status', () => {
    return Boolean(overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible());
  });

  ipcMain.handle('zara:over-display-set', (_event, visible) => {
    return setOverDisplayVisible(Boolean(visible));
  });

  ipcMain.handle('zara:over-display-toggle', () => {
    const open = Boolean(overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible());
    return setOverDisplayVisible(!open);
  });

  ipcMain.on('zara:open-main', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow();
      return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  ipcMain.on('zara:overlay-drag-by', (_event, dx, dy) => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    const [x, y] = overlayWindow.getPosition();
    overlayWindow.setPosition(Math.round(x + dx), Math.round(y + dy), false);
  });

  ipcMain.handle('zara:get-hotkey', () => currentVoiceHotkey);

  ipcMain.handle('zara:set-hotkey', (_event, accelerator) => {
    const clean = typeof accelerator === 'string' ? accelerator.trim() : '';
    if (!clean) return { ok: false, error: 'Invalid shortcut' };
    return registerVoiceHotkey(clean);
  });
}

function registerVoiceHotkey(accelerator) {
  try {
    if (currentVoiceHotkey && globalShortcut.isRegistered(currentVoiceHotkey)) {
      globalShortcut.unregister(currentVoiceHotkey);
    }
    const ok = globalShortcut.register(accelerator, () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        createWindow();
      } else {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('zara:global-hotkey', accelerator);
      }
    });
    if (ok) {
      currentVoiceHotkey = accelerator;
      return { ok: true, accelerator };
    }
    return { ok: false, error: `Could not register shortcut: ${accelerator}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function registerEmergencyStopHotkey() {
  try {
    globalShortcut.register(EMERGENCY_STOP_HOTKEY, () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('zara:emergency-stop');
      }
    });
  } catch {}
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
      preload: PRELOAD_PATH,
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
    if (!isQuitting && overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
      overlayWindow = null;
    }
  });
}

app.whenReady().then(async () => {
  registerDesktopIpc();
  try {
    const alreadyUp = await checkHealthOnce();
    if (!alreadyUp) {
      startBackendServer();
      await waitForServer();
    }
    createWindow();
    registerVoiceHotkey(currentVoiceHotkey);
    registerEmergencyStopHotkey();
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

app.on('before-quit', () => {
  isQuitting = true;
  try {
    globalShortcut.unregisterAll();
  } catch {}
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.destroy();
    overlayWindow = null;
  }
  stopBackend();
});

app.on('window-all-closed', () => {
  stopBackend();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
