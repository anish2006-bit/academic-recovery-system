import { ArrowDownRight, ArrowRight, ArrowUpRight, GitCompareArrows, X } from 'lucide-react';
import { comparePlanSnapshots } from '../lib/comparison';
import { PlanSnapshot } from '../types/api';

interface PlanComparisonProps {
  previous: PlanSnapshot;
  current: PlanSnapshot;
  onDismiss: () => void;
}

export function PlanComparison({ previous, current, onDismiss }: PlanComparisonProps) {
  const diff = comparePlanSnapshots(previous, current);

  const formatDelta = (value: number, suffix = 'm') => {
    if (value === 0) return `0${suffix}`;
    return value > 0 ? `+${value}${suffix}` : `${value}${suffix}`;
  };

  return (
    <section
      aria-label="Previous vs current plan comparison"
      className="animate-fade-in rounded-2xl border border-teal-border bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-soft text-teal-dark">
            <GitCompareArrows className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-editorial text-lg font-semibold text-navy">
              Plan Comparison: Previous vs Updated
            </h2>
            <p className="text-xs text-slate-meta">
              <span className="font-medium text-navy-muted">{previous.label}</span>
              {' → '}
              <span className="font-medium text-teal-dark">{current.label}</span>
              {current.missedMinutes ? ` (${current.missedMinutes} min logged as missed)` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-2.5 py-1 text-xs font-medium text-navy-muted hover:bg-subtle hover:text-navy"
          aria-label="Close comparison view"
        >
          <X className="h-3.5 w-3.5" />
          Close
        </button>
      </div>

      {/* Top KPI deltas */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border-subtle bg-canvas p-3.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-meta">
            Available Window
          </span>
          <div className="mt-1 flex items-center gap-2 font-mono text-sm tabular-nums">
            <span className="text-navy-muted line-through">{diff.oldAvailableMinutes}m</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-meta" />
            <span className="text-base font-semibold text-navy">{diff.newAvailableMinutes}m</span>
            <span
              className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                diff.availableDelta < 0
                  ? 'bg-amber-soft text-amber-text'
                  : diff.availableDelta > 0
                    ? 'bg-emerald-soft text-emerald-text'
                    : 'bg-subtle text-navy-muted'
              }`}
            >
              {formatDelta(diff.availableDelta)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-border-subtle bg-canvas p-3.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-meta">
            Scheduled Time
          </span>
          <div className="mt-1 flex items-center gap-2 font-mono text-sm tabular-nums">
            <span className="text-navy-muted">{diff.oldScheduledMinutes}m</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-meta" />
            <span className="text-base font-semibold text-navy">{diff.newScheduledMinutes}m</span>
            <span
              className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                diff.scheduledDelta < 0
                  ? 'bg-amber-soft text-amber-text'
                  : diff.scheduledDelta > 0
                    ? 'bg-emerald-soft text-emerald-text'
                    : 'bg-subtle text-navy-muted'
              }`}
            >
              {formatDelta(diff.scheduledDelta)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-border-subtle bg-canvas p-3.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-meta">
            Spare Minutes
          </span>
          <div className="mt-1 flex items-center gap-2 font-mono text-sm tabular-nums">
            <span className="text-navy-muted">{diff.oldUnusedMinutes}m</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-meta" />
            <span className="text-base font-semibold text-teal-dark">{diff.newUnusedMinutes}m</span>
            <span className="ml-auto rounded-full bg-subtle px-2 py-0.5 text-[11px] font-semibold text-navy-muted">
              {formatDelta(diff.unusedDelta)}
            </span>
          </div>
        </div>
      </div>

      {/* Next block & newly deferred callouts */}
      {(diff.oldNextTopic !== diff.newNextTopic ||
        diff.newlyDeferred.length > 0 ||
        diff.newlyCleared.length > 0) && (
        <div className="flex flex-wrap gap-2 text-xs">
          {diff.oldNextTopic !== diff.newNextTopic && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-teal-border bg-teal-soft px-3 py-1.5 text-teal-dark">
              Next block shifted: <strong>{diff.oldNextTopic ?? 'None'}</strong> →{' '}
              <strong>{diff.newNextTopic ?? 'None'}</strong>
            </span>
          )}
          {diff.newlyDeferred.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-border bg-amber-soft px-3 py-1.5 text-amber-text">
              Newly deferred: <strong>{diff.newlyDeferred.join(', ')}</strong>
            </span>
          )}
          {diff.newlyCleared.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-border bg-emerald-soft px-3 py-1.5 text-emerald-text">
              Newly cleared: <strong>{diff.newlyCleared.join(', ')}</strong>
            </span>
          )}
        </div>
      )}

      {/* Per-topic diff table */}
      <div className="overflow-x-auto thin-scroll">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-slate-meta">
              <th className="py-2 pr-3 font-semibold">Topic</th>
              <th className="py-2 px-3 text-right font-semibold">Previous</th>
              <th className="py-2 px-3 text-right font-semibold">Updated</th>
              <th className="py-2 px-3 text-right font-semibold">Change</th>
              <th className="py-2 pl-3 text-right font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle/70">
            {diff.topicDiffs.map((row) => (
              <tr key={row.topic} className="hover:bg-canvas/70">
                <td className="py-2.5 pr-3 font-medium text-navy">{row.topic}</td>
                <td className="py-2.5 px-3 text-right font-mono text-navy-muted tabular-nums">
                  {row.oldMinutes}m
                </td>
                <td className="py-2.5 px-3 text-right font-mono font-semibold text-navy tabular-nums">
                  {row.newMinutes}m
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  <span
                    className={`inline-flex items-center gap-0.5 font-semibold ${
                      row.deltaMinutes < 0
                        ? 'text-amber-text'
                        : row.deltaMinutes > 0
                          ? 'text-emerald-text'
                          : 'text-slate-meta'
                    }`}
                  >
                    {row.deltaMinutes < 0 && <ArrowDownRight className="h-3 w-3" />}
                    {row.deltaMinutes > 0 && <ArrowUpRight className="h-3 w-3" />}
                    {formatDelta(row.deltaMinutes)}
                  </span>
                </td>
                <td className="py-2.5 pl-3 text-right">
                  {row.isDeferred && !row.wasDeferred ? (
                    <span className="rounded-full border border-amber-border bg-amber-soft px-2 py-0.5 text-[10px] font-semibold text-amber-text">
                      Newly deferred
                    </span>
                  ) : !row.isDeferred && row.wasDeferred ? (
                    <span className="rounded-full border border-emerald-border bg-emerald-soft px-2 py-0.5 text-[10px] font-semibold text-emerald-text">
                      Cleared
                    </span>
                  ) : row.isDeferred ? (
                    <span className="text-[11px] text-amber-text">Deferred</span>
                  ) : (
                    <span className="text-[11px] text-emerald-text">Ready / Done</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
