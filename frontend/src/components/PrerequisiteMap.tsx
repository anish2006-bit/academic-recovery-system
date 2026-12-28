import { AlertTriangle, CheckCircle2, GitBranch, Lock, ArrowRight } from 'lucide-react';
import { analyzePrerequisiteGraph } from '../lib/graph';
import { MASTERY_THRESHOLD_PERCENT, roundUpToBlock } from '../lib/format';
import { EditableTopic, PlanResponse } from '../types/api';

interface PrerequisiteMapProps {
  topics: EditableTopic[];
  plan: PlanResponse | null;
  selectedTopic: string | null;
  onSelectTopic: (name: string | null) => void;
}

export function PrerequisiteMap({
  topics,
  plan,
  selectedTopic,
  onSelectTopic,
}: PrerequisiteMapProps) {
  const analysis = analyzePrerequisiteGraph(topics);
  const topicByName = new Map<string, EditableTopic>();
  for (const t of topics) {
    if (t.name.trim()) topicByName.set(t.name.trim(), t);
  }

  const scheduledMinutesByTopic = new Map<string, number>();
  if (plan) {
    for (const s of plan.sessions) {
      scheduledMinutesByTopic.set(s.topic, (scheduledMinutesByTopic.get(s.topic) ?? 0) + s.minutes);
    }
  }

  const deferredSet = new Set(plan?.deferred ?? []);
  const cycleSet = new Set(analysis.cycleTopics);

  const getNodeStatus = (name: string) => {
    if (cycleSet.has(name)) return 'cycle';
    const topic = topicByName.get(name);
    if (!topic) return 'unknown';
    const mastery = Number(topic.masteryPercent) || 0;
    if (mastery >= MASTERY_THRESHOLD_PERCENT) return 'mastered';
    const planned = roundUpToBlock(Number(topic.minutes) || 60);
    const scheduled = scheduledMinutesByTopic.get(name) ?? 0;
    if (plan && scheduled >= planned) return 'completed';
    if (plan && !deferredSet.has(name)) return 'completed';
    if (plan && scheduled > 0) return 'partial';
    return 'pending';
  };

  return (
    <section
      aria-label="Prerequisite dependency map"
      className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-teal" aria-hidden="true" />
          <h2 className="font-editorial text-lg font-semibold text-navy">
            Prerequisite Dependency Layers
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-meta">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-text" />
            Cleared
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-teal" />
            Scheduled
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-text" />
            Cycle / Issue
          </span>
        </div>
      </div>

      {/* Warning banners for cycles or unknown prerequisites */}
      {analysis.hasCycle && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-crimson-border bg-crimson-soft/75 px-3.5 py-2.5 text-xs text-crimson-text">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Cyclic prerequisite detected</p>
            <p className="mt-0.5">
              Involved topics: <span className="font-mono">{analysis.cycleTopics.join(', ')}</span>.
              The backend API will reject this graph with HTTP 422 until the cycle is broken.
            </p>
          </div>
        </div>
      )}

      {analysis.unknownRefs.length > 0 && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-border bg-amber-soft/75 px-3.5 py-2.5 text-xs text-amber-text">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Unknown prerequisite reference</p>
            <p className="mt-0.5">
              {analysis.unknownRefs.map((ref) => `${ref.topic} → "${ref.missing}"`).join('; ')}
            </p>
          </div>
        </div>
      )}

      {analysis.layers.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-meta">
          No topics configured yet. Add topics to inspect dependency order.
        </p>
      ) : (
        <div className="overflow-x-auto pb-2 thin-scroll">
          <div className="flex flex-col gap-3 md:flex-row md:items-stretch md:gap-4 min-w-0">
            {analysis.layers.map((layer, layerIdx) => {
              const isCycleLayer = analysis.hasCycle && layerIdx === analysis.layers.length - 1;
              return (
                <div key={layerIdx} className="flex items-stretch gap-3 flex-1 min-w-[165px]">
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-meta px-1">
                      <span>{isCycleLayer ? 'Cycle Conflict' : `Layer ${layerIdx + 1}`}</span>
                      <span className="font-mono">{layer.length}</span>
                    </div>

                    <div className="space-y-2">
                      {layer.map((name) => {
                        const topic = topicByName.get(name);
                        const status = getNodeStatus(name);
                        const isSelected = selectedTopic === name;
                        const scheduled = scheduledMinutesByTopic.get(name) ?? 0;

                        const styleClass =
                          status === 'cycle'
                            ? 'border-crimson-border bg-crimson-soft/60 text-crimson-text'
                            : status === 'mastered' || status === 'completed'
                              ? 'border-emerald-border bg-emerald-soft/65 text-emerald-text'
                              : status === 'partial'
                                ? 'border-teal-border bg-teal-soft/65 text-navy'
                                : 'border-border-subtle bg-canvas text-navy';

                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => onSelectTopic(isSelected ? null : name)}
                            className={`w-full rounded-xl border p-2.5 text-left transition-all ${styleClass} ${
                              isSelected ? 'ring-2 ring-teal shadow-sm' : 'hover:shadow-xs'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-xs font-semibold leading-snug">{name}</span>
                              {status === 'cycle' ? (
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              ) : status === 'mastered' || status === 'completed' ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              ) : (
                                <Lock className="h-3 w-3 shrink-0 opacity-50" aria-hidden="true" />
                              )}
                            </div>

                            {topic && (
                              <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] tabular-nums opacity-80">
                                <span>{topic.masteryPercent}%</span>
                                <span>{plan ? `${scheduled}m planned` : `${topic.minutes}m req`}</span>
                              </div>
                            )}

                            {topic && topic.requires.length > 0 && (
                              <p className="mt-1 text-[10px] opacity-75 leading-tight truncate">
                                Needs: {topic.requires.join(', ')}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {layerIdx < analysis.layers.length - 1 && (
                    <div className="hidden md:flex items-center justify-center text-border-strong">
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
