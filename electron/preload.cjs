'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, listener) {
  if (typeof listener !== 'function') return () => {};
  const wrapped = (_event, payload) => listener(payload);
  ipcRenderer.on(channel, wrapped);
  return () => {
    ipcRenderer.removeListener(channel, wrapped);
  };
}

const felixDesktopApi = {
  isElectron: true,
  platform: process.platform,
  runtimeMode: 'electron-desktop',

  // Window & Mini Orb controls
  minimizeToMiniOrb: () => ipcRenderer.invoke('felix:minimize-to-mini-orb'),
  openMainWindow: (options) => ipcRenderer.invoke('felix:open-main-window', options || {}),
  setMiniOrbVisible: (visible) => ipcRenderer.invoke('felix:set-mini-orb-visible', Boolean(visible)),
  resetMiniOrbPosition: () => ipcRenderer.invoke('felix:reset-mini-orb-position'),
  getDesktopPreferences: () => ipcRenderer.invoke('felix:get-desktop-preferences'),
  updateDesktopPreferences: (patch) => ipcRenderer.invoke('felix:update-desktop-preferences', patch || {}),
  exitApp: () => ipcRenderer.invoke('felix:exit-app'),

  // Mini Orb drag & native context menu
  startMiniOrbDrag: (screenPoint) => ipcRenderer.send('felix:mini-orb-drag-start', screenPoint),
  moveMiniOrbDrag: (screenPoint) => ipcRenderer.send('felix:mini-orb-drag-move', screenPoint),
  endMiniOrbDrag: () => ipcRenderer.send('felix:mini-orb-drag-end'),
  showMiniOrbContextMenu: () => ipcRenderer.send('felix:mini-orb-context-menu'),

  // Live assistant state synchronization
  syncMiniOrbState: (snapshot) => ipcRenderer.send('felix:mini-orb-state-push', snapshot),
  getMiniOrbState: () => ipcRenderer.invoke('felix:get-mini-orb-state'),
  onMiniOrbStateUpdate: (callback) => subscribe('felix:mini-orb-state-update', callback),
  onDesktopCommand: (callback) => subscribe('felix:desktop-command', callback),
  onDesktopPreferencesUpdate: (callback) => subscribe('felix:desktop-preferences-update', callback),

  // Screen Vision Electron desktop capture compatibility
  captureScreen: () => ipcRenderer.invoke('felix:capture-screen'),
};

contextBridge.exposeInMainWorld('felixDesktop', felixDesktopApi);
