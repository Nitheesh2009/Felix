import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  MINI_ORB_WINDOW_SIZE_PX,
  clampMiniOrbPosition,
  computeDefaultMiniOrbPosition,
  deriveMiniOrbPresentation,
  normalizeDesktopPreferences,
} from './miniOrb';

const require = createRequire(import.meta.url);
const windowStateCjs = require('../electron/windowState.cjs');

test('deriveMiniOrbPresentation maps all 7 live FELIX states and privacy indicators accurately', () => {
  // 1. Disconnected
  const disc = deriveMiniOrbPresentation({
    connectionState: 'disconnected',
    phase: 'standby',
    isMicActive: false,
    isScreenSharing: false,
    isAnalyzingScreen: false,
    isDecidingAction: false,
    hasPendingAction: false,
    isPaused: false,
  });
  assert.equal(disc.status, 'disconnected');
  assert.equal(disc.tooltip, 'FELIX · Disconnected');

  // 2. Listening with active mic indicator
  const listening = deriveMiniOrbPresentation({
    connectionState: 'connected',
    phase: 'listening',
    isMicActive: true,
    isScreenSharing: false,
    isAnalyzingScreen: false,
    isDecidingAction: false,
    hasPendingAction: false,
    isPaused: false,
  });
  assert.equal(listening.status, 'listening');
  assert.match(listening.tooltip, /Listening/);
  assert.match(listening.tooltip, /Mic active/);

  // 3. Thinking (connecting or analyzing screen)
  const thinking = deriveMiniOrbPresentation({
    connectionState: 'connected',
    phase: 'listening',
    isMicActive: true,
    isScreenSharing: true,
    isAnalyzingScreen: true,
    isDecidingAction: false,
    hasPendingAction: false,
    isPaused: false,
  });
  assert.equal(thinking.status, 'thinking');
  assert.equal(thinking.isWorkingInBackground, true);
  assert.match(thinking.tooltip, /Screen sharing active/);

  // 4. Speaking
  const speaking = deriveMiniOrbPresentation({
    connectionState: 'connected',
    phase: 'speaking',
    isMicActive: true,
    isScreenSharing: false,
    isAnalyzingScreen: false,
    isDecidingAction: false,
    hasPendingAction: false,
    isPaused: false,
  });
  assert.equal(speaking.status, 'speaking');

  // 5. Working in background (pending automation or active screen vision)
  const bg = deriveMiniOrbPresentation({
    connectionState: 'disconnected',
    phase: 'standby',
    isMicActive: false,
    isScreenSharing: true,
    isAnalyzingScreen: false,
    isDecidingAction: false,
    hasPendingAction: false,
    isPaused: false,
  });
  assert.equal(bg.status, 'background_working');
  assert.match(bg.tooltip, /Screen sharing active/);

  // 6. Idle (connected & paused/muted)
  const idle = deriveMiniOrbPresentation({
    connectionState: 'connected',
    phase: 'muted',
    isMicActive: false,
    isScreenSharing: false,
    isAnalyzingScreen: false,
    isDecidingAction: false,
    hasPendingAction: false,
    isPaused: true,
  });
  assert.equal(idle.status, 'idle');
  assert.equal(idle.statusLabel, 'Paused');

  // 7. Error
  const err = deriveMiniOrbPresentation({
    connectionState: 'error',
    phase: 'error',
    isMicActive: false,
    isScreenSharing: false,
    isAnalyzingScreen: false,
    isDecidingAction: false,
    hasPendingAction: false,
    isPaused: false,
    errorMessage: 'Network disconnected',
  });
  assert.equal(err.status, 'error');
  assert.match(err.tooltip, /Error/);
  assert.match(err.tooltip, /Network disconnected/);
});

test('computeDefaultMiniOrbPosition anchors cleanly on the right side of the desktop work area', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
  const pos = computeDefaultMiniOrbPosition(workArea, MINI_ORB_WINDOW_SIZE_PX, 22);
  assert.equal(pos.x, 1920 - MINI_ORB_WINDOW_SIZE_PX - 22);
  assert.ok(pos.y > 400 && pos.y < 700);
});

test('clampMiniOrbPosition preserves multi-monitor positions and recovers when a monitor disconnects', () => {
  const primary = { x: 0, y: 0, width: 1920, height: 1040 };
  const secondary = { x: 1920, y: 0, width: 1920, height: 1080 };

  // Valid drag onto secondary monitor stays intact
  const onSecond = clampMiniOrbPosition({ x: 2500, y: 300 }, [primary, secondary], MINI_ORB_WINDOW_SIZE_PX);
  assert.deepEqual(onSecond, { x: 2500, y: 300 });

  // Secondary monitor unplugged -> clamped safely back onto primary monitor right edge
  const recovered = clampMiniOrbPosition({ x: 2500, y: 300 }, [primary], MINI_ORB_WINDOW_SIZE_PX);
  assert.equal(recovered.x, 1920 - MINI_ORB_WINDOW_SIZE_PX);
  assert.equal(recovered.y, 300);

  // Negative off-screen coordinate -> clamped to top-left bound
  const clampedTopLeft = clampMiniOrbPosition({ x: -120, y: -50 }, [primary], MINI_ORB_WINDOW_SIZE_PX);
  assert.deepEqual(clampedTopLeft, { x: 0, y: 0 });
});

test('normalizeDesktopPreferences handles invalid or partial payloads safely', () => {
  const defaults = normalizeDesktopPreferences(null);
  assert.equal(defaults.miniOrbVisible, true);
  assert.equal(defaults.minimizeToMiniOrb, true);
  assert.equal(defaults.runInBackground, true);
  assert.equal(defaults.position, null);

  const partial = normalizeDesktopPreferences({
    miniOrbVisible: false,
    position: { x: 120.7, y: 400.2 },
  });
  assert.equal(partial.miniOrbVisible, false);
  assert.equal(partial.runInBackground, true);
  assert.deepEqual(partial.position, { x: 121, y: 400 });
});

test('Electron DesktopStateStore persists dragged coordinates and recovers from corrupted JSON', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'felix-mini-orb-'));
  const statePath = path.join(tempDir, 'state.json');

  try {
    const store = new windowStateCjs.DesktopStateStore(statePath);
    store.savePosition({ x: 1640, y: 520 });
    store.savePreferences({ runInBackground: true, minimizeToMiniOrb: true });

    const reloaded = new windowStateCjs.DesktopStateStore(statePath);
    assert.deepEqual(reloaded.getPreferences().position, { x: 1640, y: 520 });
    assert.equal(reloaded.getPreferences().runInBackground, true);

    reloaded.resetPosition();
    assert.equal(reloaded.getPreferences().position, null);

    // Simulate corrupted file on disk -> should recover gracefully to defaults
    fs.writeFileSync(statePath, '{corrupted json', 'utf8');
    const recovered = new windowStateCjs.DesktopStateStore(statePath);
    assert.equal(recovered.getPreferences().miniOrbVisible, true);
    assert.equal(recovered.getPreferences().position, null);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
