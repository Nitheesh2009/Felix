import { AlertTriangle, Eye, Loader2, MonitorOff, MonitorUp, RefreshCw, X } from 'lucide-react';
import { ScreenCaptureErrorInfo } from '../services/screenCapture';

interface ScreenVisionBarProps {
  isSharing: boolean;
  surfaceLabel: string | null;
  isAnalyzing: boolean;
  pendingVoiceRequest: { requestId: string; question: string } | null;
  visionNotice: ScreenCaptureErrorInfo | null;
  onGrantAndRespond: () => void;
  onDenyVoiceRequest: () => void;
  onInspectNow: () => void;
  onStopSharing: () => void;
  onRetryShare: () => void;
  onDismissNotice: () => void;
}

export function ScreenVisionBar({
  isSharing,
  surfaceLabel,
  isAnalyzing,
  pendingVoiceRequest,
  visionNotice,
  onGrantAndRespond,
  onDenyVoiceRequest,
  onInspectNow,
  onStopSharing,
  onRetryShare,
  onDismissNotice,
}: ScreenVisionBarProps) {
  return (
    <>
      {visionNotice && (!isSharing || visionNotice.code !== 'stopped_by_user') && (
        <div
          role={visionNotice.code === 'stopped_by_user' ? 'status' : 'alert'}
          data-testid="screen-vision-notice"
          data-error-code={visionNotice.code}
          className={`felix-glass relative z-40 pointer-events-auto w-full max-w-xl rounded-2xl border px-4 py-3 text-xs space-y-2 shadow-xl shadow-black/45 felix-message-enter ${
            visionNotice.code === 'stopped_by_user'
              ? 'border-sky-400/20 text-slate-200'
              : 'border-amber-400/35 bg-amber-950/35 text-amber-100'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  visionNotice.code === 'stopped_by_user' ? 'text-sky-300' : 'text-amber-300'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-1">
                <p className="font-semibold text-slate-100">{visionNotice.title}</p>
                <p className="text-slate-300 leading-relaxed">{visionNotice.message}</p>
                {visionNotice.guidance && (
                  <p className="text-slate-400 leading-relaxed">{visionNotice.guidance}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissNotice}
              aria-label="Dismiss screen vision notice"
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-sky-500/10 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {visionNotice.canRetry && (
            <div className="flex items-center justify-end pt-0.5">
              <button
                type="button"
                onClick={onRetryShare}
                data-testid="retry-screen-share-btn"
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/30 text-xs font-medium transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Try Again</span>
              </button>
            </div>
          )}
        </div>
      )}

      {pendingVoiceRequest && !isSharing && (
        <div
          role="alertdialog"
          aria-label="Screen permission requested by FELIX"
          data-testid="screen-permission-request"
          className="felix-glass relative z-40 pointer-events-auto w-full max-w-xl rounded-2xl border border-sky-400/35 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl shadow-black/50 felix-message-enter"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-sky-200">
              FELIX requests one-time screen access
            </p>
            <p className="text-xs text-slate-300 mt-0.5 truncate">
              Question: &ldquo;{pendingVoiceRequest.question}&rdquo;
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onGrantAndRespond}
              className="touch-manipulation inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-[#040B1A] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
            >
              <MonitorUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Share Screen</span>
            </button>
            <button
              type="button"
              onClick={onDenyVoiceRequest}
              className="touch-manipulation inline-flex items-center h-9 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
            >
              Not now
            </button>
          </div>
        </div>
      )}

      {isSharing && (
        <div
          role="status"
          data-testid="screen-vision-active-bar"
          className="felix-glass relative z-40 pointer-events-auto w-full max-w-xl rounded-2xl border border-cyan-400/30 px-4 py-2.5 flex items-center justify-between gap-3 shadow-xl shadow-black/45 felix-message-enter"
        >
          <div className="flex items-center gap-2.5 min-w-0 text-xs">
            <span className="inline-block h-2 w-2 rounded-full bg-cyan-400 shrink-0" aria-hidden="true" />
            <span className="font-medium text-cyan-200 whitespace-nowrap">Screen Vision Active</span>
            {surfaceLabel && (
              <>
                <span aria-hidden="true" className="text-slate-600 hidden sm:inline">
                  ·
                </span>
                <span className="text-slate-400 truncate hidden sm:inline">{surfaceLabel}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onInspectNow}
              disabled={isAnalyzing}
              className="touch-manipulation inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/30 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Analyzing</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Inspect Now</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onStopSharing}
              aria-label="Stop screen sharing immediately"
              className="touch-manipulation inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 text-rose-200 border border-rose-400/30 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
            >
              <MonitorOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Stop Sharing</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
