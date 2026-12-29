import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  Play,
  RefreshCw,
  TimerOff,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ApiError,
  fetchPlanRevisions,
  optimizeCoursePlan,
  recoverPlanSession,
} from '../lib/api';
import { formatDuration, formatMinuteWindow, getTopicColor } from '../lib/format';
import {
  ALGORITHM_META,
  buildOptimizePayload,
  OptimizerValidationErrors,
  syncOptimizerTopics,
} from '../lib/optimizer';
import {
  CourseView,
  EditableOptimizerTopic,
  GraphResponse,
  MasteryProfile,
  OptimizerAlgorithm,
  PlanChangeResponse,
} from '../types/api';
import { ErrorAlert } from './ErrorAlert';
import { StudyCalendarPanel } from './StudyCalendarPanel';

interface CoursePlannerViewProps {
  course: CourseView | null;
  studentId: string;
  graph: GraphResponse | null;
  mastery: MasteryProfile | null;
  availableMinutesRaw: string;
  onAvailableMinutesChange: (value: string) => void;
  activePlan: PlanChangeResponse | null;
  revisions: PlanChangeResponse[];
  onPlanStateChange: (plan: PlanChangeResponse, revisions: PlanChangeResponse[]) => void;
  optimizerTopics: EditableOptimizerTopic[];
  onOptimizerTopicsChange: (topics: EditableOptimizerTopic[]) => void;
  onOpenBaseline: () => void;
}

export function CoursePlannerView({
  course,
  studentId,
  graph,
  mastery,
  availableMinutesRaw,
  onAvailableMinutesChange,
  activePlan,
  revisions,
  onPlanStateChange,
  optimizerTopics,
  onOptimizerTopicsChange,
  onOpenBaseline,
}: CoursePlannerViewProps) {
  const [algorithm, setAlgorithm] = useState<OptimizerAlgorithm>('dp');
  const [breakRaw, setBreakRaw] = useState('0');
  const [revisionRaw, setRevisionRaw] = useState('0');
  const [penaltyRaw, setPenaltyRaw] = useState('1');
  const [elapsedInput, setElapsedInput] = useState('');

  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isRecovering, setIsRecovering] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);
  const [validationErrors, setValidationErrors] = useState<OptimizerValidationErrors>({
    topics: {},
  });

  // Keep topic rows aligned with saved graph nodes and prerequisites
  useEffect(() => {
    if (!graph) return;
    const synced = syncOptimizerTopics(
      graph.nodes,
      optimizerTopics,
      mastery,
      Number(availableMinutesRaw) || 180,
    );
    const sameShape =
      synced.length === optimizerTopics.length &&
      synced.every(
        (t, i) =>
          t.name === optimizerTopics[i].name &&
          t.requires.join('|') === optimizerTopics[i].requires.join('|'),
      );
    if (!sameShape) {
      onOptimizerTopicsChange(synced);
    }
  }, [graph, mastery, availableMinutesRaw, onOptimizerTopicsChange, optimizerTopics]);

  const updateRow = (id: string, patch: Partial<EditableOptimizerTopic>) => {
    onOptimizerTopicsChange(
      optimizerTopics.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  };

  const handleOptimize = async () => {
    if (!course) return;
    setError(null);
    const { payload, errors } = buildOptimizePayload({
      student: studentId,
      algorithm,
      availableMinutesRaw,
      breakMinutesRaw: breakRaw,
      revisionMinutesRaw: revisionRaw,
      penaltyRaw,
      topics: optimizerTopics,
    });
    setValidationErrors(errors);
    if (!payload) return;

    setIsOptimizing(true);
    try {
      const change = await optimizeCoursePlan(course.id, payload);
      const history = await fetchPlanRevisions(change.plan_id);
      onPlanStateChange(change, history);
      setElapsedInput('');
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Optimization failed.');
    } finally {
      setIsOptimizing(false);
    }
  };

  const refreshRevisions = async (planId: number) => {
    setIsRefreshing(true);
    try {
      const history = await fetchPlanRevisions(planId);
      if (history.length > 0) {
        onPlanStateChange(history[history.length - 1], history);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Could not refresh plan revisions.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleRecover = async (status: 'completed' | 'missed') => {
    if (!activePlan) return;
    const firstPending = activePlan.after.find((e) => e.status === 'pending');
    if (!firstPending) return;

    const trimmedElapsed = elapsedInput.trim();
    let elapsedValue: number | null = null;
    if (trimmedElapsed !== '') {
      const parsed = Number(trimmedElapsed);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1440) {
        setError('Elapsed minutes must be a whole number from 0 to 1440 or left blank.');
        return;
      }
      elapsedValue = parsed;
    }

    setIsRecovering(true);
    setError(null);
    try {
      await recoverPlanSession(activePlan.plan_id, {
        session_id: firstPending.id,
        status,
        elapsed: elapsedValue,
      });
      const history = await fetchPlanRevisions(activePlan.plan_id);
      if (history.length > 0) {
        onPlanStateChange(history[history.length - 1], history);
      }
      setElapsedInput('');
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new Error('Recovery failed.');
      setError(apiErr instanceof ApiError ? apiErr : 'Recovery failed.');
      if (apiErr instanceof ApiError && apiErr.kind === 'conflict') {
        await refreshRevisions(activePlan.plan_id);
      }
    } finally {
      setIsRecovering(false);
    }
  };

  const firstPending = activePlan?.after.find((e) => e.status === 'pending') ?? null;
  const deferredEntries = activePlan ? Object.entries(activePlan.allocation.deferred) : [];
  const totalBudgetDisplay = activePlan
    ? Math.max(activePlan.elapsed + activePlan.remaining, 1)
    : Math.max(Number(availableMinutesRaw) || 0, 1);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-editorial text-2xl font-semibold text-navy">
            Intelligent Study Planner &amp; Adaptive Recovery
          </h1>
          <p className="text-xs text-slate-meta">
            Schedules contiguous prerequisite-aware sessions via{' '}
            <span className="font-mono">/api/courses/&#123;c&#125;/optimize</span>. Stored BKT
            mastery overrides supplied values by topic name.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenBaseline}
          className="rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-navy-muted hover:bg-subtle hover:text-navy"
        >
          Open Baseline /api/plan Demo
        </button>
      </div>

      {error && (
        <ErrorAlert
          error={error}
          onRetry={
            activePlan && error instanceof ApiError && error.kind === 'conflict'
              ? () => void refreshRevisions(activePlan.plan_id)
              : undefined
          }
          onDismiss={() => setError(null)}
        />
      )}

      {!course ? (
        <div className="rounded-2xl border border-dashed border-border-strong bg-surface p-10 text-center text-sm text-navy-muted">
          Create or select a course to run persistent optimization and adaptive recovery.
        </div>
      ) : (
        <>
          {/* Configuration panel */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-5 space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-teal-dark">
                  Scheduling Algorithm
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(['equal', 'priority', 'marginal', 'dp'] as OptimizerAlgorithm[]).map((alg) => (
                    <button
                      key={alg}
                      type="button"
                      onClick={() => setAlgorithm(alg)}
                      className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                        algorithm === alg
                          ? 'border-navy bg-navy text-canvas'
                          : 'border-border-subtle bg-canvas text-navy hover:bg-subtle'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{ALGORITHM_META[alg].short}</span>
                      <span
                        className={`block text-[10px] leading-tight mt-0.5 ${
                          algorithm === alg ? 'text-canvas/75' : 'text-slate-meta'
                        }`}
                      >
                        {alg === 'dp'
                          ? 'Beam DP (512)'
                          : alg === 'marginal'
                            ? 'Added utility'
                            : alg === 'priority'
                              ? 'Weight × gap'
                              : 'Least filled'}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-meta">{ALGORITHM_META[algorithm].summary}</p>
              </div>

              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 content-start">
                <div>
                  <label htmlFor="opt-avail" className="block text-[11px] font-semibold text-navy-muted mb-1">
                    Available min
                  </label>
                  <input
                    id="opt-avail"
                    type="number"
                    min={0}
                    max={1440}
                    value={availableMinutesRaw}
                    onChange={(e) => onAvailableMinutesChange(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-sm text-navy tabular-nums"
                  />
                  <span className="text-[10px] text-slate-meta">
                    {formatDuration(Number(availableMinutesRaw) || 0)}
                  </span>
                </div>

                <div>
                  <label htmlFor="opt-break" className="block text-[11px] font-semibold text-navy-muted mb-1">
                    Break min
                  </label>
                  <input
                    id="opt-break"
                    type="number"
                    min={0}
                    max={120}
                    value={breakRaw}
                    onChange={(e) => setBreakRaw(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-sm text-navy tabular-nums"
                  />
                  <span className="text-[10px] text-slate-meta">Between sessions</span>
                </div>

                <div>
                  <label htmlFor="opt-rev" className="block text-[11px] font-semibold text-navy-muted mb-1">
                    Revision min
                  </label>
                  <input
                    id="opt-rev"
                    type="number"
                    min={0}
                    max={1440}
                    value={revisionRaw}
                    onChange={(e) => setRevisionRaw(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-sm text-navy tabular-nums"
                  />
                  <span className="text-[10px] text-slate-meta">End reserve</span>
                </div>

                <div>
                  <label htmlFor="opt-penalty" className="block text-[11px] font-semibold text-navy-muted mb-1">
                    Disruption pen.
                  </label>
                  <input
                    id="opt-penalty"
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={penaltyRaw}
                    onChange={(e) => setPenaltyRaw(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-sm text-navy tabular-nums"
                  />
                  <span className="text-[10px] text-slate-meta">Per block diff</span>
                </div>

                <div className="col-span-2 sm:col-span-4 pt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isOptimizing}
                    onClick={() => void handleOptimize()}
                    className="inline-flex items-center gap-2 rounded-xl bg-teal px-5 py-2 text-sm font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
                  >
                    {isOptimizing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    {isOptimizing ? 'Optimizing…' : `Run ${ALGORITHM_META[algorithm].short} Optimizer`}
                  </button>
                  {validationErrors.form && (
                    <span className="text-xs font-medium text-crimson-text">
                      {validationErrors.form}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Per-topic optimizer inputs */}
            <div className="border-t border-border-subtle pt-4 space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-meta">
                Course Topics ({optimizerTopics.length}) — durations must be multiples of 15 min
              </h2>

              {optimizerTopics.length === 0 ? (
                <p className="text-xs text-slate-meta py-3">
                  No topics in this course graph yet. Add topics in the Knowledge Graph tab first.
                </p>
              ) : (
                <div className="overflow-x-auto thin-scroll">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-slate-meta">
                        <th className="py-2 pr-2">Topic</th>
                        <th className="py-2 px-2">Weight</th>
                        <th className="py-2 px-2">Mastery %</th>
                        <th className="py-2 px-2">Minutes</th>
                        <th className="py-2 px-2">Rate</th>
                        <th className="py-2 px-2">Deadline</th>
                        <th className="py-2 pl-2">Available</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle/70">
                      {optimizerTopics.map((row) => {
                        const bkt = mastery?.topics[row.name]?.bkt;
                        const rowErr = validationErrors.topics[row.id];
                        return (
                          <tr key={row.id} className={rowErr ? 'bg-crimson-soft/30' : ''}>
                            <td className="py-2 pr-2 min-w-[160px]">
                              <span className="font-semibold text-navy block">{row.name}</span>
                              <span className="text-[10px] text-slate-meta">
                                {row.requires.length > 0 ? `Req: ${row.requires.join(', ')}` : 'No prereqs'}
                                {bkt !== undefined ? ` · BKT ${(bkt * 100).toFixed(0)}% overrides` : ''}
                              </span>
                              {rowErr && (
                                <span className="block text-[10px] font-medium text-crimson-text">
                                  {rowErr.join(' ')}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="any"
                                value={row.weight}
                                onChange={(e) => updateRow(row.id, { weight: e.target.value })}
                                className="w-16 rounded border border-border-subtle bg-canvas px-1.5 py-1 font-mono text-xs text-navy"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="any"
                                min={0}
                                max={100}
                                value={row.masteryPercent}
                                onChange={(e) => updateRow(row.id, { masteryPercent: e.target.value })}
                                className="w-16 rounded border border-border-subtle bg-canvas px-1.5 py-1 font-mono text-xs text-navy"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step={15}
                                min={15}
                                max={1440}
                                value={row.minutes}
                                onChange={(e) => updateRow(row.id, { minutes: e.target.value })}
                                className="w-16 rounded border border-border-subtle bg-canvas px-1.5 py-1 font-mono text-xs text-navy"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="0.005"
                                min={0.001}
                                max={1}
                                value={row.rate}
                                onChange={(e) => updateRow(row.id, { rate: e.target.value })}
                                className="w-16 rounded border border-border-subtle bg-canvas px-1.5 py-1 font-mono text-xs text-navy"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min={0}
                                max={1440}
                                value={row.deadline}
                                onChange={(e) => updateRow(row.id, { deadline: e.target.value })}
                                className="w-16 rounded border border-border-subtle bg-canvas px-1.5 py-1 font-mono text-xs text-navy"
                              />
                            </td>
                            <td className="py-2 pl-2 text-center">
                              <input
                                type="checkbox"
                                checked={row.available}
                                aria-label={`Available: ${row.name}`}
                                onChange={(e) => updateRow(row.id, { available: e.target.checked })}
                                className="accent-teal"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {/* Active plan timetable + adaptive recovery */}
          {activePlan && (
            <div className="space-y-5">
              {/* Summary metrics */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-xl border border-border-subtle bg-surface p-3.5">
                  <span className="text-[10px] font-semibold uppercase text-slate-meta">Plan ID</span>
                  <p className="font-mono text-lg font-semibold text-navy">#{activePlan.plan_id}</p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-surface p-3.5">
                  <span className="text-[10px] font-semibold uppercase text-slate-meta">Est. Utility</span>
                  <p className="font-mono text-lg font-semibold text-teal-dark tabular-nums">
                    {activePlan.allocation.utility.toFixed(3)}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-surface p-3.5">
                  <span className="text-[10px] font-semibold uppercase text-slate-meta">Remaining</span>
                  <p className="font-mono text-lg font-semibold text-navy tabular-nums">
                    {activePlan.remaining}m
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-surface p-3.5">
                  <span className="text-[10px] font-semibold uppercase text-slate-meta">Unused</span>
                  <p className="font-mono text-lg font-semibold text-navy tabular-nums">
                    {activePlan.allocation.unused}m
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-surface p-3.5">
                  <span className="text-[10px] font-semibold uppercase text-slate-meta">Disruption</span>
                  <p className="font-mono text-lg font-semibold text-navy tabular-nums">
                    {activePlan.allocation.disruption.toFixed(2)}
                  </p>
                </div>
              </div>

              {/* Adaptive Recovery Action Card */}
              <section className="rounded-2xl border border-teal-border bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-teal" />
                    <h2 className="font-editorial text-lg font-semibold text-navy">
                      Adaptive Recovery Control
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={isRefreshing}
                    onClick={() => void refreshRevisions(activePlan.plan_id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-medium text-navy-muted hover:text-navy"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    Refresh History
                  </button>
                </div>

                {firstPending ? (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-navy p-4 text-canvas">
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9BF0EA]">
                        First Pending Session (#{firstPending.id})
                      </span>
                      <p className="font-editorial text-xl font-semibold">{firstPending.topic}</p>
                      <p className="font-mono text-xs text-canvas/80 tabular-nums">
                        {formatMinuteWindow(firstPending.start, firstPending.minutes)} ·{' '}
                        {firstPending.minutes} min
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={1440}
                        placeholder="Elapsed (min)"
                        value={elapsedInput}
                        onChange={(e) => setElapsedInput(e.target.value)}
                        aria-label="Optional elapsed minutes since window start"
                        className="w-36 rounded-lg border border-canvas/20 bg-canvas/10 px-2.5 py-1.5 font-mono text-xs text-canvas placeholder:text-canvas/50"
                      />
                      <button
                        type="button"
                        disabled={isRecovering}
                        onClick={() => void handleRecover('completed')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-3.5 py-2 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Completed
                      </button>
                      <button
                        type="button"
                        disabled={isRecovering}
                        onClick={() => void handleRecover('missed')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-border bg-amber-soft px-3.5 py-2 text-xs font-semibold text-amber-text hover:opacity-90 disabled:opacity-60"
                      >
                        <TimerOff className="h-3.5 w-3.5" />
                        Report Missed
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="rounded-xl border border-emerald-border bg-emerald-soft px-4 py-3 text-xs font-medium text-emerald-text">
                    No pending sessions remain in Plan #{activePlan.plan_id}.
                  </p>
                )}

                {/* Proportional timetable */}
                <div className="space-y-2">
                  <div className="flex h-12 w-full overflow-hidden rounded-xl border border-border-subtle bg-subtle p-1 gap-1">
                    {activePlan.after.map((entry, idx) => {
                      const palette = getTopicColor(idx);
                      return (
                        <div
                          key={entry.id}
                          title={`${entry.topic}: ${formatMinuteWindow(entry.start, entry.minutes)} (${entry.minutes}m)`}
                          style={{
                            width: `${(entry.minutes / totalBudgetDisplay) * 100}%`,
                            backgroundColor: palette.bg,
                          }}
                          className="flex min-w-[16px] items-center justify-center rounded-md px-1 text-[10px] font-medium text-canvas truncate"
                        >
                          {entry.minutes}m
                        </div>
                      );
                    })}
                    {activePlan.allocation.unused > 0 && (
                      <div
                        title={`Unused: ${activePlan.allocation.unused}m`}
                        style={{
                          width: `${(activePlan.allocation.unused / totalBudgetDisplay) * 100}%`,
                        }}
                        className="hatch-spare min-w-[12px] rounded-md border border-dashed border-border-strong"
                      />
                    )}
                  </div>
                </div>

                {/* Deferred reasons */}
                {deferredEntries.length > 0 && (
                  <div className="rounded-xl border border-amber-border/80 bg-amber-soft/45 p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-text">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Deferred Topics ({deferredEntries.length})
                    </div>
                    <ul className="space-y-1 text-navy-muted">
                      {deferredEntries.map(([topicName, reason]) => (
                        <li key={topicName}>
                          <strong className="text-navy">{topicName}:</strong> {reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              {/* Study Calendar & ICS Export */}
              <StudyCalendarPanel
                planId={activePlan.plan_id}
                course={course}
                revisionCount={revisions.length}
              />

              {/* Revision History Comparison */}
              <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-teal" />
                  <h2 className="font-editorial text-lg font-semibold text-navy">
                    Revision History ({revisions.length})
                  </h2>
                </div>

                <div className="space-y-3">
                  {revisions.map((rev, idx) => (
                    <div
                      key={`${rev.plan_id}-${idx}`}
                      className="rounded-xl border border-border-subtle bg-canvas/60 p-4 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-navy">
                          {idx === 0
                            ? 'Initial Plan'
                            : `Revision ${idx}: ${rev.event?.status === 'completed' ? 'Completed' : 'Missed'} session #${rev.event?.session_id}`}
                        </span>
                        <span className="font-mono text-[11px] text-slate-meta tabular-nums">
                          elapsed {rev.elapsed}m · remaining {rev.remaining}m · utility{' '}
                          {rev.allocation.utility.toFixed(3)} · disruption{' '}
                          {rev.allocation.disruption.toFixed(2)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {rev.before.length > 0 && (
                          <div>
                            <span className="block text-[10px] font-semibold uppercase text-slate-meta mb-1">
                              Before
                            </span>
                            <ul className="space-y-0.5 font-mono text-[11px] text-navy-muted">
                              {rev.before.map((b) => (
                                <li key={b.id}>
                                  {b.topic}: {formatMinuteWindow(b.start, b.minutes)} ({b.minutes}m)
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-teal-dark mb-1">
                            After ({rev.after.length} pending)
                          </span>
                          {rev.after.length === 0 ? (
                            <span className="text-slate-meta">No pending sessions left.</span>
                          ) : (
                            <ul className="space-y-0.5 font-mono text-[11px] text-navy">
                              {rev.after.map((a) => (
                                <li key={a.id}>
                                  #{a.id} {a.topic}: {formatMinuteWindow(a.start, a.minutes)} (
                                  {a.minutes}m)
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
