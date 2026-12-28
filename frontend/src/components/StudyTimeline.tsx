import { Clock } from 'lucide-react';
import { formatMinuteWindow, getTopicColor } from '../lib/format';
import { PlanResponse, PlanSession } from '../types/api';

interface StudyTimelineProps {
  plan: PlanResponse;
  availableMinutes: number;
  topicOrder: string[];
  selectedTopic: string | null;
  onSelectTopic: (topicName: string | null) => void;
}

export function StudyTimeline({
  plan,
  availableMinutes,
  topicOrder,
  selectedTopic,
  onSelectTopic,
}: StudyTimelineProps) {
  const totalBudget = Math.max(
    availableMinutes,
    plan.sessions.reduce((sum, s) => sum + s.minutes, 0) + plan.unused_minutes,
    1,
  );

  const colorIndexByTopic = new Map<string, number>();
  topicOrder.forEach((name, idx) => colorIndexByTopic.set(name, idx));
  let fallbackIndex = topicOrder.length;
  for (const s of plan.sessions) {
    if (!colorIndexByTopic.has(s.topic)) {
      colorIndexByTopic.set(s.topic, fallbackIndex++);
    }
  }

  // Group contiguous sessions or render each 15-min block individually for clarity
  const minutesByTopic = new Map<string, { minutes: number; blocks: number }>();
  for (const s of plan.sessions) {
    const prev = minutesByTopic.get(s.topic) ?? { minutes: 0, blocks: 0 };
    minutesByTopic.set(s.topic, {
      minutes: prev.minutes + s.minutes,
      blocks: prev.blocks + 1,
    });
  }

  const tickCount = Math.min(6, Math.max(2, Math.floor(totalBudget / 30) + 1));
  const ticks = Array.from({ length: tickCount }, (_, i) =>
    Math.round((totalBudget * i) / (tickCount - 1)),
  );

  const renderBlockTooltip = (session: PlanSession, index: number) =>
    `Block ${index + 1}: ${session.topic} (${formatMinuteWindow(session.start_minute, session.minutes)}) — ${session.reason}`;

  return (
    <section
      aria-label="Study block timeline"
      className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-teal" aria-hidden="true" />
          <h2 className="font-editorial text-lg font-semibold text-navy">
            Study Window Timeline
          </h2>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-subtle px-2.5 py-0.5 font-mono text-[11px] font-medium text-navy-muted tabular-nums">
            15-min blocks
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-meta">
          {selectedTopic && (
            <button
              type="button"
              onClick={() => onSelectTopic(null)}
              className="rounded-md bg-teal-soft px-2 py-0.5 font-medium text-teal-dark hover:bg-teal-border/60"
            >
              Clear filter: {selectedTopic}
            </button>
          )}
          <span className="font-mono tabular-nums">
            {plan.sessions.length} blocks · {plan.unused_minutes}m spare
          </span>
        </div>
      </div>

      {/* Ribbon */}
      {plan.sessions.length === 0 && plan.unused_minutes === 0 ? (
        <div className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-6 text-center text-sm text-slate-meta">
          Zero minutes available in this study window.
        </div>
      ) : (
        <div className="space-y-2">
          <div
            className="flex h-14 w-full overflow-hidden rounded-xl border border-border-subtle bg-subtle p-1 gap-0.5"
            role="list"
            aria-label="Proportional 15-minute study blocks"
          >
            {plan.sessions.map((session, idx) => {
              const colorIdx = colorIndexByTopic.get(session.topic) ?? 0;
              const palette = getTopicColor(colorIdx);
              const widthPct = (session.minutes / totalBudget) * 100;
              const isSelected = selectedTopic === session.topic;
              const isDimmed = selectedTopic !== null && !isSelected;

              return (
                <button
                  key={`${session.topic}-${session.start_minute}-${idx}`}
                  type="button"
                  role="listitem"
                  onClick={() => onSelectTopic(isSelected ? null : session.topic)}
                  title={renderBlockTooltip(session, idx)}
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: palette.bg,
                  }}
                  className={`group relative flex h-full min-w-[10px] items-center justify-center rounded-md text-canvas transition-all focus-visible:z-10 ${
                    isSelected
                      ? 'ring-2 ring-navy ring-offset-1 scale-[1.02] z-10'
                      : isDimmed
                        ? 'opacity-30 hover:opacity-75'
                        : 'hover:brightness-110'
                  }`}
                >
                  {widthPct >= 6.5 && (
                    <span className="hidden sm:inline truncate px-0.5 font-mono text-[10px] font-medium tabular-nums">
                      {idx + 1}
                    </span>
                  )}
                </button>
              );
            })}

            {plan.unused_minutes > 0 && (
              <div
                role="listitem"
                title={`Spare unused time: ${plan.unused_minutes} min (smaller than a 15-minute block or no eligible topics)`}
                style={{ width: `${(plan.unused_minutes / totalBudget) * 100}%` }}
                className="hatch-spare flex h-full min-w-[12px] items-center justify-center rounded-md border border-dashed border-border-strong px-1"
              >
                {(plan.unused_minutes / totalBudget) * 100 >= 8 && (
                  <span className="truncate font-mono text-[10px] font-medium text-navy-muted tabular-nums">
                    +{plan.unused_minutes}m
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Axis ticks */}
          <div className="flex justify-between font-mono text-[11px] text-slate-meta tabular-nums px-0.5">
            {ticks.map((tick, i) => (
              <span key={i}>{tick}m</span>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Topic Legend */}
      <div className="mt-4 flex flex-wrap gap-2">
        {Array.from(minutesByTopic.entries()).map(([topicName, stat]) => {
          const palette = getTopicColor(colorIndexByTopic.get(topicName) ?? 0);
          const isSelected = selectedTopic === topicName;
          return (
            <button
              key={topicName}
              type="button"
              onClick={() => onSelectTopic(isSelected ? null : topicName)}
              style={{
                borderColor: isSelected ? palette.bg : palette.border,
                backgroundColor: isSelected ? palette.soft : undefined,
              }}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs transition-all ${
                isSelected ? 'font-semibold text-navy shadow-xs' : 'bg-canvas text-navy-muted hover:bg-subtle'
              }`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: palette.bg }}
                aria-hidden="true"
              />
              <span className="max-w-[165px] truncate">{topicName}</span>
              <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-slate-meta tabular-nums">
                {stat.minutes}m ({stat.blocks}×15)
              </span>
            </button>
          );
        })}

        {plan.unused_minutes > 0 && (
          <div className="inline-flex items-center gap-2 rounded-full border border-dashed border-border-strong bg-subtle/60 px-3 py-1 text-xs text-navy-muted">
            <span className="h-2.5 w-2.5 rounded-full border border-border-strong hatch-spare" aria-hidden="true" />
            <span>Spare time</span>
            <span className="font-mono text-[11px] tabular-nums">{plan.unused_minutes}m</span>
          </div>
        )}
      </div>
    </section>
  );
}
