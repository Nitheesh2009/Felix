import { useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Info,
  Mic,
  Monitor,
  Pause,
  Play,
  Power,
  Settings,
  Terminal,
  Volume2,
  X,
} from 'lucide-react';
import { MiniOrbSnapshot, MiniOrbStatus } from '../../shared/miniOrb';
import { AmbientGlowIntensity, FelixMiniOrbCanvas, OrbVisualState } from './JarvisOrbVisualizer';

interface DesktopCompanionModalProps {
  isOpen: boolean;
  liveSnapshot: MiniOrbSnapshot;
  ambientGlow: AmbientGlowIntensity;
  onClose: () => void;
  onStartVoice: () => void;
  onTogglePause: () => void;
  onOpenSettings: () => void;
}

const PREVIEW_STATES: { id: MiniOrbStatus; label: string; visual: OrbVisualState; audio: number }[] = [
  { id: 'idle', label: 'Idle', visual: 'idle', audio: 0 },
  { id: 'listening', label: 'Listening', visual: 'listening', audio: 0.35 },
  { id: 'thinking', label: 'Thinking', visual: 'processing', audio: 0 },
  { id: 'speaking', label: 'Speaking', visual: 'speaking', audio: 0.72 },
  { id: 'background_working', label: 'Background', visual: 'background_working', audio: 0 },
  { id: 'disconnected', label: 'Disconnected', visual: 'disconnected', audio: 0 },
  { id: 'error', label: 'Error', visual: 'error', audio: 0 },
];

export function DesktopCompanionModal({
  isOpen,
  liveSnapshot,
  ambientGlow,
  onClose,
  onStartVoice,
  onTogglePause,
  onOpenSettings,
}: DesktopCompanionModalProps) {
  const [selectedPreview, setSelectedPreview] = useState<MiniOrbStatus | 'live'>('live');
  const [menuOpen, setMenuOpen] = useState(false);

  if (!isOpen) return null;

  const activeEntry =
    selectedPreview === 'live'
      ? PREVIEW_STATES.find((s) => s.id === liveSnapshot.status) ?? PREVIEW_STATES[0]
      : PREVIEW_STATES.find((s) => s.id === selectedPreview) ?? PREVIEW_STATES[0];

  const showMic = selectedPreview === 'live' ? liveSnapshot.isMicActive && !liveSnapshot.isPaused : activeEntry.id === 'listening';
  const showScreen = selectedPreview === 'live' ? liveSnapshot.isScreenSharing : activeEntry.id === 'background_working';
  const showError = activeEntry.id === 'error';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="FELIX Mini Orb Desktop Companion"
      data-testid="mini-orb-preview-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Close Mini Orb preview"
        onClick={onClose}
        className="fixed inset-0 bg-[#02050E]/78 backdrop-blur-xs cursor-default"
      />

      <div className="felix-glass relative z-10 w-full max-w-lg rounded-2xl border border-sky-400/22 shadow-2xl shadow-black/75 overflow-hidden felix-message-enter">
        <div className="px-5 py-4 border-b border-sky-400/12 flex items-center justify-between gap-3">
          <div>
            <h2
              style={{ fontFamily: 'var(--font-display)' }}
              className="text-sm font-semibold tracking-wide text-slate-100"
            >
              FELIX Mini Orb — Windows Desktop Companion
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Always-on-top transparent floating desktop overlay (78px orb)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex items-center justify-center w-8 h-8 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-sky-500/10 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Honest Environment Notice */}
          <div className="rounded-xl border border-amber-400/28 bg-amber-950/25 px-3.5 py-3 flex items-start gap-2.5 text-xs">
            <Info className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 text-slate-300 leading-relaxed">
              <p className="font-medium text-amber-100">
                Browser / Cloud Preview Active — Native Windows overlay requires the local Electron shell
              </p>
              <p className="text-slate-400">
                Web browsers cannot create transparent OS-level always-on-top desktop windows above other Windows apps. Launch FELIX Desktop on your Windows 10/11 laptop to enable the real floating Mini Orb.
              </p>
            </div>
          </div>

          {/* Live 78px Mini Orb Interactive Preview */}
          <div className="rounded-2xl border border-sky-400/16 bg-[#040712]/90 p-5 flex flex-col items-center gap-4 relative">
            <div className="relative flex items-center justify-center">
              <button
                type="button"
                data-testid="modal-mini-orb-interactive"
                title={`FELIX · ${activeEntry.label} (Right-click to preview menu)`}
                onClick={() => setMenuOpen((v) => !v)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenuOpen((v) => !v);
                }}
                className="relative w-[104px] h-[104px] rounded-full flex items-center justify-center cursor-pointer hover:scale-[1.04] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
              >
                <FelixMiniOrbCanvas
                  visualState={activeEntry.visual}
                  audioLevel={selectedPreview === 'live' ? liveSnapshot.audioLevel : activeEntry.audio}
                  ambientGlow={ambientGlow}
                  sizePx={104}
                />
                {showMic && (
                  <span className="absolute bottom-2.5 left-2.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#061028]/95 border border-sky-400/70 text-sky-300">
                    <Mic className="w-2.5 h-2.5" aria-hidden="true" />
                  </span>
                )}
                {showScreen && (
                  <span className="absolute bottom-2.5 right-2.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#061028]/95 border border-cyan-300/80 text-cyan-300">
                    <Monitor className="w-2.5 h-2.5" aria-hidden="true" />
                  </span>
                )}
                {showError && (
                  <span className="absolute top-2.5 right-2.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-950/95 border border-rose-400/80 text-rose-300">
                    <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
                  </span>
                )}
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  data-testid="modal-mini-orb-menu"
                  className="absolute left-full ml-3 top-0 z-20 w-48 rounded-xl bg-[#070E22]/96 border border-sky-400/28 p-1.5 shadow-2xl shadow-black/80 text-xs text-slate-200 space-y-0.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onClose();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-sky-500/14 text-left cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                    <span>Open FELIX</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onClose();
                      onStartVoice();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-sky-500/14 text-left cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                    <span>Start voice conversation</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onTogglePause();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-sky-500/14 text-left cursor-pointer"
                  >
                    {liveSnapshot.isPaused ? (
                      <Play className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                    ) : (
                      <Pause className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                    )}
                    <span>{liveSnapshot.isPaused ? 'Resume assistant' : 'Pause assistant'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onClose();
                      onOpenSettings();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-sky-500/14 text-left cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                    <span>Settings</span>
                  </button>
                  <div className="my-1 border-t border-sky-400/12" />
                  <div className="px-2.5 py-1.5 text-[11px] text-slate-500 flex items-center gap-2">
                    <Power className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Exit FELIX (Desktop only)</span>
                  </div>
                </div>
              )}
            </div>

            <div className="text-center space-y-1">
              <p className="text-xs font-medium text-sky-200">
                {selectedPreview === 'live' ? `Live State: ${liveSnapshot.statusLabel}` : `Preview: ${activeEntry.label}`}
              </p>
              <p className="text-[11px] text-slate-400">
                Click or right-click the orb above to preview its desktop menu
              </p>
            </div>

            {/* State Preview Selector */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setSelectedPreview('live')}
                className={`px-2.5 h-7 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                  selectedPreview === 'live'
                    ? 'bg-sky-500/20 border-sky-400/45 text-sky-100'
                    : 'bg-[#0A1328]/70 border-sky-400/12 text-slate-400 hover:text-slate-200'
                }`}
              >
                Live
              </button>
              {PREVIEW_STATES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedPreview(item.id)}
                  className={`px-2.5 h-7 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                    selectedPreview === item.id
                      ? 'bg-sky-500/20 border-sky-400/45 text-sky-100'
                      : 'bg-[#0A1328]/70 border-sky-400/12 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Local Windows Launch Command */}
          <div className="rounded-xl border border-sky-400/16 bg-[#070E22]/85 p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-slate-200 font-medium">
              <Terminal className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span>Run as Genuine Windows Desktop Companion</span>
            </div>
            <pre className="rounded-lg bg-[#030610] border border-sky-400/12 px-3 py-2 font-mono text-[11px] text-sky-200 overflow-x-auto">
              npm install -D electron{'\n'}npm run desktop
            </pre>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Starts the local FELIX server and Electron desktop shell with a transparent, frameless, always-on-top, draggable Mini Orb that remembers its position and keeps FELIX active when minimized.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
