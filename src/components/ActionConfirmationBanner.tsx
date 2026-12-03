import { Check, ExternalLink, OctagonX, ShieldAlert, X } from 'lucide-react';
import { PendingActionProposal } from '../../shared/protocol';

interface ActionConfirmationBannerProps {
  pendingProposal: PendingActionProposal | null;
  recentResult: PendingActionProposal | null;
  isSubmitting?: boolean;
  onApprove: (actionId: string) => void;
  onDeny: (actionId: string) => void;
  onEmergencyStop: () => void;
  onDismissResult: () => void;
}

export function ActionConfirmationBanner({
  pendingProposal,
  recentResult,
  isSubmitting = false,
  onApprove,
  onDeny,
  onEmergencyStop,
  onDismissResult,
}: ActionConfirmationBannerProps) {
  if (pendingProposal) {
    const paramEntries = Object.entries(pendingProposal.params).filter(([, v]) => Boolean(v));
    return (
      <div
        role="alertdialog"
        aria-label="FELIX action confirmation required"
        data-testid="action-confirmation-card"
        className="felix-glass relative z-40 pointer-events-auto w-full max-w-xl rounded-2xl border border-sky-400/35 px-4 py-3.5 shadow-2xl shadow-black/55 space-y-3 felix-message-enter"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldAlert className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-sky-200">
                Action Approval Required · {pendingProposal.title}
              </p>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                {pendingProposal.explanation}
              </p>
            </div>
          </div>
        </div>

        {paramEntries.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-400 pt-2 border-t border-sky-400/12">
            {paramEntries.map(([key, value]) => (
              <span key={key} className="truncate max-w-full">
                <span className="text-slate-500">{key}:</span> {value}
              </span>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => onApprove(pendingProposal.id)}
              data-testid="approve-action-btn"
              className="touch-manipulation inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-sky-400 hover:bg-sky-300 active:bg-sky-200 disabled:opacity-60 text-[#040B1A] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSubmitting ? 'Working...' : 'Approve & Run'}</span>
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => onDeny(pendingProposal.id)}
              data-testid="deny-action-btn"
              className="touch-manipulation inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#0D1630]/90 hover:bg-slate-800 disabled:opacity-60 text-slate-200 text-xs font-medium border border-sky-400/18 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Deny</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onEmergencyStop}
            className="touch-manipulation inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 text-rose-200 text-xs font-medium border border-rose-400/30 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <OctagonX className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Stop Control</span>
          </button>
        </div>
      </div>
    );
  }

  if (recentResult) {
    const isSuccess = recentResult.status === 'executed';
    const isBlocked = recentResult.status === 'rejected' || recentResult.status === 'stopped';
    const borderClass = isSuccess
      ? 'border-sky-400/25 text-slate-200'
      : isBlocked
        ? 'border-amber-400/30 bg-amber-950/30 text-amber-100'
        : 'border-rose-400/30 bg-rose-950/35 text-rose-100';

    return (
      <div
        role="status"
        data-testid="action-result-banner"
        className={`felix-glass w-full max-w-xl rounded-2xl border px-4 py-2.5 text-xs flex items-start justify-between gap-3 shadow-lg shadow-black/40 felix-message-enter ${borderClass}`}
      >
        <div className="min-w-0 space-y-1">
          <p className="font-medium">
            {recentResult.title} · <span className="capitalize">{recentResult.status}</span>
          </p>
          {recentResult.resultMessage && (
            <p className="text-slate-300 leading-relaxed">{recentResult.resultMessage}</p>
          )}
          {recentResult.openUrlInBrowser && (
            <a
              href={recentResult.openUrlInBrowser}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sky-300 hover:text-sky-200 underline underline-offset-2 font-medium pt-0.5"
            >
              <span>Open {recentResult.openUrlInBrowser}</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={onDismissResult}
          aria-label="Dismiss action result"
          className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-sky-500/10 shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return null;
}
