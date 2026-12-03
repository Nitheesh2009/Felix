export type MiniOrbStatus =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'background_working'
  | 'disconnected'
  | 'error';

export type DesktopRuntimeMode = 'electron-desktop' | 'browser-preview';

export interface MiniOrbBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MiniOrbPoint {
  x: number;
  y: number;
}

export interface MiniOrbDesktopPreferences {
  miniOrbVisible: boolean;
  minimizeToMiniOrb: boolean;
  runInBackground: boolean;
  position: MiniOrbPoint | null;
}

export interface MiniOrbSnapshot {
  status: MiniOrbStatus;
  statusLabel: string;
  tooltip: string;
  connectionState: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';
  isVoiceActive: boolean;
  isPaused: boolean;
  isMicActive: boolean;
  isScreenSharing: boolean;
  isWorkingInBackground: boolean;
  audioLevel: number;
  ambientGlow: 'subtle' | 'balanced' | 'vivid';
  errorMessage: string | null;
  updatedAt: number;
}

export type MiniOrbCommand =
  | { type: 'open-main' }
  | { type: 'open-settings' }
  | { type: 'start-voice' }
  | { type: 'stop-voice' }
  | { type: 'toggle-pause' }
  | { type: 'exit-app' };

export const MINI_ORB_DIAMETER_PX = 78;
export const MINI_ORB_WINDOW_SIZE_PX = 112;
export const MINI_ORB_EDGE_MARGIN_PX = 22;

export const DEFAULT_DESKTOP_PREFERENCES: MiniOrbDesktopPreferences = {
  miniOrbVisible: true,
  minimizeToMiniOrb: true,
  runInBackground: true,
  position: null,
};

export interface MiniOrbStatusInput {
  connectionState: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';
  phase: 'standby' | 'connecting' | 'listening' | 'speaking' | 'muted' | 'error';
  isMicActive: boolean;
  isScreenSharing: boolean;
  isAnalyzingScreen: boolean;
  isDecidingAction: boolean;
  hasPendingAction: boolean;
  isPaused: boolean;
  errorMessage?: string | null;
}

export interface DerivedMiniOrbPresentation {
  status: MiniOrbStatus;
  statusLabel: string;
  tooltip: string;
  isWorkingInBackground: boolean;
}

export function deriveMiniOrbPresentation(input: MiniOrbStatusInput): DerivedMiniOrbPresentation {
  const isWorkingInBackground = Boolean(
    input.isAnalyzingScreen || input.isDecidingAction || input.hasPendingAction
  );

  let status: MiniOrbStatus;
  let statusLabel: string;

  if (input.connectionState === 'error' || input.phase === 'error') {
    status = 'error';
    statusLabel = 'Error';
  } else if (input.phase === 'speaking') {
    status = 'speaking';
    statusLabel = 'Speaking';
  } else if (input.connectionState === 'connecting' || input.connectionState === 'reconnecting') {
    status = 'thinking';
    statusLabel = input.connectionState === 'reconnecting' ? 'Reconnecting' : 'Thinking';
  } else if (input.isAnalyzingScreen || input.isDecidingAction) {
    status = 'thinking';
    statusLabel = 'Thinking';
  } else if (input.hasPendingAction) {
    status = 'background_working';
    statusLabel = 'Working in background';
  } else if (input.connectionState === 'connected' && !input.isPaused && input.phase === 'listening') {
    status = 'listening';
    statusLabel = 'Listening';
  } else if (input.connectionState === 'connected' && (input.isPaused || input.phase === 'muted')) {
    status = 'idle';
    statusLabel = input.isPaused ? 'Paused' : 'Idle (Muted)';
  } else if (input.isScreenSharing) {
    status = 'background_working';
    statusLabel = 'Working in background';
  } else if (input.connectionState === 'disconnected') {
    status = 'disconnected';
    statusLabel = 'Disconnected';
  } else {
    status = 'idle';
    statusLabel = 'Idle';
  }

  const indicators: string[] = [];
  if (input.isMicActive && !input.isPaused) {
    indicators.push('Mic active');
  }
  if (input.isScreenSharing) {
    indicators.push('Screen sharing active');
  }
  if (status === 'error' && input.errorMessage) {
    indicators.push(input.errorMessage.slice(0, 64));
  }

  const tooltip =
    indicators.length > 0
      ? `FELIX · ${statusLabel} · ${indicators.join(' · ')}`
      : `FELIX · ${statusLabel}`;

  return {
    status,
    statusLabel,
    tooltip,
    isWorkingInBackground,
  };
}

/**
 * Default placement: right side of primary desktop work area with clean visual breathing room.
 */
export function computeDefaultMiniOrbPosition(
  workArea: MiniOrbBounds,
  windowSize = MINI_ORB_WINDOW_SIZE_PX,
  margin = MINI_ORB_EDGE_MARGIN_PX
): MiniOrbPoint {
  const x = Math.round(workArea.x + Math.max(margin, workArea.width - windowSize - margin));
  const y = Math.round(
    workArea.y + Math.max(margin, Math.min(workArea.height - windowSize - margin, workArea.height * 0.56))
  );
  return { x, y };
}

/**
 * Clamps a saved or dragged Mini Orb position inside the nearest connected display workArea.
 * Prevents the orb from ever disappearing off-screen if a monitor is unplugged or resolution shrinks.
 */
export function clampMiniOrbPosition(
  point: MiniOrbPoint,
  workAreas: readonly MiniOrbBounds[],
  windowSize = MINI_ORB_WINDOW_SIZE_PX
): MiniOrbPoint {
  if (workAreas.length === 0) {
    return { x: Math.max(0, Math.round(point.x)), y: Math.max(0, Math.round(point.y)) };
  }

  const centerX = point.x + windowSize / 2;
  const centerY = point.y + windowSize / 2;

  let targetArea = workAreas[0];
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const area of workAreas) {
    const clampedCX = Math.min(Math.max(centerX, area.x), area.x + area.width);
    const clampedCY = Math.min(Math.max(centerY, area.y), area.y + area.height);
    const dist = Math.hypot(centerX - clampedCX, centerY - clampedCY);
    if (dist < bestDistance) {
      bestDistance = dist;
      targetArea = area;
    }
  }

  const minX = targetArea.x;
  const maxX = Math.max(targetArea.x, targetArea.x + targetArea.width - windowSize);
  const minY = targetArea.y;
  const maxY = Math.max(targetArea.y, targetArea.y + targetArea.height - windowSize);

  return {
    x: Math.round(Math.min(Math.max(point.x, minX), maxX)),
    y: Math.round(Math.min(Math.max(point.y, minY), maxY)),
  };
}

export function normalizeDesktopPreferences(raw: unknown): MiniOrbDesktopPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_DESKTOP_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  let position: MiniOrbPoint | null = null;
  if (
    obj.position &&
    typeof obj.position === 'object' &&
    typeof (obj.position as Record<string, unknown>).x === 'number' &&
    typeof (obj.position as Record<string, unknown>).y === 'number' &&
    Number.isFinite((obj.position as Record<string, unknown>).x) &&
    Number.isFinite((obj.position as Record<string, unknown>).y)
  ) {
    position = {
      x: Math.round((obj.position as Record<string, number>).x),
      y: Math.round((obj.position as Record<string, number>).y),
    };
  }

  return {
    miniOrbVisible:
      typeof obj.miniOrbVisible === 'boolean'
        ? obj.miniOrbVisible
        : DEFAULT_DESKTOP_PREFERENCES.miniOrbVisible,
    minimizeToMiniOrb:
      typeof obj.minimizeToMiniOrb === 'boolean'
        ? obj.minimizeToMiniOrb
        : DEFAULT_DESKTOP_PREFERENCES.minimizeToMiniOrb,
    runInBackground:
      typeof obj.runInBackground === 'boolean'
        ? obj.runInBackground
        : DEFAULT_DESKTOP_PREFERENCES.runInBackground,
    position,
  };
}

export function createInitialMiniOrbSnapshot(): MiniOrbSnapshot {
  return {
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
}
