import { Minimize2, OctagonX, PanelRight, SlidersHorizontal } from 'lucide-react';
import { CapabilitySettings } from '../../shared/protocol';
import { AssistantPhase, ConnectionState } from '../state/jarvisReducer';

interface TopBarProps {
  connectionState: ConnectionState;
  phase: AssistantPhase;
  reconnectAttempt: number;
  capabilities: CapabilitySettings;
  isScreenSharing: boolean;
  isAnalyzingScreen: boolean;
  emergencyStopped: boolean;
  hasPendingAction: boolean;
  isTranscriptOpen: boolean;
  isSettingsOpen: boolean;
  isDesktopShell: boolean;
  onToggleTranscript: () => void;
  onToggleSettings: () => void;
  onMinimizeToMiniOrb: () => void;
  onEmergencyStop: () => void;
}

function getStatusDisplay(
  connectionState: ConnectionState,
  phase: AssistantPhase,
  reconnectAttempt: number,
  isAnalyzingScreen: boolean
): { label: string; detail: string; dotClass: string; textClass: string } {
  if (connectionState === 'error') {
    return {
      label: 'Error',
      detail: 'Action required',
      dotClass: 'bg-rose-400',
      textClass: 'text-rose-300',
    };
  }
  if (connectionState === 'reconnecting') {
    return {
      label: 'Reconnecting',
      detail: `Attempt ${reconnectAttempt}`,
      dotClass: 'bg-indigo-400',
      textClass: 'text-indigo-200',
    };
  }
  if (connectionState === 'connecting') {
    return {
      label: 'Connecting',
      detail: 'Establishing voice link',
      dotClass: 'bg-sky-400',
      textClass: 'text-sky-200',
    };
  }
  if (isAnalyzingScreen) {
    return {
      label: connectionState === 'connected' ? 'Connected' : 'Ready',
      detail: 'Thinking',
      dotClass: 'bg-indigo-400',
      textClass: 'text-indigo-200',
    };
  }
  if (connectionState === 'connected') {
    if (phase === 'speaking') {
      return {
        label: 'Connected',
        detail: 'Speaking',
        dotClass: 'bg-cyan-300',
        textClass: 'text-cyan-200',
      };
    }
    if (phase === 'muted') {
      return {
        label: 'Connected',
        detail: 'Muted',
        dotClass: 'bg-slate-400',
        textClass: 'text-slate-300',
      };
    }
    return {
      label: 'Connected',
      detail: 'Listening',
      dotClass: 'bg-sky-400',
      textClass: 'text-sky-200',
    };
  }
  return {
    label: 'Ready',
    detail: 'Standby',
    dotClass: 'bg-sky-500/50',
    textClass: 'text-slate-300',
  };
}

export function TopBar({
  connectionState,
  phase,
  reconnectAttempt,
  capabilities,
  isScreenSharing,
  isAnalyzingScreen,
  emergencyStopped,
  hasPendingAction,
  isTranscriptOpen,
  isSettingsOpen,
  isDesktopShell,
  onToggleTranscript,
  onToggleSettings,
  onMinimizeToMiniOrb,
  onEmergencyStop,
}: TopBarProps) {
  const status = getStatusDisplay(connectionState, phase, reconnectAttempt, isAnalyzingScreen);
  const showEmergencyStop =
    capabilities.computerControlEnabled || hasPendingAction || isScreenSharing;

  return (
    <header className="h-14 shrink-0 border-b border-sky-400/10 bg-[#040712]/85 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
      {/* Zone 1: Clean FELIX Wordmark */}
      <span
        style={{ fontFamily: 'var(--font-display)' }}
        className="text-base sm:text-lg font-semibold tracking-[0.28em] text-slate-100 whitespace-nowrap shrink-0 select-none"
      >
        FELIX
      </span>

      {/* Zone 2: Live Connection & Capability Status (clean unboxed text) */}
      <div
        role="status"
        aria-live="polite"
        data-testid="connection-status-indicator"
        className="flex items-center gap-2 text-xs sm:text-[13px] whitespace-nowrap truncate"
      >
        <span
          aria-hidden="true"
          className={`inline-block h-2 w-2 rounded-full shrink-0 transition-colors duration-200 ${status.dotClass}`}
        />
        <span className={`font-medium ${status.textClass}`}>{status.label}</span>
        <span aria-hidden="true" className="text-slate-600 hidden sm:inline">
          ·
        </span>
        <span className="text-slate-400 hidden sm:inline">{status.detail}</span>

        {isScreenSharing && (
          <>
            <span aria-hidden="true" className="text-slate-600 hidden md:inline">
              ·
            </span>
            <span className="text-cyan-300 font-medium hidden md:inline">Screen live</span>
          </>
        )}

        <span aria-hidden="true" className="text-slate-600 hidden lg:inline">
          ·
        </span>
        <span
          className={`hidden lg:inline ${
            emergencyStopped
              ? 'text-rose-300 font-medium'
              : capabilities.computerControlEnabled
                ? 'text-slate-400'
                : 'text-slate-500'
          }`}
        >
          {emergencyStopped
            ? 'Control stopped'
            : capabilities.computerControlEnabled
              ? 'Control armed'
              : 'Control off'}
        </span>
      </div>

      {/* Zone 3: Workspace Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {showEmergencyStop && (
          <button
            type="button"
            onClick={onEmergencyStop}
            aria-label="Emergency stop control"
            data-testid="emergency-stop-btn"
            className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 border border-rose-400/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
          >
            <OctagonX className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Stop Control</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTranscript}
          aria-expanded={isTranscriptOpen}
          aria-label={isTranscriptOpen ? 'Hide transcript panel' : 'Show transcript panel'}
          className={`inline-flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
            isTranscriptOpen
              ? 'bg-sky-500/12 text-sky-200 border border-sky-400/25'
              : 'text-slate-400 hover:text-slate-100 hover:bg-sky-500/8 border border-transparent'
          }`}
        >
          <PanelRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Transcript</span>
        </button>

        <button
          type="button"
          onClick={onMinimizeToMiniOrb}
          data-testid="minimize-to-mini-orb-btn"
          aria-label={
            isDesktopShell
              ? 'Minimize FELIX to floating Mini Orb'
              : 'Open FELIX Mini Orb desktop companion preview'
          }
          title={
            isDesktopShell
              ? 'Minimize to floating Mini Orb (keeps FELIX running in background)'
              : 'FELIX Mini Orb (Windows Desktop Companion)'
          }
          className="inline-flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-xl text-xs font-medium text-slate-300 hover:text-sky-200 hover:bg-sky-500/10 border border-sky-400/14 hover:border-sky-400/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          <Minimize2 className="w-4 h-4 shrink-0 text-sky-300" aria-hidden="true" />
          <span className="hidden lg:inline">Mini Orb</span>
        </button>

        <button
          type="button"
          onClick={onToggleSettings}
          aria-expanded={isSettingsOpen}
          aria-label="Open FELIX settings"
          className={`inline-flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
            isSettingsOpen
              ? 'bg-sky-500/12 text-sky-200 border border-sky-400/25'
              : 'text-slate-400 hover:text-slate-100 hover:bg-sky-500/8 border border-transparent'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Settings</span>
        </button>
      </div>
    </header>
  );
}
