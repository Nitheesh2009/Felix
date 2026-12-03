'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  desktopCapturer,
  ipcMain,
  nativeImage,
  screen,
  session,
} = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {
  MINI_ORB_WINDOW_SIZE_PX,
  DesktopStateStore,
  clampMiniOrbPosition,
  computeDefaultMiniOrbPosition,
} = require('./windowState.cjs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = `http://localhost:${PORT}`;
const IS_PROD_FLAG = process.argv.includes('--prod') || process.env.NODE_ENV === 'production';

// Allow FELIX voice playback and microphone capture when started via Mini Orb / tray IPC
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Prevent duplicate FELIX desktop instances on Windows
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
let miniOrbWindow = null;
let tray = null;
let backendProcess = null;
let ownsBackendProcess = false;
let isQuitting = false;
let stateStore = null;

let latestMiniOrbState = {
  status: 'disconnected',
  statusLabel: 'Disconnected',
  tooltip: 'FELIX · Disconnected',
  connectionState: 'disconnected',
  isVoiceActive: false,
  isPaused: false,
  isMicActive: false,
  isScreenSharing: false,
  isWorkingInBackground: false,
  audioLevel: 0,
  ambientGlow: 'balanced',
  errorMessage: null,
  updatedAt: Date.now(),
};

let dragState = null;

function createOrbTrayIcon() {
  // Crisp 24x24 electric-blue glass orb SVG data URI for Windows system tray
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <defs>
      <radialGradient id="g" cx="38%" cy="34%" r="64%">
        <stop offset="0%" stop-color="#38bdf8"/>
        <stop offset="48%" stop-color="#1d4ed8"/>
        <stop offset="100%" stop-color="#040712"/>
      </radialGradient>
    </defs>
    <circle cx="16" cy="16" r="13" fill="url(#g)" stroke="#67e8f9" stroke-width="2"/>
    <path d="M5 17 C11 9, 21 23, 27 15" fill="none" stroke="#e0f7ff" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return nativeImage.createFromDataURL(dataUrl).resize({ width: 16, height: 16 });
}

function checkHealthOnce() {
  return new Promise((resolve) => {
    const req = http.get(`${BASE_URL}/api/health`, { timeout: 1500 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForBackend(timeoutMs = 25000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (await checkHealthOnce()) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  return false;
}

async function ensureBackendRunning() {
  if (await checkHealthOnce()) {
    ownsBackendProcess = false;
    return true;
  }

  const env = {
    ...process.env,
    PORT: String(PORT),
    NODE_ENV: IS_PROD_FLAG ? 'production' : process.env.NODE_ENV || 'development',
  };

  const tsxCliPath = path.join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const serverEntry = path.join(PROJECT_ROOT, 'server.ts');

  try {
    if (!IS_PROD_FLAG && fs.existsSync(tsxCliPath)) {
      // Spawn node directly on tsx CLI so Windows Node 22 never hits EINVAL on .cmd scripts
      backendProcess = spawn('node', [tsxCliPath, serverEntry], {
        cwd: PROJECT_ROOT,
        env,
        stdio: 'inherit',
        windowsHide: true,
      });
    } else if (IS_PROD_FLAG) {
      backendProcess = spawn('node', [serverEntry], {
        cwd: PROJECT_ROOT,
        env,
        stdio: 'inherit',
        windowsHide: true,
      });
    } else {
      const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      backendProcess = spawn(npmCmd, ['run', 'dev'], {
        cwd: PROJECT_ROOT,
        env,
        stdio: 'inherit',
        windowsHide: true,
        shell: process.platform === 'win32',
      });
    }
    ownsBackendProcess = true;
  } catch (err) {
    console.error('[FELIX Desktop] Failed to spawn local FELIX server:', err);
    backendProcess = null;
    ownsBackendProcess = false;
    return false;
  }

  backendProcess.on('error', (err) => {
    console.error('[FELIX Desktop] Backend process error:', err.message || err);
  });

  backendProcess.on('exit', (code) => {
    if (!isQuitting) {
      console.error(`[FELIX Desktop] Backend server exited unexpectedly (code ${code ?? 'unknown'}).`);
    }
    backendProcess = null;
  });

  return waitForBackend(30000);
}

function stopManagedBackend() {
  if (!ownsBackendProcess || !backendProcess || backendProcess.killed) {
    return;
  }
  try {
    if (process.platform === 'win32' && backendProcess.pid) {
      spawn('taskkill', ['/pid', String(backendProcess.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    } else {
      backendProcess.kill('SIGTERM');
    }
  } catch (err) {
    console.error('[FELIX Desktop] Error stopping backend:', err);
  } finally {
    backendProcess = null;
  }
}

function getDisplayWorkAreas() {
  return screen.getAllDisplays().map((d) => d.workArea);
}

function resolveMiniOrbPosition() {
  const prefs = stateStore.getPreferences();
  const workAreas = getDisplayWorkAreas();
  if (prefs.position) {
    return clampMiniOrbPosition(prefs.position, workAreas, MINI_ORB_WINDOW_SIZE_PX);
  }
  const primaryWorkArea = screen.getPrimaryDisplay().workArea;
  return computeDefaultMiniOrbPosition(primaryWorkArea, MINI_ORB_WINDOW_SIZE_PX);
}

function sendCommandToMainWindow(command) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('felix:desktop-command', command);
  }
}

function broadcastPreferences() {
  const prefs = stateStore.getPreferences();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('felix:desktop-preferences-update', prefs);
  }
  if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
    miniOrbWindow.webContents.send('felix:desktop-preferences-update', prefs);
  }
}

function showMainWindow(options = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
  if (options.openSettings) {
    sendCommandToMainWindow({ type: 'open-settings' });
  }
}

function minimizeToMiniOrb() {
  if (!miniOrbWindow || miniOrbWindow.isDestroyed()) {
    createMiniOrbWindow();
  }
  stateStore.savePreferences({ miniOrbVisible: true });
  if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
    miniOrbWindow.showInactive();
    miniOrbWindow.setAlwaysOnTop(true, 'screen-saver');
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
  }
  broadcastPreferences();
}

function buildContextMenuTemplate() {
  const isVoiceActive = Boolean(latestMiniOrbState.isVoiceActive);
  const isPaused = Boolean(latestMiniOrbState.isPaused);
  const mainVisible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());

  return [
    {
      label: `FELIX · ${latestMiniOrbState.statusLabel}`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: mainVisible ? 'Focus FELIX' : 'Open FELIX',
      click: () => showMainWindow(),
    },
    {
      label: isVoiceActive ? 'End voice conversation' : 'Start voice conversation',
      click: () => {
        sendCommandToMainWindow({ type: isVoiceActive ? 'stop-voice' : 'start-voice' });
      },
    },
    {
      label: isPaused ? 'Resume assistant' : 'Pause assistant',
      enabled: isVoiceActive,
      click: () => {
        sendCommandToMainWindow({ type: 'toggle-pause' });
      },
    },
    {
      label: 'Settings',
      click: () => showMainWindow({ openSettings: true }),
    },
    { type: 'separator' },
    {
      label: 'Reset Mini Orb Position',
      click: () => {
        stateStore.resetPosition();
        if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
          const pos = resolveMiniOrbPosition();
          miniOrbWindow.setPosition(pos.x, pos.y, false);
        }
        broadcastPreferences();
      },
    },
    { type: 'separator' },
    {
      label: 'Exit FELIX',
      click: () => exitApplicationCompletely(),
    },
  ];
}

function exitApplicationCompletely() {
  if (isQuitting) return;
  isQuitting = true;
  sendCommandToMainWindow({ type: 'exit-app' });
  setTimeout(() => {
    if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
      miniOrbWindow.destroy();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.destroy();
    }
    if (tray) {
      tray.destroy();
      tray = null;
    }
    stopManagedBackend();
    app.quit();
  }, 150);
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 620,
    title: 'FELIX — Real-Time AI Voice & Desktop Companion',
    backgroundColor: '#040712',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // Keep voice WebSocket, audio playback, and permitted background tasks active when minimized/hidden
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on('minimize', (event) => {
    const prefs = stateStore.getPreferences();
    if (prefs.minimizeToMiniOrb && !isQuitting) {
      event.preventDefault();
      minimizeToMiniOrb();
    }
  });

  mainWindow.on('close', (event) => {
    const prefs = stateStore.getPreferences();
    if (!isQuitting && prefs.runInBackground) {
      event.preventDefault();
      minimizeToMiniOrb();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(BASE_URL);
}

function createMiniOrbWindow() {
  const pos = resolveMiniOrbPosition();

  miniOrbWindow = new BrowserWindow({
    width: MINI_ORB_WINDOW_SIZE_PX,
    height: MINI_ORB_WINDOW_SIZE_PX,
    x: pos.x,
    y: pos.y,
    transparent: true,
    frame: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  miniOrbWindow.setAlwaysOnTop(true, 'screen-saver');
  miniOrbWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  miniOrbWindow.once('ready-to-show', () => {
    const prefs = stateStore.getPreferences();
    if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
      miniOrbWindow.webContents.send('felix:mini-orb-state-update', latestMiniOrbState);
      if (prefs.miniOrbVisible) {
        miniOrbWindow.showInactive();
      }
    }
  });

  miniOrbWindow.on('closed', () => {
    miniOrbWindow = null;
  });

  void miniOrbWindow.loadURL(`${BASE_URL}/?mode=mini-orb`);
}

function createSystemTray() {
  tray = new Tray(createOrbTrayIcon());
  tray.setToolTip(latestMiniOrbState.tooltip);
  tray.on('click', () => showMainWindow());
  tray.on('right-click', () => {
    tray.popUpContextMenu(Menu.buildFromTemplate(buildContextMenuTemplate()));
  });
}

function isAllowedLocalOrigin(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]') &&
      Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80)) === PORT
    );
  } catch {
    return rawUrl.startsWith(BASE_URL);
  }
}

function registerPermissions() {
  const allowedPermissions = new Set([
    'media',
    'audioCapture',
    'display-capture',
    'microphone',
    'mediaKeySystem',
  ]);

  // Required by modern Electron/Chromium on Windows so getUserMedia/permissions checks succeed
  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    const candidateOrigin = requestingOrigin || webContents?.getURL() || '';
    if (!isAllowedLocalOrigin(candidateOrigin)) {
      return false;
    }
    return allowedPermissions.has(permission);
  });

  // Never grant microphone or display capture silently for non-local origins
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const candidateUrl = details?.requestingUrl || webContents?.getURL() || '';
    if (!isAllowedLocalOrigin(candidateUrl)) {
      callback(false);
      return;
    }
    callback(allowedPermissions.has(permission));
  });

  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      if (sources.length > 0) {
        callback({ video: sources[0] });
      } else {
        callback({});
      }
    } catch {
      callback({});
    }
  });
}

function registerIpcHandlers() {
  ipcMain.handle('felix:minimize-to-mini-orb', () => {
    minimizeToMiniOrb();
    return { ok: true };
  });

  ipcMain.handle('felix:open-main-window', (_event, options) => {
    showMainWindow(options || {});
    return { ok: true };
  });

  ipcMain.handle('felix:set-mini-orb-visible', (_event, visible) => {
    const prefs = stateStore.savePreferences({ miniOrbVisible: Boolean(visible) });
    if (prefs.miniOrbVisible) {
      if (!miniOrbWindow || miniOrbWindow.isDestroyed()) {
        createMiniOrbWindow();
      } else {
        miniOrbWindow.showInactive();
        miniOrbWindow.setAlwaysOnTop(true, 'screen-saver');
      }
    } else if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
      miniOrbWindow.hide();
    }
    broadcastPreferences();
    return prefs;
  });

  ipcMain.handle('felix:reset-mini-orb-position', () => {
    const prefs = stateStore.resetPosition();
    if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
      const pos = resolveMiniOrbPosition();
      miniOrbWindow.setPosition(pos.x, pos.y, false);
    }
    broadcastPreferences();
    return prefs;
  });

  ipcMain.handle('felix:get-desktop-preferences', () => {
    return stateStore.getPreferences();
  });

  ipcMain.handle('felix:update-desktop-preferences', (_event, patch) => {
    const prefs = stateStore.savePreferences(patch || {});
    if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
      if (prefs.miniOrbVisible) {
        miniOrbWindow.showInactive();
      } else {
        miniOrbWindow.hide();
      }
    }
    broadcastPreferences();
    return prefs;
  });

  ipcMain.handle('felix:exit-app', () => {
    exitApplicationCompletely();
    return { ok: true };
  });

  ipcMain.handle('felix:get-mini-orb-state', () => {
    return latestMiniOrbState;
  });

  ipcMain.on('felix:mini-orb-state-push', (_event, snapshot) => {
    if (!snapshot || typeof snapshot !== 'object') return;
    latestMiniOrbState = { ...latestMiniOrbState, ...snapshot, updatedAt: Date.now() };
    if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
      miniOrbWindow.webContents.send('felix:mini-orb-state-update', latestMiniOrbState);
    }
    if (tray) {
      tray.setToolTip(latestMiniOrbState.tooltip || 'FELIX');
    }
  });

  // Smooth OS-level drag for transparent frameless Mini Orb window
  ipcMain.on('felix:mini-orb-drag-start', (_event, point) => {
    if (!miniOrbWindow || miniOrbWindow.isDestroyed()) return;
    const [winX, winY] = miniOrbWindow.getPosition();
    const cursor = screen.getCursorScreenPoint();
    dragState = {
      startCursorX: typeof point?.screenX === 'number' ? point.screenX : cursor.x,
      startCursorY: typeof point?.screenY === 'number' ? point.screenY : cursor.y,
      startWinX: winX,
      startWinY: winY,
    };
  });

  ipcMain.on('felix:mini-orb-drag-move', (_event, point) => {
    if (!dragState || !miniOrbWindow || miniOrbWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const curX = typeof point?.screenX === 'number' ? point.screenX : cursor.x;
    const curY = typeof point?.screenY === 'number' ? point.screenY : cursor.y;
    const nextPos = clampMiniOrbPosition(
      {
        x: dragState.startWinX + (curX - dragState.startCursorX),
        y: dragState.startWinY + (curY - dragState.startCursorY),
      },
      getDisplayWorkAreas(),
      MINI_ORB_WINDOW_SIZE_PX
    );
    miniOrbWindow.setPosition(nextPos.x, nextPos.y, false);
  });

  ipcMain.on('felix:mini-orb-drag-end', () => {
    if (!dragState || !miniOrbWindow || miniOrbWindow.isDestroyed()) {
      dragState = null;
      return;
    }
    const [x, y] = miniOrbWindow.getPosition();
    stateStore.savePosition({ x, y });
    dragState = null;
    broadcastPreferences();
  });

  ipcMain.on('felix:mini-orb-context-menu', () => {
    const menu = Menu.buildFromTemplate(buildContextMenuTemplate());
    if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
      menu.popup({ window: miniOrbWindow });
    } else {
      menu.popup();
    }
  });

  ipcMain.handle('felix:capture-screen', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1600, height: 900 },
    });
    const primary = sources[0];
    if (!primary) {
      throw new Error('No desktop display source available for Screen Vision.');
    }
    const jpegBuffer = primary.thumbnail.toJPEG(85);
    const size = primary.thumbnail.getSize();
    return {
      imageBase64: jpegBuffer.toString('base64'),
      width: size.width,
      height: size.height,
      label: primary.name || 'Windows Desktop Screen',
    };
  });
}

app.on('second-instance', () => {
  showMainWindow();
});

app.whenReady().then(async () => {
  stateStore = new DesktopStateStore(path.join(app.getPath('userData'), 'felix-mini-orb-state.json'));
  registerPermissions();
  registerIpcHandlers();

  const backendReady = await ensureBackendRunning();
  if (!backendReady) {
    console.error('[FELIX Desktop] Could not connect to local FELIX server on', BASE_URL);
  }

  createMainWindow();
  createMiniOrbWindow();
  createSystemTray();

  screen.on('display-metrics-changed', () => {
    if (miniOrbWindow && !miniOrbWindow.isDestroyed()) {
      const clamped = resolveMiniOrbPosition();
      miniOrbWindow.setPosition(clamped.x, clamped.y, false);
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  stopManagedBackend();
});

app.on('window-all-closed', () => {
  if (isQuitting) {
    app.quit();
  }
});
