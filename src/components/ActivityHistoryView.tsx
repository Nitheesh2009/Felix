import { Trash2 } from 'lucide-react';
import { ActivityLogEntry } from '../../shared/protocol';

interface ActivityHistoryViewProps {
  entries: ActivityLogEntry[];
  onClear: () => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function getStatusAccent(status: ActivityLogEntry['status']): {
  text: string;
  marker: string;
} {
  switch (status) {
    case 'success':
      return { text: 'text-sky-300', marker: 'bg-sky-400' };
    case 'pending':
      return { text: 'text-indigo-300', marker: 'bg-indigo-400' };
    case 'blocked':
      return { text: 'text-amber-300', marker: 'bg-amber-400' };
    case 'error':
      return { text: 'text-rose-300', marker: 'bg-rose-400' };
  }
}

export function ActivityHistoryView({ entries, onClear }: ActivityHistoryViewProps) {
  return (
    <div className="space-y-4" data-testid="activity-history">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-sky-400/12">
        <div>
          <h3 className="text-xs font-semibold text-slate-100">Activity Timeline</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Audit trail of FELIX screen inspections, computer control actions, and memory updates.
          </p>
        </div>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear activity history"
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl text-xs text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 shrink-0 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="py-10 text-center space-y-1.5">
          <p className="text-xs font-medium text-slate-300">No activity recorded yet</p>
          <p className="text-xs text-slate-500">
            Screen inspections, approved computer operations, and saved memories will appear here.
          </p>
        </div>
      ) : (
        <ol className="relative pl-4 space-y-4 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-sky-400/16">
          {entries.map((item) => {
            const accent = getStatusAccent(item.status);
            return (
              <li
                key={item.id}
                data-testid="activity-item"
                className="relative pl-3 pb-3 border-b border-sky-400/10 last:border-b-0 space-y-1"
              >
                <span
                  aria-hidden="true"
                  className={`absolute -left-[15px] top-1.5 h-2 w-2 rounded-full ${accent.marker}`}
                />
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400 capitalize">
                    {item.category} · <span className={accent.text}>{item.status}</span>
                  </span>
                  <time className="font-mono tabular-nums text-slate-500">
                    {formatTime(item.timestamp)}
                  </time>
                </div>
                <p className="text-xs font-medium text-slate-100">{item.title}</p>
                <p className="text-xs text-slate-400 leading-relaxed break-words">{item.detail}</p>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
