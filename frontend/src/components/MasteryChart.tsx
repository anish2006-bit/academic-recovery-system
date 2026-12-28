import { BarChart3 } from 'lucide-react';
import { getTopicColor, MASTERY_THRESHOLD_PERCENT, roundUpToBlock } from '../lib/format';
import { EditableTopic, PlanResponse } from '../types/api';

interface MasteryChartProps {
  topics: EditableTopic[];
  plan: PlanResponse | null;
  selectedTopic: string | null;
  onSelectTopic: (name: string | null) => void;
}

export function MasteryChart({ topics, plan, selectedTopic, onSelectTopic }: MasteryChartProps) {
  const scheduledMap = new Map<string, number>();
  if (plan) {
    for (const s of plan.sessions) {
      scheduledMap.set(s.topic, (scheduledMap.get(s.topic) ?? 0) + s.minutes);
    }
  }

  const totalWeight = topics.reduce((sum, t) => {
    const w = Number(t.weight);
    return sum + (Number.isFinite(w) && w > 0 ? w : 0);
  }, 0);

  return (
    <section
      aria-label="Mastery readiness vs 80% threshold"
      className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-teal" aria-hidden="true" />
          <h2 className="font-editorial text-lg font-semibold text-navy">
            Mastery &amp; Prerequisite Threshold
          </h2>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-meta">
          <span className="inline-block h-3 w-0.5 bg-navy/70" aria-hidden="true" />
          80% clears prerequisite
        </span>
      </div>

      {topics.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-meta">
          Add topics to visualize estimated mastery and weight shares.
        </p>
      ) : (
        <div className="space-y-3.5">
          {topics.map((topic, idx) => {
            const name = topic.name.trim() || `Untitled Topic #${idx + 1}`;
            const masteryPct = Math.min(100, Math.max(0, Number(topic.masteryPercent) || 0));
            const weightVal = Math.max(0, Number(topic.weight) || 0);
            const weightShare = totalWeight > 0 ? Math.round((weightVal / totalWeight) * 100) : 0;
            const targetMinutes = roundUpToBlock(Math.max(15, Number(topic.minutes) || 60));
            const scheduled = scheduledMap.get(name) ?? 0;
            const clearedByMastery = masteryPct >= MASTERY_THRESHOLD_PERCENT;
            const palette = getTopicColor(idx);
            const isSelected = selectedTopic === name;

            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => onSelectTopic(isSelected ? null : name)}
                className={`block w-full rounded-xl border p-3 text-left transition-all ${
                  isSelected
                    ? 'border-teal bg-teal-soft/40 shadow-xs'
                    : 'border-border-subtle bg-canvas/60 hover:border-border-strong hover:bg-canvas'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: palette.bg }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-navy truncate">{name}</span>
                    {clearedByMastery && (
                      <span className="shrink-0 rounded-full bg-emerald-soft border border-emerald-border px-1.5 py-0.5 text-[10px] font-semibold text-emerald-text">
                        Cleared ≥80%
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px] tabular-nums text-navy-muted">
                    <span>w:{weightVal} ({weightShare}%)</span>
                    <span className="font-semibold text-navy">{masteryPct}%</span>
                  </div>
                </div>

                {/* Progress bar with 80% threshold marker */}
                <div className="relative h-2.5 w-full rounded-full bg-border-subtle/80 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${masteryPct}%`,
                      backgroundColor: clearedByMastery ? '#047857' : palette.bg,
                    }}
                  />
                  {/* 80% threshold tick */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-navy/80"
                    style={{ left: `${MASTERY_THRESHOLD_PERCENT}%` }}
                    title="80% input mastery threshold clears this topic as a prerequisite"
                  />
                </div>

                {/* Scheduled time caption */}
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-meta font-mono tabular-nums">
                  <span>Gap: {(1 - masteryPct / 100).toFixed(2)}</span>
                  <span>
                    {plan
                      ? clearedByMastery
                        ? 'Skipped (mastery ≥ 80%)'
                        : `${scheduled}m / ${targetMinutes}m block-rounded`
                      : `Target: ${targetMinutes}m block-rounded`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
