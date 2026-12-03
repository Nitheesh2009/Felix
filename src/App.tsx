import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, RefreshCw, X } from 'lucide-react';
import {
  DEFAULT_DESKTOP_PREFERENCES,
  MiniOrbDesktopPreferences,
  MiniOrbSnapshot,
  deriveMiniOrbPresentation,
} from '../shared/miniOrb';
import { ActionConfirmationBanner } from './components/ActionConfirmationBanner';
import { AudioWaveform } from './components/AudioWaveform';
import { DesktopCompanionModal } from './components/DesktopCompanionModal';
import { FloatingControlDock } from './components/FloatingControlDock';
import {
  AmbientGlowIntensity,
  deriveOrbVisualState,
  FelixOrbVisualizer,
  OrbVisualState,
} from './components/JarvisOrbVisualizer';
import { ScreenVisionBar } from './components/ScreenVisionBar';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TopBar } from './components/TopBar';
import { TranscriptPanel } from './components/TranscriptPanel';
import { useJarvisSession } from './hooks/useJarvisSession';
import {
  getDesktopRuntimeMode,
  getFelixDesktopBridge,
  isElectronDesktopShell,
  loadDesktopPreferences,
} from './services/desktopBridge';

function getDynamicStatusLabel(
  visualState: OrbVisualState,
  isMicDenied: boolean
): { status: string; subtitle: string; colorClass: string } {
  switch (visualState) {
    case 'processing':
      return {
        status: 'Thinking',
        subtitle: 'Connecting and processing your request',
        colorClass: 'text-indigo-300',
      };
    case 'listening':
      return {
        status: 'Listening',
        subtitle: 'Speak naturally in English or தமிழ்',
        colorClass: 'text-sky-300',
      };
    case 'speaking':
      return {
        status: 'Speaking',
        subtitle: 'Speak anytime or click the orb to interrupt',
        colorClass: 'text-cyan-300',
      };
    case 'muted':
      return {
        status: 'Muted',
        subtitle: isMicDenied
          ? 'Microphone permission disabled'
          : 'Click Unmute or press Space to speak',
        colorClass: 'text-slate-400',
      };
    case 'error':
      return {
        status: 'Error',
        subtitle: 'Review the notice above to reconnect',
        colorClass: 'text-rose-300',
      };
    case 'idle':
    default:
      return {
        status: 'Ready',
        subtitle: 'Click the orb or microphone to begin',
        colorClass: 'text-sky-300/90',
      };
  }
}

const GLOW_STORAGE_KEY = 'felix.ambientGlow';

export default function App() {
  const {
    state,
    phase,
    liveCaption,
    serverHealth,
    micWarning,
    visualizerFeed,
    connect,
    disconnect,
    toggleMute,
    interruptAssistant,
    sendTextMessage,
    setVoice,
    setLanguage,
    clearTranscript,
    clearError,
    dismissMicWarning,
    capabilities,
    emergencyStopped,
    memories,
    activityLogs,
    isScreenSharing,
    screenSurfaceLabel,
    isAnalyzingScreen,
    screenVisionNotice,
    pendingScreenRequest,
    pendingActionProposal,
    isDecidingAction,
    recentActionResult,
    startScreenShare,
    stopScreenShare,
    dismissScreenVisionNotice,
    grantPendingScreenRequest,
    denyPendingScreenRequest,
    inspectCurrentScreen,
    proposeComputerAction,
    decideActionProposal,
    triggerEmergencyStop,
    dismissActionResult,
    saveCapabilitySettings,
    refreshMemories,
    createMemory,
    updateMemory,
    deleteMemory,
    clearAllMemories,
    clearActivityHistory,
  } = useJarvisSession();

  const [isTranscriptOpen, setIsTranscriptOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('openSettings') === '1'
      : false
  );
  const [isMiniOrbModalOpen, setIsMiniOrbModalOpen] = useState(false);
  const [desktopPrefs, setDesktopPrefs] = useState<MiniOrbDesktopPreferences>(
    DEFAULT_DESKTOP_PREFERENCES
  );
  const desktopRuntimeMode = getDesktopRuntimeMode();
  const isDesktopShell = isElectronDesktopShell();

  const [ambientGlow, setAmbientGlow] = useState<AmbientGlowIntensity>(() => {
    if (typeof window === 'undefined') return 'balanced';
    const stored = window.localStorage.getItem(GLOW_STORAGE_KEY);
    if (stored === 'subtle' || stored === 'balanced' || stored === 'vivid') return stored;
    return 'balanced';
  });

  const handleSelectAmbientGlow = (glow: AmbientGlowIntensity) => {
    setAmbientGlow(glow);
    try {
      window.localStorage.setItem(GLOW_STORAGE_KEY, glow);
    } catch {
      // Ignore storage quota errors
    }
  };

  // Load persisted Electron desktop preferences & subscribe to updates/commands
  useEffect(() => {
    const bridge = getFelixDesktopBridge();
    if (!bridge) return;

    let active = true;
    void loadDesktopPreferences().then((prefs) => {
      if (active) setDesktopPrefs(prefs);
    });

    const unsubPrefs = bridge.onDesktopPreferencesUpdate?.((prefs) => {
      setDesktopPrefs(prefs);
    });

    const unsubCmd = bridge.onDesktopCommand?.((command) => {
      switch (command.type) {
        case 'open-settings':
          setIsSettingsOpen(true);
          break;
        case 'start-voice':
          void connect();
          break;
        case 'stop-voice':
          disconnect();
          break;
        case 'toggle-pause':
          void toggleMute();
          break;
        case 'exit-app':
          stopScreenShare();
          disconnect();
          break;
        case 'open-main':
        default:
          break;
      }
    });

    return () => {
      active = false;
      unsubPrefs?.();
      unsubCmd?.();
    };
  }, [connect, disconnect, stopScreenShare, toggleMute]);

  const miniOrbSnapshot = useMemo<MiniOrbSnapshot>(() => {
    const isMicActive =
      state.connectionState === 'connected' && state.micStatus === 'active' && !state.isMuted;
    const presentation = deriveMiniOrbPresentation({
      connectionState: state.connectionState,
      phase,
      isMicActive,
      isScreenSharing,
      isAnalyzingScreen,
      isDecidingAction,
      hasPendingAction: Boolean(pendingActionProposal),
      isPaused: state.isMuted,
      errorMessage: state.error?.message ?? null,
    });
    return {
      status: presentation.status,
      statusLabel: presentation.statusLabel,
      tooltip: presentation.tooltip,
      connectionState: state.connectionState,
      isVoiceActive: state.connectionState === 'connected' || state.connectionState === 'connecting',
      isPaused: state.isMuted,
      isMicActive,
      isScreenSharing,
      isWorkingInBackground: presentation.isWorkingInBackground,
      audioLevel: 0,
      ambientGlow,
      errorMessage: state.error?.message ?? null,
      updatedAt: Date.now(),
    };
  }, [
    ambientGlow,
    isAnalyzingScreen,
    isDecidingAction,
    isScreenSharing,
    pendingActionProposal,
    phase,
    state.connectionState,
    state.error?.message,
    state.isMuted,
    state.micStatus,
  ]);

  // Synchronize live state (and real audio energy while speaking/listening) to Electron Mini Orb
  useEffect(() => {
    const bridge = getFelixDesktopBridge();
    if (!bridge?.syncMiniOrbState) return;

    bridge.syncMiniOrbState({
      ...miniOrbSnapshot,
      audioLevel: visualizerFeed.getEnergyLevel(),
    });

    if (miniOrbSnapshot.status !== 'listening' && miniOrbSnapshot.status !== 'speaking') {
      return;
    }

    const timer = window.setInterval(() => {
      bridge.syncMiniOrbState?.({
        ...miniOrbSnapshot,
        audioLevel: visualizerFeed.getEnergyLevel(),
        updatedAt: Date.now(),
      });
    }, 60);

    return () => window.clearInterval(timer);
  }, [miniOrbSnapshot, visualizerFeed]);

  const handleMinimizeToMiniOrb = () => {
    const bridge = getFelixDesktopBridge();
    if (bridge?.minimizeToMiniOrb) {
      void bridge.minimizeToMiniOrb();
      return;
    }
    setIsMiniOrbModalOpen(true);
  };

  const handleUpdateDesktopPrefs = (patch: Partial<MiniOrbDesktopPreferences>) => {
    setDesktopPrefs((prev) => ({ ...prev, ...patch }));
    const bridge = getFelixDesktopBridge();
    if (bridge?.updateDesktopPreferences) {
      void bridge.updateDesktopPreferences(patch).then(setDesktopPrefs);
    }
  };

  const handleResetMiniOrbPosition = () => {
    const bridge = getFelixDesktopBridge();
    if (bridge?.resetMiniOrbPosition) {
      void bridge.resetMiniOrbPosition().then(setDesktopPrefs);
    }
  };

  const handleExitDesktopApp = () => {
    stopScreenShare();
    disconnect();
    const bridge = getFelixDesktopBridge();
    if (bridge?.exitApp) {
      void bridge.exitApp();
    }
  };

  // Keyboard shortcuts: Space to mute/unmute when connected, Escape to interrupt or close settings
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (event.key === 'Escape') {
        if (isSettingsOpen) {
          setIsSettingsOpen(false);
          return;
        }
        if (state.isAssistantSpeaking) {
          interruptAssistant();
        }
        return;
      }

      if (isTyping) return;

      if (event.code === 'Space' && state.connectionState === 'connected') {
        event.preventDefault();
        void toggleMute();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    interruptAssistant,
    isSettingsOpen,
    state.connectionState,
    state.isAssistantSpeaking,
    toggleMute,
  ]);

  const handleOrbClick = () => {
    if (state.connectionState === 'disconnected' || state.connectionState === 'error') {
      void connect();
      return;
    }
    if (state.isAssistantSpeaking) {
      interruptAssistant();
      return;
    }
    if (state.connectionState === 'connected') {
      void toggleMute();
    }
  };

  const visualState = deriveOrbVisualState(phase, isAnalyzingScreen || isDecidingAction);
  const statusInfo = getDynamicStatusLabel(visualState, state.micStatus === 'denied');

  const ambientBackdropClass =
    ambientGlow === 'vivid'
      ? 'bg-[radial-gradient(circle_at_50%_44%,_rgba(37,99,235,0.22)_0%,_rgba(79,70,229,0.08)_34%,_rgba(4,7,18,0.98)_70%,_#040712_100%)]'
      : ambientGlow === 'subtle'
        ? 'bg-[radial-gradient(circle_at_50%_44%,_rgba(37,99,235,0.08)_0%,_rgba(4,7,18,0.98)_58%,_#040712_100%)]'
        : 'bg-[radial-gradient(circle_at_50%_44%,_rgba(37,99,235,0.15)_0%,_rgba(99,102,241,0.05)_34%,_rgba(4,7,18,0.98)_68%,_#040712_100%)]';

  return (
    <div
      data-testid="felix-app"
      data-connection={state.connectionState}
      data-phase={phase}
      data-orb-state={visualState}
      data-ambient-glow={ambientGlow}
      className="h-screen w-full flex flex-col bg-[#040712] text-slate-100 overflow-hidden"
    >
      <TopBar
        connectionState={state.connectionState}
        phase={phase}
        reconnectAttempt={state.reconnectAttempt}
        capabilities={capabilities}
        isScreenSharing={isScreenSharing}
        isAnalyzingScreen={isAnalyzingScreen}
        emergencyStopped={emergencyStopped}
        hasPendingAction={Boolean(pendingActionProposal)}
        isTranscriptOpen={isTranscriptOpen}
        isSettingsOpen={isSettingsOpen}
        isDesktopShell={isDesktopShell}
        onToggleTranscript={() => setIsTranscriptOpen((v) => !v)}
        onToggleSettings={() => setIsSettingsOpen((v) => !v)}
        onMinimizeToMiniOrb={handleMinimizeToMiniOrb}
        onEmergencyStop={() => void triggerEmergencyStop()}
      />

      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Main Central Orb-Centered Stage */}
        <main
          className={`flex-1 min-w-0 relative flex flex-col justify-between overflow-hidden transition-colors duration-300 ${ambientBackdropClass}`}
        >
          {/* Top Notice Stage: Errors, Screen Vision Bar, Action Approval */}
          <div
            className={`relative shrink-0 px-4 sm:px-8 pt-3 sm:pt-4 min-h-[44px] flex flex-col items-center gap-2 ${
              pendingActionProposal || pendingScreenRequest || screenVisionNotice ? 'z-40' : 'z-20'
            }`}
          >
            {state.error && (
              <div
                role="alert"
                className="felix-glass w-full max-w-xl flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl border border-rose-400/30 bg-rose-950/40 text-xs text-rose-100 shadow-lg shadow-black/40"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                  <span className="leading-snug">{state.error.message}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {state.error.recoverable && (
                    <button
                      type="button"
                      onClick={() => void connect()}
                      className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-medium transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={clearError}
                    aria-label="Dismiss error"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            <ScreenVisionBar
              isSharing={isScreenSharing}
              surfaceLabel={screenSurfaceLabel}
              isAnalyzing={isAnalyzingScreen}
              pendingVoiceRequest={pendingScreenRequest}
              visionNotice={screenVisionNotice}
              onGrantAndRespond={() => void grantPendingScreenRequest()}
              onDenyVoiceRequest={denyPendingScreenRequest}
              onInspectNow={() => void inspectCurrentScreen()}
              onStopSharing={stopScreenShare}
              onRetryShare={() => void startScreenShare()}
              onDismissNotice={dismissScreenVisionNotice}
            />

            <ActionConfirmationBanner
              pendingProposal={pendingActionProposal}
              recentResult={recentActionResult}
              isSubmitting={isDecidingAction}
              onApprove={(id) => void decideActionProposal(id, true)}
              onDeny={(id) => void decideActionProposal(id, false)}
              onEmergencyStop={() => void triggerEmergencyStop()}
              onDismissResult={dismissActionResult}
            />

            {micWarning && !state.error && !pendingActionProposal && (
              <div
                role="status"
                className="felix-glass w-full max-w-xl flex items-center justify-between gap-3 px-4 py-2 rounded-2xl border border-amber-400/28 bg-amber-950/35 text-xs text-amber-100"
              >
                <span>{micWarning}</span>
                <button
                  type="button"
                  onClick={dismissMicWarning}
                  aria-label="Dismiss microphone notice"
                  className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-amber-300 hover:bg-amber-500/20 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* Center Focal Stage: FELIX Glass Energy Orb + Wordmark + Status + Waveform */}
          <div className="relative z-10 flex-1 min-h-0 overflow-hidden flex flex-col items-center justify-center px-6 py-2">
            <FelixOrbVisualizer
              phase={phase}
              isProcessing={isAnalyzingScreen || isDecidingAction}
              ambientGlow={ambientGlow}
              visualizerFeed={visualizerFeed}
              onOrbClick={handleOrbClick}
            />

            <div className="mt-2 max-w-xl w-full flex flex-col items-center text-center space-y-2 shrink-0">
              {/* FELIX Title + Dynamic Status Label */}
              <div className="flex flex-col items-center gap-0.5">
                <h1
                  style={{ fontFamily: 'var(--font-display)' }}
                  className="text-2xl sm:text-[28px] font-medium tracking-[0.34em] pl-[0.34em] text-slate-100 select-none"
                >
                  FELIX
                </h1>
                <div className="flex items-center gap-2 text-xs">
                  <span
                    data-testid="orb-status-label"
                    className={`font-medium ${statusInfo.colorClass}`}
                  >
                    {statusInfo.status}
                  </span>
                  <span aria-hidden="true" className="text-slate-700">
                    ·
                  </span>
                  <span className="text-slate-400">{statusInfo.subtitle}</span>
                </div>
              </div>

              {/* Real Audio-Reactive Waveform */}
              <AudioWaveform visualState={visualState} visualizerFeed={visualizerFeed} />

              {/* Restrained Live Caption */}
              {liveCaption && (
                <p
                  data-testid="live-caption"
                  className="text-sm text-slate-300/90 leading-relaxed line-clamp-2 px-4 max-w-lg"
                >
                  <span
                    className={`font-medium mr-1.5 ${
                      liveCaption.role === 'assistant' ? 'text-sky-300' : 'text-slate-300'
                    }`}
                  >
                    {liveCaption.role === 'assistant' ? 'FELIX:' : 'You:'}
                  </span>
                  {liveCaption.text}
                </p>
              )}

              {/* Quiet Unboxed Session Context */}
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <span>Voice: {state.voiceName}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Language:{' '}
                  {state.languageMode === 'auto'
                    ? 'EN / தமிழ்'
                    : state.languageMode === 'ta'
                      ? 'தமிழ்'
                      : 'English'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Memory: {capabilities.memoryEnabled ? `${memories.length} saved` : 'Off'}
                </span>
              </div>
            </div>
          </div>

          {/* Minimal Circular Control Area Below Orb */}
          <div className="relative z-20 shrink-0">
            <FloatingControlDock
              connectionState={state.connectionState}
              phase={phase}
              isMuted={state.isMuted}
              isAssistantSpeaking={state.isAssistantSpeaking}
              languageMode={state.languageMode}
              screenVisionEnabled={capabilities.screenVisionEnabled}
              isScreenSharing={isScreenSharing}
              isAnalyzingScreen={isAnalyzingScreen}
              onConnect={() => void connect()}
              onDisconnect={disconnect}
              onToggleMute={() => void toggleMute()}
              onInterrupt={interruptAssistant}
              onLanguageChange={setLanguage}
              onShareScreen={() => void startScreenShare()}
              onInspectScreen={() => void inspectCurrentScreen()}
              onSendText={(text) => void sendTextMessage(text)}
            />
          </div>
        </main>

        {/* Secondary Compact Translucent Transcript Panel */}
        <TranscriptPanel
          messages={state.messages}
          connectionState={state.connectionState}
          isOpen={isTranscriptOpen}
          onCloseMobile={() => setIsTranscriptOpen(false)}
          onClear={clearTranscript}
          onSendText={(text) => void sendTextMessage(text)}
        />
      </div>

      {/* Unified FELIX Settings, Memory & Activity Slide-Over */}
      <SettingsDrawer
        isOpen={isSettingsOpen}
        voiceName={state.voiceName}
        languageMode={state.languageMode}
        ambientGlow={ambientGlow}
        serverHealth={serverHealth}
        capabilities={capabilities}
        isScreenSharing={isScreenSharing}
        screenSurfaceLabel={screenSurfaceLabel}
        emergencyStopped={emergencyStopped}
        memories={memories}
        activityLogs={activityLogs}
        desktopRuntimeMode={desktopRuntimeMode}
        desktopPrefs={desktopPrefs}
        onSelectVoice={setVoice}
        onSelectLanguage={setLanguage}
        onSelectAmbientGlow={handleSelectAmbientGlow}
        onSaveCapabilities={(patch) => void saveCapabilitySettings(patch)}
        onUpdateDesktopPrefs={handleUpdateDesktopPrefs}
        onMinimizeToMiniOrb={handleMinimizeToMiniOrb}
        onResetMiniOrbPosition={handleResetMiniOrbPosition}
        onExitDesktopApp={handleExitDesktopApp}
        onStartScreenShare={() => void startScreenShare()}
        onStopScreenShare={stopScreenShare}
        onEmergencyStop={() => void triggerEmergencyStop()}
        onProposeAction={(type, params, reason) =>
          void proposeComputerAction(type, params, reason)
        }
        onSearchMemories={(q) => void refreshMemories(q)}
        onCreateMemory={createMemory}
        onUpdateMemory={updateMemory}
        onDeleteMemory={deleteMemory}
        onClearAllMemories={clearAllMemories}
        onClearActivity={() => void clearActivityHistory()}
        onClose={() => setIsSettingsOpen(false)}
      />

      {/* Honest Browser Preview Modal for FELIX Mini Orb (Windows Electron Shell handles native floating) */}
      <DesktopCompanionModal
        isOpen={isMiniOrbModalOpen}
        liveSnapshot={miniOrbSnapshot}
        ambientGlow={ambientGlow}
        onClose={() => setIsMiniOrbModalOpen(false)}
        onStartVoice={() => void connect()}
        onTogglePause={() => void toggleMute()}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />
    </div>
  );
}
