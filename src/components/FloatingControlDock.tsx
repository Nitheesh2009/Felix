import { FormEvent, useState } from 'react';
import {
  Eye,
  Hand,
  Keyboard,
  Loader2,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Send,
  X,
} from 'lucide-react';
import { LANGUAGE_OPTIONS, LanguageMode } from '../../shared/protocol';
import { AssistantPhase, ConnectionState } from '../state/jarvisReducer';

interface FloatingControlDockProps {
  connectionState: ConnectionState;
  phase: AssistantPhase;
  isMuted: boolean;
  isAssistantSpeaking: boolean;
  languageMode: LanguageMode;
  screenVisionEnabled: boolean;
  isScreenSharing: boolean;
  isAnalyzingScreen: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onToggleMute: () => void;
  onInterrupt: () => void;
  onLanguageChange: (mode: LanguageMode) => void;
  onShareScreen: () => void;
  onInspectScreen: () => void;
  onSendText: (text: string) => void;
}

export function FloatingControlDock({
  connectionState,
  phase,
  isMuted,
  isAssistantSpeaking,
  languageMode,
  screenVisionEnabled,
  isScreenSharing,
  isAnalyzingScreen,
  onConnect,
  onDisconnect,
  onToggleMute,
  onInterrupt,
  onLanguageChange,
  onShareScreen,
  onInspectScreen,
  onSendText,
}: FloatingControlDockProps) {
  const [showQuickInput, setShowQuickInput] = useState(false);
  const [draft, setDraft] = useState('');

  const isConnected = connectionState === 'connected';
  const isBusy = connectionState === 'connecting' || connectionState === 'reconnecting';

  const handleQuickSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendText(trimmed);
    setDraft('');
  };

  return (
    <div className="w-full max-w-2xl mx-auto px-4 pb-5 pt-2 flex flex-col items-center gap-3">
      {/* Optional Compact Inline Text Input */}
      {showQuickInput && (
        <form
          onSubmit={handleQuickSubmit}
          data-testid="quick-text-composer"
          className="felix-glass w-full max-w-md rounded-2xl border border-sky-400/20 px-3 py-2 flex items-center gap-2 shadow-xl shadow-black/40 felix-message-enter"
        >
          <label htmlFor="felix-quick-input" className="sr-only">
            Message FELIX
          </label>
          <input
            id="felix-quick-input"
            type="text"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              isConnected ? 'Ask FELIX (English or தமிழ்)...' : 'Type a message to wake FELIX...'
            }
            className="flex-1 min-w-0 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none px-1.5"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Send message to FELIX"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-sky-400 hover:bg-sky-300 disabled:bg-slate-800/80 text-[#040B1A] disabled:text-slate-600 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowQuickInput(false)}
            aria-label="Close quick text input"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full text-slate-400 hover:text-slate-200 hover:bg-sky-500/10 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </form>
      )}

      {/* Minimal Circular Control Bar */}
      <div className="felix-glass inline-flex items-center justify-center gap-3 px-4 py-2.5 rounded-full border border-sky-400/18 shadow-2xl shadow-black/50">
        {/* Screen Vision Circular Control */}
        {screenVisionEnabled && (
          <button
            type="button"
            onClick={isScreenSharing ? onInspectScreen : onShareScreen}
            disabled={isAnalyzingScreen}
            title={isScreenSharing ? 'Inspect shared screen' : 'Share screen with FELIX'}
            aria-label={isScreenSharing ? 'Inspect shared screen now' : 'Share screen with FELIX'}
            data-testid="screen-vision-btn"
            className={`inline-flex items-center justify-center w-11 h-11 rounded-full border transition-all duration-200 shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 hover:-translate-y-0.5 ${
              isScreenSharing
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 shadow-[0_0_18px_rgba(34,211,238,0.22)] hover:bg-cyan-500/28'
                : 'bg-[#0A1329]/90 text-slate-300 border-sky-400/20 hover:border-sky-400/45 hover:text-sky-200 hover:bg-sky-500/10'
            }`}
          >
            {isAnalyzingScreen ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : isScreenSharing ? (
              <Eye className="w-4 h-4" aria-hidden="true" />
            ) : (
              <MonitorUp className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        )}

        {/* Interrupt Circular Control (when FELIX is speaking) */}
        {isConnected && (
          <button
            type="button"
            onClick={onInterrupt}
            disabled={!isAssistantSpeaking}
            title="Interrupt FELIX"
            aria-label="Interrupt FELIX"
            className={`inline-flex items-center justify-center w-11 h-11 rounded-full border transition-all duration-200 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              isAssistantSpeaking
                ? 'bg-indigo-500/20 text-sky-200 border-sky-400/45 hover:bg-indigo-500/30 hover:-translate-y-0.5 cursor-pointer'
                : 'bg-[#091022]/60 text-slate-600 border-slate-800/70 cursor-not-allowed'
            }`}
          >
            <Hand className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        {/* Primary Circular Microphone / Mute Toggle */}
        {!isConnected ? (
          <button
            type="button"
            onClick={onConnect}
            disabled={isBusy}
            title={isBusy ? 'Connecting to FELIX' : 'Start voice conversation'}
            aria-label={isBusy ? 'Connecting to FELIX' : 'Start voice session'}
            data-testid="primary-voice-btn"
            className="inline-flex items-center justify-center w-13 h-13 rounded-full bg-gradient-to-b from-sky-400 to-blue-500 hover:from-sky-300 hover:to-blue-400 active:scale-95 disabled:opacity-60 text-[#030B18] shadow-[0_0_24px_rgba(56,189,248,0.38)] border border-sky-200/40 transition-all duration-200 shrink-0 cursor-pointer disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#040712]"
          >
            {isBusy ? (
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            ) : (
              <Mic className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleMute}
            title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            aria-pressed={isMuted}
            data-testid="mute-toggle-btn"
            className={`inline-flex items-center justify-center w-13 h-13 rounded-full border transition-all duration-200 shrink-0 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              isMuted
                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/45 shadow-[0_0_16px_rgba(251,191,36,0.18)]'
                : 'bg-gradient-to-b from-sky-400 to-blue-500 hover:from-sky-300 hover:to-blue-400 text-[#030B18] border-sky-200/40 shadow-[0_0_24px_rgba(56,189,248,0.38)]'
            }`}
          >
            {isMuted ? (
              <MicOff className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Mic className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        )}

        {/* Quick Text Input Toggle Circular Button */}
        <button
          type="button"
          onClick={() => setShowQuickInput((v) => !v)}
          aria-expanded={showQuickInput}
          title={showQuickInput ? 'Hide text input' : 'Type a message to FELIX'}
          aria-label={showQuickInput ? 'Hide quick text input' : 'Type a message to FELIX'}
          data-testid="quick-text-toggle-btn"
          className={`inline-flex items-center justify-center w-11 h-11 rounded-full border transition-all duration-200 shrink-0 cursor-pointer hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
            showQuickInput
              ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
              : 'bg-[#0A1329]/90 text-slate-300 border-sky-400/20 hover:border-sky-400/45 hover:text-sky-200 hover:bg-sky-500/10'
          }`}
        >
          <Keyboard className="w-4 h-4" aria-hidden="true" />
        </button>

        {/* End Conversation Circular Button (when connected or connecting) */}
        {(isConnected || isBusy) && (
          <button
            type="button"
            onClick={onDisconnect}
            title="End conversation"
            aria-label="End voice session"
            data-testid="disconnect-btn"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-rose-500/12 hover:bg-rose-500/24 text-rose-300 border border-rose-400/30 transition-all duration-200 shrink-0 cursor-pointer hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
          >
            <PhoneOff className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Quiet Secondary Row: Language Switch & Contextual Hint */}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
        <div
          role="group"
          aria-label="Conversation language"
          className="inline-flex items-center gap-1"
        >
          {LANGUAGE_OPTIONS.map((option, idx) => {
            const active = languageMode === option.id;
            return (
              <span key={option.id} className="inline-flex items-center gap-1">
                {idx > 0 && (
                  <span aria-hidden="true" className="text-slate-700">
                    /
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onLanguageChange(option.id)}
                  aria-pressed={active}
                  className={`px-1.5 py-0.5 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                    active ? 'text-sky-300 font-medium' : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {option.nativeLabel}
                </button>
              </span>
            );
          })}
        </div>

        <span aria-hidden="true" className="text-slate-700 hidden sm:inline">
          ·
        </span>

        <span className="hidden sm:inline text-slate-500">
          {isConnected
            ? phase === 'speaking'
              ? 'Speak anytime or press Esc to interrupt'
              : 'Press Space to mute · Ask about your screen, apps, or memory'
            : 'Click the orb or microphone to talk with FELIX'}
        </span>
      </div>
    </div>
  );
}
