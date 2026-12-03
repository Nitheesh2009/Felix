import { FormEvent, useEffect, useRef, useState } from 'react';
import { Download, Send, Trash2, X } from 'lucide-react';
import { ConnectionState, TranscriptMessage } from '../state/jarvisReducer';

interface TranscriptPanelProps {
  messages: TranscriptMessage[];
  connectionState: ConnectionState;
  isOpen: boolean;
  onCloseMobile: () => void;
  onClear: () => void;
  onSendText: (text: string) => void;
}

const STARTER_PROMPTS = [
  { label: 'Introduce yourself', text: 'Hello FELIX, introduce yourself briefly.' },
  { label: 'தமிழில் பேசு (Tamil)', text: 'வணக்கம் FELIX, என்னுடன் தமிழில் பேசலாமா?' },
  {
    label: 'Remember a project',
    text: 'Remember that I am building ResearchPaperAI in Kotlin and Jetpack Compose.',
  },
  { label: 'Workspace folder', text: 'Create a folder named AI Projects in my workspace.' },
];

function formatTimestamp(ts: number): string {
  const date = new Date(ts);
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function TranscriptPanel({
  messages,
  connectionState,
  isOpen,
  onCloseMobile,
  onClear,
  onSendText,
}: TranscriptPanelProps) {
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendText(trimmed);
    setDraft('');
  };

  const handleExport = () => {
    if (messages.length === 0) return;
    const lines = messages.map(
      (m) => `[${formatTimestamp(m.timestamp)}] ${m.role === 'user' ? 'You' : 'FELIX'}: ${m.text}`
    );
    const blob = new Blob([lines.join('\n\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `felix-transcript-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <aside
      aria-label="Live conversation transcript"
      data-testid="transcript-panel"
      className="felix-glass fixed top-14 bottom-0 right-0 z-30 w-full sm:w-[370px] lg:static lg:inset-auto lg:w-[356px] xl:w-[380px] shrink-0 flex flex-col border-l border-sky-400/12"
    >
      {/* Compact Header */}
      <div className="h-12 px-5 shrink-0 border-b border-sky-400/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <h2
            style={{ fontFamily: 'var(--font-display)' }}
            className="text-sm font-semibold text-slate-100 whitespace-nowrap"
          >
            Transcript
          </h2>
          {messages.length > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-600 text-xs">
                ·
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                {messages.length} {messages.length === 1 ? 'turn' : 'turns'}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            disabled={messages.length === 0}
            aria-label="Export transcript"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-sky-500/10 disabled:text-slate-700 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onClear}
            disabled={messages.length === 0}
            aria-label="Clear transcript"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 disabled:text-slate-700 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close transcript panel"
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-sky-500/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scrollable Conversation Stream */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 py-4 space-y-3"
        role="log"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col justify-center py-6 px-1 space-y-6">
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-slate-200">Conversation stream</p>
              <p className="text-xs leading-relaxed text-slate-400">
                Speak naturally in English or Tamil (தமிழ்). Your voice turns and FELIX responses
                appear here in real time.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-slate-500">Try asking FELIX</p>
              <div className="flex flex-col gap-2">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => onSendText(item.text)}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#0A1328]/75 hover:bg-[#0F1C3A]/90 border border-sky-400/12 hover:border-sky-400/32 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <span className="block text-xs font-medium text-slate-200">{item.label}</span>
                    <span className="block text-xs text-slate-400 mt-0.5 truncate">{item.text}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                data-testid={`transcript-item-${msg.role}`}
                className={`felix-message-enter rounded-2xl px-3.5 py-3 border transition-colors ${
                  isUser
                    ? 'bg-[#0C152B]/70 border-slate-700/45 ml-3'
                    : 'bg-sky-950/30 border-sky-400/18 mr-2'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`font-semibold ${isUser ? 'text-slate-300' : 'text-sky-300'}`}
                    >
                      {isUser ? 'You' : 'FELIX'}
                    </span>
                    {msg.interrupted && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-amber-300/90">Interrupted</span>
                      </>
                    )}
                  </div>
                  <time
                    dateTime={new Date(msg.timestamp).toISOString()}
                    className="text-[11px] font-mono tabular-nums text-slate-500"
                  >
                    {formatTimestamp(msg.timestamp)}
                  </time>
                </div>

                <p className="text-[13.5px] leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
                  {msg.text}
                  {msg.isStreaming && (
                    <span
                      aria-hidden="true"
                      className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-sky-400/80 animate-pulse"
                    />
                  )}
                </p>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Hybrid Text Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3.5 border-t border-sky-400/10 bg-[#050A19]/75 flex items-center gap-2"
      >
        <label htmlFor="felix-text-input" className="sr-only">
          Send a text message to FELIX
        </label>
        <input
          id="felix-text-input"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            connectionState === 'connected'
              ? 'Type to FELIX (English or தமிழ்)...'
              : 'Type a message to start voice session...'
          }
          className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-[#0A1328]/85 border border-sky-400/15 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50 focus:ring-1 focus:ring-sky-400/30"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send message to FELIX"
          className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:bg-slate-800/80 text-[#040B1A] disabled:text-slate-600 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </aside>
  );
}
