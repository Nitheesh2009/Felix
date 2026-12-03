'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MINI_ORB_WINDOW_SIZE_PX = 112;
const MINI_ORB_EDGE_MARGIN_PX = 22;

const DEFAULT_PREFERENCES = {
  miniOrbVisible: true,
  minimizeToMiniOrb: true,
  runInBackground: true,
  position: null,
};

function computeDefaultMiniOrbPosition(workArea, windowSize = MINI_ORB_WINDOW_SIZE_PX, margin = MINI_ORB_EDGE_MARGIN_PX) {
  const x = Math.round(workArea.x + Math.max(margin, workArea.width - windowSize - margin));
  const y = Math.round(
    workArea.y + Math.max(margin, Math.min(workArea.height - windowSize - margin, workArea.height * 0.56))
  );
  return { x, y };
}

function clampMiniOrbPosition(point, workAreas, windowSize = MINI_ORB_WINDOW_SIZE_PX) {
  if (!Array.isArray(workAreas) || workAreas.length === 0) {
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

function normalizePreferences(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PREFERENCES };
  }
  let position = null;
  if (
    raw.position &&
    typeof raw.position === 'object' &&
    typeof raw.position.x === 'number' &&
    typeof raw.position.y === 'number' &&
    Number.isFinite(raw.position.x) &&
    Number.isFinite(raw.position.y)
  ) {
    position = {
      x: Math.round(raw.position.x),
      y: Math.round(raw.position.y),
    };
  }
  return {
    miniOrbVisible:
      typeof raw.miniOrbVisible === 'boolean' ? raw.miniOrbVisible : DEFAULT_PREFERENCES.miniOrbVisible,
    minimizeToMiniOrb:
      typeof raw.minimizeToMiniOrb === 'boolean'
        ? raw.minimizeToMiniOrb
        : DEFAULT_PREFERENCES.minimizeToMiniOrb,
    runInBackground:
      typeof raw.runInBackground === 'boolean' ? raw.runInBackground : DEFAULT_PREFERENCES.runInBackground,
    position,
  };
}

class DesktopStateStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.state = this.load();
  }

  load() {
    try {
      if (!fs.existsSync(this.filePath)) {
        return { ...DEFAULT_PREFERENCES };
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return normalizePreferences(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  }

  getPreferences() {
    return { ...this.state, position: this.state.position ? { ...this.state.position } : null };
  }

  savePreferences(patch) {
    this.state = normalizePreferences({ ...this.state, ...patch });
    this.persist();
    return this.getPreferences();
  }

  savePosition(position) {
    if (!position || typeof position.x !== 'number' || typeof position.y !== 'number') {
      return this.getPreferences();
    }
    this.state = {
      ...this.state,
      position: { x: Math.round(position.x), y: Math.round(position.y) },
    };
    this.persist();
    return this.getPreferences();
  }

  resetPosition() {
    this.state = { ...this.state, position: null };
    this.persist();
    return this.getPreferences();
  }

  persist() {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error('[FELIX Desktop] Failed to persist mini orb state:', err);
    }
  }
}

module.exports = {
  MINI_ORB_WINDOW_SIZE_PX,
  MINI_ORB_EDGE_MARGIN_PX,
  DEFAULT_PREFERENCES,
  computeDefaultMiniOrbPosition,
  clampMiniOrbPosition,
  normalizePreferences,
  DesktopStateStore,
};
