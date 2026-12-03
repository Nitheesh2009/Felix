import {
  DEFAULT_DESKTOP_PREFERENCES,
  DesktopRuntimeMode,
  MiniOrbCommand,
  MiniOrbDesktopPreferences,
  MiniOrbSnapshot,
  createInitialMiniOrbSnapshot,
} from '../../shared/miniOrb';

export interface FelixDesktopBridge {
  isElectron?: boolean;
  platform?: string;
  runtimeMode?: DesktopRuntimeMode;
  minimizeToMiniOrb?: () => Promise<{ ok: boolean }>;
  openMainWindow?: (options?: { openSettings?: boolean }) => Promise<{ ok: boolean }>;
  setMiniOrbVisible?: (visible: boolean) => Promise<MiniOrbDesktopPreferences>;
  resetMiniOrbPosition?: () => Promise<MiniOrbDesktopPreferences>;
  getDesktopPreferences?: () => Promise<MiniOrbDesktopPreferences>;
  updateDesktopPreferences?: (
    patch: Partial<MiniOrbDesktopPreferences>
  ) => Promise<MiniOrbDesktopPreferences>;
  exitApp?: () => Promise<{ ok: boolean }>;
  startMiniOrbDrag?: (point: { screenX: number; screenY: number }) => void;
  moveMiniOrbDrag?: (point: { screenX: number; screenY: number }) => void;
  endMiniOrbDrag?: () => void;
  showMiniOrbContextMenu?: () => void;
  syncMiniOrbState?: (snapshot: MiniOrbSnapshot) => void;
  getMiniOrbState?: () => Promise<MiniOrbSnapshot>;
  onMiniOrbStateUpdate?: (callback: (snapshot: MiniOrbSnapshot) => void) => () => void;
  onDesktopCommand?: (callback: (command: MiniOrbCommand) => void) => () => void;
  onDesktopPreferencesUpdate?: (
    callback: (prefs: MiniOrbDesktopPreferences) => void
  ) => () => void;
  captureScreen?: () => Promise<{
    imageBase64: string;
    width?: number;
    height?: number;
    label?: string;
  }>;
}

declare global {
  interface Window {
    felixDesktop?: FelixDesktopBridge;
  }
}

export function getFelixDesktopBridge(): FelixDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  if (window.felixDesktop && window.felixDesktop.isElectron) {
    return window.felixDesktop;
  }
  return null;
}

export function isElectronDesktopShell(): boolean {
  return Boolean(getFelixDesktopBridge()?.isElectron);
}

export function getDesktopRuntimeMode(): DesktopRuntimeMode {
  return isElectronDesktopShell() ? 'electron-desktop' : 'browser-preview';
}

export async function loadDesktopPreferences(): Promise<MiniOrbDesktopPreferences> {
  const bridge = getFelixDesktopBridge();
  if (bridge?.getDesktopPreferences) {
    return bridge.getDesktopPreferences();
  }
  return { ...DEFAULT_DESKTOP_PREFERENCES };
}

export async function fetchInitialMiniOrbSnapshot(): Promise<MiniOrbSnapshot> {
  const bridge = getFelixDesktopBridge();
  if (bridge?.getMiniOrbState) {
    return bridge.getMiniOrbState();
  }
  return createInitialMiniOrbSnapshot();
}
