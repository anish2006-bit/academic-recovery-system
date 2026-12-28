import { AlertTriangle, Loader2, Play, Save, Scale, Cpu } from 'lucide-react';
import { useState } from 'react';
import {
  ApiError,
  compareCoursePlans,
  optimizeCoursePlan,
  solveStudyProblem,
} from '../lib/api';
import {
  ALGORITHM_META,
  buildOptimizePayload,
  REPO_SIMULATION_REFERENCE,
} from '../lib/optimizer';
import {
  AiSolveMethod,
  AiSolveResult,
  ComparisonResult,
  CourseView,
  EditableOptimizerTopic,
  OptimizerAlgorithm,
  PlanChangeResponse,
} from '../types/api';
import { ErrorAlert } from './ErrorAlert';

interface AlgorithmCompareViewProps {
  course: CourseView | null;
  studentId: string;
  availableMinutesRaw: string;
  optimizerTopics: EditableOptimizerTopic[];
  onPlanSaved: (change: PlanChangeResponse) => Promise<void>;
}

const ALGORITHMS: OptimizerAlgorithm[] = ['equal', 'priority', 'marginal', 'dp'];

export function AlgorithmCompareView({
  course,
  studentId,
  availableMinutesRaw,
  optimizerTopics,
  onPlanSaved,
}: AlgorithmCompareViewProps) {
  const [lostMinutesRaw, setLostMinutesRaw] = useState('30');
  const [results, setResults] = useState<Record<OptimizerAlgorithm, ComparisonResult> | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [savingAlg, setSavingAlg] = useState<OptimizerAlgorithm | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | string | null>(null);

  // Stateless /api/ai/solve exact / CP-SAT panel
  const [solveMethod, setSolveMethod] = useState<AiSolveMethod>('exact');
  const [continuousRaw, setContinuousRaw] = useState('60');
  const [pauseRaw, setPauseRaw] = useState('5');
  const [revisionRaw, setRevisionRaw] = useState('0');
  const [secondsRaw, setSecondsRaw] = useState('2');
  const [solveResult, setSolveResult] = useState<AiSolveResult | null>(null);
  const [isSolving, setIsSolving] = useState(false);

  const runReadOnlyComparison = async () => {
    if (!course) return;
    setError(null);
    setSavedMessage(null);
    const { payload, errors } = buildOptimizePayload({
      student: studentId,
      algorithm: 'dp',
      availableMinutesRaw,
      breakMinutesRaw: '0',
      revisionMinutesRaw: '0',
      penaltyRaw: '0',
      topics: optimizerTopics,
    });
    if (!payload) {
      setError(errors.form || 'Fix topic validation errors in Study Planner first.');
      return;
    }

    const { algorithm: _omit, ...bodyWithoutAlgorithm } = payload;
    void _omit;

    const lostTrimmed = lostMinutesRaw.trim();
    const lostMinutes = lostTrimmed === '' ? null : Number(lostTrimmed);
    if (lostMinutes !== null && (!Number.isInteger(lostMinutes) || lostMinutes < 0)) {
      setError('Lost minutes must be a non-negative integer or blank.');
      return;
    }

    setIsRunning(true);
    try {
      const response = await compareCoursePlans(course.id, bodyWithoutAlgorithm, lostMinutes);
      setResults(response);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Comparison request failed.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleSaveAlgorithm = async (alg: OptimizerAlgorithm) => {
    if (!course) return;
    const { payload, errors } = buildOptimizePayload({
      student: studentId,
      algorithm: alg,
      availableMinutesRaw,
      breakMinutesRaw: '0',
      revisionMinutesRaw: '0',
      penaltyRaw: '0',
      topics: optimizerTopics,
    });
    if (!payload) {
      setError(errors.form || 'Fix topic validation errors in Study Planner first.');
      return;
    }
    setSavingAlg(alg);
    setError(null);
    setSavedMessage(null);
    try {
      const change = await optimizeCoursePlan(course.id, payload);
      await onPlanSaved(change);
      setSavedMessage(`Saved ${ALGORITHM_META[alg].label} as Plan #${change.plan_id}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Could not save plan.');
    } finally {
      setSavingAlg(null);
    }
  };

  const handleRunSolver = async () => {
    setError(null);
    setSolveResult(null);
    const { payload, errors } = buildOptimizePayload({
      student: studentId || 'student-1',
      algorithm: 'marginal',
      availableMinutesRaw,
      breakMinutesRaw: '0',
      revisionMinutesRaw: '0',
      penaltyRaw: '0',
      topics: optimizerTopics,
    });
    if (!payload) {
      setError(errors.form || 'Fix topic validation errors in Study Planner first.');
      return;
    }
    setIsSolving(true);
    try {
      const result = await solveStudyProblem({
        available_minutes: payload.available_minutes,
        topics: payload.topics,
        method: solveMethod,
        continuous: Number(continuousRaw) || 60,
        pause: Number(pauseRaw) || 5,
        revision: Number(revisionRaw) || 0,
        seconds: Number(secondsRaw) || 2,
      });
      setSolveResult(result);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Solver request failed.');
    } finally {
      setIsSolving(false);
    }
  };

  const maxUtility = results
    ? Math.max(0.001, ...ALGORITHMS.map((a) => results[a]?.allocation.utility ?? 0))
    : 1;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl font-semibold text-navy">
          Algorithm Comparison &amp; Exact Solver
        </h1>
        <p className="text-xs text-slate-meta">
          Read-only backend comparison (<span className="font-mono">POST /compare</span>) without
          writing plan rows, plus the stateless exact / CP-SAT solver (<span className="font-mono">POST /api/ai/solve</span>).
        </p>
      </div>

      {error && <ErrorAlert error={error} onDismiss={() => setError(null)} />}

      {/* Read-only 4-algorithm comparison */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-teal" />
              <h2 className="font-editorial text-lg font-semibold text-navy">
                Read-Only Course Comparison
              </h2>
            </div>
            <p className="text-xs text-slate-meta max-w-2xl">
              Evaluates <span className="font-mono">equal</span>, <span className="font-mono">priority</span>,{' '}
              <span className="font-mono">marginal</span>, and <span className="font-mono">dp</span>{' '}
              using stored mastery and saved prerequisites on {optimizerTopics.length} topic(s) /{' '}
              {availableMinutesRaw} min. No plan or revision is saved until you click Save.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-navy-muted">
              <span>Lost min</span>
              <input
                type="number"
                min={0}
                value={lostMinutesRaw}
                onChange={(e) => setLostMinutesRaw(e.target.value)}
                placeholder="30"
                className="w-16 rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 font-mono text-xs text-navy"
              />
            </label>
            <button
              type="button"
              disabled={!course || optimizerTopics.length === 0 || isRunning}
              onClick={() => void runReadOnlyComparison()}
              className="inline-flex items-center gap-2 rounded-xl bg-teal px-4 py-2 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-50"
            >
              {isRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {isRunning ? 'Comparing…' : 'Compare Algorithms'}
            </button>
          </div>
        </div>

        {savedMessage && (
          <p className="rounded-lg border border-emerald-border bg-emerald-soft px-3 py-2 text-xs font-medium text-emerald-text">
            {savedMessage}
          </p>
        )}

        {results && (
          <div className="space-y-4 pt-1">
            <div className="space-y-2.5">
              {ALGORITHMS.map((alg) => {
                const row = results[alg];
                if (!row) return null;
                return (
                  <div key={alg} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-navy">{ALGORITHM_META[alg].label}</span>
                      <span className="font-mono text-xs text-navy tabular-nums">
                        utility {row.allocation.utility.toFixed(4)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-border-subtle overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal"
                        style={{ width: `${(row.allocation.utility / maxUtility) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="overflow-x-auto thin-scroll">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-slate-meta">
                    <th className="py-2 pr-3">Algorithm</th>
                    <th className="py-2 px-2 text-right">Utility</th>
                    <th className="py-2 px-2 text-right">Runtime ms</th>
                    <th className="py-2 px-2 text-right">Violations</th>
                    <th className="py-2 px-2 text-right">Utilization</th>
                    <th className="py-2 px-2 text-right">Unused</th>
                    <th className="py-2 px-2 text-right">Recovery Utility</th>
                    <th className="py-2 pl-2 text-right">Save</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle/70 font-mono tabular-nums">
                  {ALGORITHMS.map((alg) => {
                    const row = results[alg];
                    if (!row) return null;
                    return (
                      <tr key={alg}>
                        <td className="py-2.5 pr-3 font-sans font-semibold text-navy">
                          {ALGORITHM_META[alg].short}
                        </td>
                        <td className="py-2.5 px-2 text-right text-teal-dark font-semibold">
                          {row.allocation.utility.toFixed(4)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-navy-muted">
                          {row.runtime_ms.toFixed(3)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-navy-muted">
                          {row.constraint_violations}
                        </td>
                        <td className="py-2.5 px-2 text-right text-navy">
                          {row.utilization_pct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-2 text-right text-navy-muted">
                          {row.allocation.unused}m
                        </td>
                        <td className="py-2.5 px-2 text-right text-navy">
                          {row.recovery ? row.recovery.allocation.utility.toFixed(4) : '—'}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-sans">
                          <button
                            type="button"
                            disabled={savingAlg !== null}
                            onClick={() => void handleSaveAlgorithm(alg)}
                            className="inline-flex items-center gap-1 rounded border border-border-strong bg-surface px-2 py-0.5 text-[11px] font-medium text-navy hover:border-teal"
                          >
                            <Save className="h-3 w-3" />
                            {savingAlg === alg ? 'Saving…' : 'Save'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Stateless Exact / CP-SAT Solver */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-teal" />
            <h2 className="font-editorial text-lg font-semibold text-navy">
              Exact &amp; CP-SAT Stateless Solver
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-meta">
            Exact: ≤7 topics, ≤180 min
          </span>
        </div>

        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="space-y-1 text-navy-muted">
            <span className="block font-semibold">Method</span>
            <select
              value={solveMethod}
              onChange={(e) => setSolveMethod(e.target.value as AiSolveMethod)}
              className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-navy"
            >
              <option value="exact">exact (branch &amp; bound)</option>
              <option value="cp">cp (OR-Tools CP-SAT)</option>
              <option value="marginal">marginal</option>
              <option value="priority">priority</option>
              <option value="equal">equal</option>
            </select>
          </label>
          <label className="space-y-1 text-navy-muted">
            <span className="block font-semibold">Continuous (m)</span>
            <input
              type="number"
              step={15}
              min={15}
              value={continuousRaw}
              onChange={(e) => setContinuousRaw(e.target.value)}
              className="w-20 rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 font-mono text-navy"
            />
          </label>
          <label className="space-y-1 text-navy-muted">
            <span className="block font-semibold">Pause (m)</span>
            <input
              type="number"
              min={1}
              max={120}
              value={pauseRaw}
              onChange={(e) => setPauseRaw(e.target.value)}
              className="w-16 rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 font-mono text-navy"
            />
          </label>
          <label className="space-y-1 text-navy-muted">
            <span className="block font-semibold">Revision (m)</span>
            <input
              type="number"
              step={15}
              min={0}
              value={revisionRaw}
              onChange={(e) => setRevisionRaw(e.target.value)}
              className="w-20 rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 font-mono text-navy"
            />
          </label>
          <label className="space-y-1 text-navy-muted">
            <span className="block font-semibold">Time limit (s)</span>
            <input
              type="number"
              step="0.5"
              min={0.1}
              max={10}
              value={secondsRaw}
              onChange={(e) => setSecondsRaw(e.target.value)}
              className="w-16 rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 font-mono text-navy"
            />
          </label>
          <button
            type="button"
            disabled={optimizerTopics.length === 0 || isSolving}
            onClick={() => void handleRunSolver()}
            className="rounded-xl bg-navy px-4 py-2 font-semibold text-canvas hover:bg-navy-soft disabled:opacity-50"
          >
            {isSolving ? 'Solving…' : 'Solve'}
          </button>
        </div>

        {solveResult && (
          <div className="rounded-xl border border-border-subtle bg-canvas p-4 space-y-2 text-xs">
            <div className="flex flex-wrap items-center gap-3 font-mono">
              <span className="rounded-full bg-teal-soft border border-teal-border px-2.5 py-0.5 font-semibold text-teal-dark">
                status: {solveResult.status}
              </span>
              {solveResult.utility !== undefined && (
                <span>utility {solveResult.utility.toFixed(4)}</span>
              )}
              {solveResult.objective !== undefined && (
                <span>objective {solveResult.objective.toFixed(4)}</span>
              )}
              {solveResult.gap !== null && solveResult.gap !== undefined && (
                <span>gap {solveResult.gap.toFixed(4)}</span>
              )}
              {solveResult.disruption !== undefined && (
                <span>disruption {solveResult.disruption}</span>
              )}
            </div>
            {(solveResult.study ?? []).length === 0 ? (
              <p className="text-slate-meta">No study blocks returned for this solver status.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                {(solveResult.study ?? []).map((slot, i) => (
                  <li
                    key={`${slot.topic}-${slot.start}-${i}`}
                    className="rounded border border-border-subtle bg-surface px-2 py-1 text-navy"
                  >
                    {slot.topic}: {slot.start}–{slot.start + slot.minutes}m
                  </li>
                ))}
                {(solveResult.revision_starts ?? []).map((start, i) => (
                  <li
                    key={`rev-${start}-${i}`}
                    className="rounded border border-teal-border bg-teal-soft px-2 py-1 text-teal-dark"
                  >
                    Revision @ {start}m
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Reference offline synthetic benchmark */}
      <section className="rounded-2xl border border-amber-border/80 bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-text shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="font-editorial text-lg font-semibold text-navy">
              Reference Synthetic Benchmark (Backend Repository Artifact)
            </h2>
            <p className="text-xs text-amber-text leading-relaxed">
              Copied from <span className="font-mono">experiments/simulation.txt</span> (seed=
              {REPO_SIMULATION_REFERENCE.seed}, {REPO_SIMULATION_REFERENCE.cases} synthetic DAGs,
              budget={REPO_SIMULATION_REFERENCE.budgetMinutes}m). Not live API timings or student
              outcomes.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto thin-scroll">
          <table className="w-full text-left text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-border-subtle font-sans text-[11px] uppercase tracking-wider text-slate-meta">
                <th className="py-2 pr-3">Method</th>
                <th className="py-2 px-3 text-right">Mean Utility</th>
                <th className="py-2 px-3 text-right">Violations</th>
                <th className="py-2 px-3 text-right">Utilization</th>
                <th className="py-2 px-3 text-right">Mean ms</th>
                <th className="py-2 px-3 text-right">Recovery Utility</th>
                <th className="py-2 pl-3 text-right">Recovery ms</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/70">
              {REPO_SIMULATION_REFERENCE.rows.map((row) => (
                <tr key={row.method}>
                  <td className="py-2 pr-3 font-semibold text-navy">{row.method}</td>
                  <td className="py-2 px-3 text-right">{row.utility}</td>
                  <td className="py-2 px-3 text-right">{row.violations}</td>
                  <td className="py-2 px-3 text-right">{row.utilizationPct}%</td>
                  <td className="py-2 px-3 text-right">{row.meanMs}</td>
                  <td className="py-2 px-3 text-right">{row.recoveryUtility}</td>
                  <td className="py-2 pl-3 text-right">{row.recoveryMs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
