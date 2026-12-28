import { AlertTriangle, CheckCircle2, Clock, Info, ListOrdered, Layers } from 'lucide-react';
import { useState } from 'react';
import {
  formatMinuteWindow,
  getTopicColor,
  MASTERY_THRESHOLD_FRACTION,
  roundUpToBlock,
} from '../lib/format';
import { PlanResponse, TopicRequest } from '../types/api';

interface PlanSessionsProps {
  plan: PlanResponse;
  requestTopics: TopicRequest[];
  selectedTopic: string | null;
  onSelectTopic: (name: string | null) => void;
}

export function PlanSessions({
  plan,
  requestTopics,
  selectedTopic,
  onSelectTopic,
}: PlanSessionsProps) {
  const [viewMode, setViewMode] = useState<'ordered' | 'grouped'>('ordered');

  const colorIndexByTopic = new Map<string, number>();
  const topicByName = new Map<string, TopicRequest>();
  requestTopics.forEach((t, idx) => {
    colorIndexByTopic.set(t.name, idx);
    topicByName.set(t.name, t);
  });

  const totalsByTopic = new Map<string, { minutes: number; blocks: number; reason: string }>();
  for (const s of plan.sessions) {
    const prev = totalsByTopic.get(s.topic);
    if (prev) {
      prev.minutes += s.minutes;
      prev.blocks += 1;
    } else {
      totalsByTopic.set(s.topic, { minutes: s.minutes, blocks: 1, reason: s.reason });
    }
  }

  const visibleSessions = selectedTopic
    ? plan.sessions.filter((s) => s.topic === selectedTopic)
    : plan.sessions;

  const deferredSet = new Set(plan.deferred);

  return (
    <section
      aria-label="Ordered study sessions and deferred topics"
      className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-navy">
            Ordered Study Schedule
          </h2>
          <p className="text-xs text-slate-meta">
            {plan.sessions.length} block{plan.sessions.length === 1 ? '' : 's'} ·{' '}
            {plan.unused_minutes} spare min · {plan.deferred.length} deferred/partly covered
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-border-subtle bg-canvas p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setViewMode('ordered')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
              viewMode === 'ordered' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
            Ordered Blocks
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grouped')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
              viewMode === 'grouped' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            By Topic
          </button>
        </div>
      </div>

      {/* Sessions view */}
      {plan.sessions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-8 text-center text-sm text-navy-muted">
          No study blocks could be scheduled in this window.
        </div>
      ) : viewMode === 'ordered' ? (
        <div className="max-h-[460px] overflow-y-auto pr-1 space-y-2 thin-scroll">
          {visibleSessions.map((session) => {
            const globalIndex = plan.sessions.indexOf(session);
            const palette = getTopicColor(colorIndexByTopic.get(session.topic) ?? 0);
            const isSelected = selectedTopic === session.topic;

            return (
              <button
                key={`${session.topic}-${session.start_minute}-${globalIndex}`}
                type="button"
                onClick={() => onSelectTopic(isSelected ? null : session.topic)}
                className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                  isSelected
                    ? 'border-teal bg-teal-soft/40 shadow-xs'
                    : 'border-border-subtle bg-canvas/55 hover:border-border-strong hover:bg-canvas'
                }`}
              >
                <div
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-semibold text-canvas tabular-nums"
                  style={{ backgroundColor: palette.bg }}
                >
                  {globalIndex + 1}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-navy">{session.topic}</span>
                    <div className="flex items-center gap-2 shrink-0 font-mono text-xs tabular-nums">
                      <span className="rounded-md bg-subtle px-2 py-0.5 text-navy">
                        {formatMinuteWindow(session.start_minute, session.minutes)}
                      </span>
                      <span className="text-slate-meta">{session.minutes}m</span>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-navy-muted">{session.reason}</p>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {Array.from(totalsByTopic.entries()).map(([topicName, info]) => {
            const palette = getTopicColor(colorIndexByTopic.get(topicName) ?? 0);
            const req = topicByName.get(topicName);
            const needed = req ? roundUpToBlock(req.minutes) : info.minutes;
            const isDeferred = deferredSet.has(topicName);
            const pct = needed > 0 ? Math.min(100, Math.round((info.minutes / needed) * 100)) : 100;

            return (
              <div
                key={topicName}
                className="rounded-xl border border-border-subtle bg-canvas/60 p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: palette.bg }}
                    />
                    <span className="text-sm font-semibold text-navy truncate">{topicName}</span>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isDeferred
                        ? 'bg-amber-soft text-amber-text border border-amber-border'
                        : 'bg-emerald-soft text-emerald-text border border-emerald-border'
                    }`}
                  >
                    {isDeferred ? 'Partly covered' : 'Cleared duration'}
                  </span>
                </div>

                <div className="h-2 w-full rounded-full bg-border-subtle overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${pct}%`, backgroundColor: palette.bg }}
                  />
                </div>

                <div className="flex items-center justify-between font-mono text-[11px] text-slate-meta tabular-nums">
                  <span>{info.blocks}×15 min blocks</span>
                  <span>
                    {info.minutes}m / {needed}m
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Deferred & Spare Summary */}
      <div className="grid grid-cols-1 gap-4 border-t border-border-subtle pt-4 md:grid-cols-2">
        {/* Deferred topics */}
        <div
          className={`rounded-xl border p-4 space-y-2 ${
            plan.deferred.length > 0
              ? 'border-amber-border/80 bg-amber-soft/45'
              : 'border-emerald-border/80 bg-emerald-soft/45'
          }`}
        >
          <div className="flex items-center gap-2">
            {plan.deferred.length > 0 ? (
              <AlertTriangle className="h-4 w-4 text-amber-text shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-text shrink-0" aria-hidden="true" />
            )}
            <h3 className="text-sm font-semibold text-navy">
              Unfinished / Deferred Topics ({plan.deferred.length})
            </h3>
          </div>

          {plan.deferred.length === 0 ? (
            <p className="text-xs text-emerald-text">
              Every topic either started at ≥80% mastery or completed its block-rounded planned duration.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {plan.deferred.map((name) => {
                  const spent = totalsByTopic.get(name)?.minutes ?? 0;
                  const req = topicByName.get(name);
                  const needed = req ? roundUpToBlock(req.minutes) : null;
                  return (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-border bg-surface px-2.5 py-1 text-xs font-medium text-navy"
                    >
                      <span>{name}</span>
                      <span className="font-mono text-[10px] text-amber-text tabular-nums">
                        {spent > 0 ? `${spent}/${needed}m` : '0m'}
                      </span>
                    </span>
                  );
                })}
              </div>
              <p className="text-[11px] text-amber-text leading-relaxed">
                Note: <strong>Deferred includes partly covered topics</strong> whose scheduled time has
                not yet reached their planned duration rounded up to 15 minutes.
              </p>
            </>
          )}
        </div>

        {/* Spare minutes */}
        <div className="rounded-xl border border-border-subtle bg-canvas p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-teal shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-navy">
              Spare Time: <span className="font-mono tabular-nums">{plan.unused_minutes} min</span>
            </h3>
          </div>
          <p className="text-xs text-navy-muted leading-relaxed">
            {plan.unused_minutes === 0
              ? 'Your entire available study window was allocated cleanly in 15-minute blocks.'
              : plan.unused_minutes < 15
                ? `Remaining ${plan.unused_minutes} min is shorter than one 15-minute study block, so it is left spare (useful for quick review or transition).`
                : `Left unscheduled because no remaining unmastered topic is eligible (check if all topics meet ≥${MASTERY_THRESHOLD_FRACTION * 100}% mastery or have unmet prerequisites).`}
          </p>
        </div>
      </div>

      {/* Concise heuristic disclosure */}
      <div className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-subtle/70 px-3.5 py-3 text-xs text-navy-muted">
        <Info className="h-4 w-4 shrink-0 text-teal mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong className="text-navy">Heuristic notice:</strong> This schedule uses a greedy marginal
          exponential-gain heuristic over 15-minute blocks. It can miss valuable prerequisite chains,
          offers <strong>no optimality or exam-performance guarantee</strong>, and{' '}
          <strong>scheduled time is not proof of learning</strong>. Re-submit your updated remaining
          minutes and mastery estimates whenever you replan.
        </p>
      </div>
    </section>
  );
}
