import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Mic,
  Monitor,
  Pause,
  Play,
  Power,
  Settings,
  Volume2,
} from 'lucide-react';
import {
  MINI_ORB_WINDOW_SIZE_PX,
  MiniOrbSnapshot,
  MiniOrbStatus,
  createInitialMiniOrbSnapshot,
} from '../../shared/miniOrb';
import {
  fetchInitialMiniOrbSnapshot,
  getFelixDesktopBridge,
} from '../services/desktopBridge';
import { FelixMiniOrbCanvas, OrbVisualState } from './JarvisOrbVisualizer';

function mapMiniStatusToVisualState(status: MiniOrbStatus): OrbVisualState {
  switch (status) {
    case 'listening':
      return 'listening';
    case 'thinking':
      return 'processing';
    case 'speaking':
      return 'speaking';
    case 'background_working':
      return 'background_working';
    case 'disconnected':
      return 'disconnected';
    case 'error':
      return 'error';
    case 'idle':
    default:
      return 'idle';
  }
}

export function MiniOrbOverlay() {
  const [snapshot, setSnapshot] = useState<MiniOrbSnapshot>(createInitialMiniOrbSnapshot);
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [previewMenuOpen, setPreviewMenuOpen] = useState(false);

  const dragOriginRef = useRef<{ screenX: number; screenY: number; moved: boolean } | null>(null);
  const bridge = getFelixDesktopBridge();

  useEffect(() => {
    // Ensure completely transparent desktop overlay window background with zero scrollbars
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.body.style.overflow = 'hidden';
    document.title = 'FELIX Mini Orb';

    let mounted = true;
    if (bridge) {
      void fetchInitialMiniOrbSnapshot().then((initial) => {
        if (mounted) setSnapshot(initial);
      });
    } else {
      // Optional URL query status preview (used for local browser inspection / testing only)
      const params = new URLSearchParams(window.location.search);
      const forcedStatus = params.get('status') as MiniOrbStatus | null;
      const validStatuses: MiniOrbStatus[] = [
        'idle',
        'listening',
        'thinking',
        'speaking',
        'background_working',
        'disconnected',
        'error',
      ];
      if (forcedStatus && validStatuses.includes(forcedStatus)) {
        setSnapshot((prev) => ({
          ...prev,
          status: forcedStatus,
          statusLabel:
            forcedStatus === 'background_working'
              ? 'Working in background'
              : forcedStatus.charAt(0).toUpperCase() + forcedStatus.slice(1),
          tooltip: `FELIX · ${forcedStatus}`,
          isVoiceActive: forcedStatus === 'listening' || forcedStatus === 'speaking',
          isMicActive: forcedStatus === 'listening',
          isScreenSharing: forcedStatus === 'background_working',
          audioLevel: forcedStatus === 'speaking' ? 0.65 : forcedStatus === 'listening' ? 0.35 : 0,
        }));
      }
    }

    const unsub = bridge?.onMiniOrbStateUpdate?.((next) => {
      setSnapshot(next);
    });

    return () => {
      mounted = false;
      unsub?.();
    };
  }, [bridge]);

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragOriginRef.current = {
      screenX: event.screenX,
      screenY: event.screenY,
      moved: false,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const origin = dragOriginRef.current;
    if (!origin) return;

    const dx = event.screenX - origin.screenX;
    const dy = event.screenY - origin.screenY;

    if (!origin.moved && Math.hypot(dx, dy) >= 5) {
      origin.moved = true;
      setIsDragging(true);
      bridge?.startMiniOrbDrag?.({ screenX: origin.screenX, screenY: origin.screenY });
    }

    if (origin.moved) {
      bridge?.moveMiniOrbDrag?.({ screenX: event.screenX, screenY: event.screenY });
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const origin = dragOriginRef.current;
    dragOriginRef.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (!origin) return;

    if (origin.moved) {
      setIsDragging(false);
      bridge?.endMiniOrbDrag?.();
      return;
    }

    // Clean single click -> open/focus full FELIX interface
    if (bridge?.openMainWindow) {
      void bridge.openMainWindow();
    } else {
      window.location.href = '/';
    }
  };

  const handleContextMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (bridge?.showMiniOrbContextMenu) {
      bridge.showMiniOrbContextMenu();
    } else {
      setPreviewMenuOpen((v) => !v);
    }
  };

  const visualState = mapMiniStatusToVisualState(snapshot.status);

  return (
    <div
      data-testid="felix-mini-orb-root"
      data-orb-status={snapshot.status}
      data-runtime={bridge ? 'electron-desktop' : 'browser-preview'}
      className="w-screen h-screen flex items-center justify-center bg-transparent select-none overflow-hidden"
    >
      <div
        className="relative flex items-center justify-center"
        style={{ width: `${MINI_ORB_WINDOW_SIZE_PX}px`, height: `${MINI_ORB_WINDOW_SIZE_PX}px` }}
      >
        <button
          type="button"
          data-testid="felix-mini-orb-button"
          title={snapshot.tooltip}
          aria-label={`${snapshot.tooltip}. Click to open FELIX, drag to move, right-click for menu.`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onContextMenu={handleContextMenu}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          className={`relative w-[104px] h-[104px] rounded-full flex items-center justify-center bg-transparent border-0 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/75 transition-transform duration-150 ${
            isDragging ? 'cursor-grabbing scale-[0.97]' : 'cursor-pointer hover:scale-[1.04]'
          }`}
        >
          <FelixMiniOrbCanvas
            visualState={visualState}
            audioLevel={snapshot.audioLevel}
            ambientGlow={snapshot.ambientGlow}
            sizePx={104}
          />

          {/* Clear Active Privacy & Warning Micro-Indicators (never hidden) */}
          {snapshot.isMicActive && !snapshot.isPaused && (
            <span
              data-testid="mini-orb-mic-indicator"
              title="Microphone active"
              className="absolute bottom-2.5 left-2.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#061028]/95 border border-sky-400/70 text-sky-300 shadow-md shadow-sky-500/30"
            >
              <Mic className="w-2.5 h-2.5" aria-hidden="true" />
            </span>
          )}

          {snapshot.isScreenSharing && (
            <span
              data-testid="mini-orb-screen-indicator"
              title="Screen sharing active"
              className="absolute bottom-2.5 right-2.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#061028]/95 border border-cyan-300/80 text-cyan-300 shadow-md shadow-cyan-500/30"
            >
              <Monitor className="w-2.5 h-2.5" aria-hidden="true" />
            </span>
          )}

          {snapshot.status === 'error' && (
            <span
              data-testid="mini-orb-error-indicator"
              title={snapshot.errorMessage || 'FELIX error'}
              className="absolute top-2.5 right-2.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-950/95 border border-rose-400/80 text-rose-300 shadow-md shadow-rose-500/35"
            >
              <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
            </span>
          )}
        </button>

        {/* Compact Hover Status Badge (kept inside bounds so it never clips) */}
        {isHovered && !isDragging && !previewMenuOpen && (
          <div
            role="tooltip"
            data-testid="mini-orb-tooltip"
            className="pointer-events-none absolute -bottom-0.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[#040918]/92 border border-sky-400/30 text-[10px] font-medium text-sky-100 whitespace-nowrap shadow-lg shadow-black/60"
          >
            {snapshot.statusLabel}
          </div>
        )}
      </div>

      {/* Browser-only fallback context menu (Electron uses native OS Menu.popup so it floats outside 112x112 bounds) */}
      {!bridge && previewMenuOpen && (
        <div
          role="menu"
          data-testid="mini-orb-preview-menu"
          className="fixed top-4 right-4 z-50 w-52 rounded-xl bg-[#070E22]/95 border border-sky-400/25 p-1.5 shadow-2xl shadow-black/70 text-xs text-slate-200 space-y-0.5"
        >
          <div className="px-2.5 py-1.5 text-[11px] font-medium text-sky-300 border-b border-sky-400/12">
            FELIX · {snapshot.statusLabel}
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              window.location.href = '/';
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-sky-500/14 text-left cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
            <span>Open FELIX</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => setPreviewMenuOpen(false)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-sky-500/14 text-left cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
            <span>Start voice conversation</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => setPreviewMenuOpen(false)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-sky-500/14 text-left cursor-pointer"
          >
            {snapshot.isPaused ? (
              <Play className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
            ) : (
              <Pause className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
            )}
            <span>{snapshot.isPaused ? 'Resume assistant' : 'Pause assistant'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              window.location.href = '/?openSettings=1';
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-sky-500/14 text-left cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
            <span>Settings</span>
          </button>
          <div className="my-1 border-t border-sky-400/12" />
          <button
            type="button"
            role="menuitem"
            onClick={() => setPreviewMenuOpen(false)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-500/15 text-rose-300 text-left cursor-pointer"
          >
            <Power className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exit FELIX</span>
          </button>
        </div>
      )}
    </div>
  );
}
