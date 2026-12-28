import { AlertTriangle, Loader2, Play, Scale } from 'lucide-react';
import { useState } from 'react';
import { ApiError, optimizeCoursePlan } from '../lib/api';
import {
  ALGORITHM_META,
  buildOptimizePayload,
  REPO_SIMULATION_REFERENCE,
} from '../lib/optimizer';
import {
  AlgorithmComparisonRow,
  CourseView,
  EditableOptimizerTopic,
  OptimizerAlgorithm,
} from '../types/api';
import { ErrorAlert } from './ErrorAlert';

interface AlgorithmCompareViewProps {
  course: CourseView | null;
  studentId: string;
  availableMinutesRaw: string;
  optimizerTopics: EditableOptimizerTopic[];
}

export function AlgorithmCompareView({
  course,
  studentId,
  availableMinutesRaw,
  optimizerTopics,
}: AlgorithmCompareViewProps) {
  const [selected, setSelected] = useState<OptimizerAlgorithm[]>([
    'equal',
    'priority',
    'marginal',
    'dp',
  ]);
  const [rows, setRows] = useState<AlgorithmComparisonRow[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);

  const runLiveComparison = async () => {
    if (!course || selected.length === 0) return;
    setIsRunning(true);
    setError(null);
    const nextRows: AlgorithmComparisonRow[] = [];

    try {
      for (const alg of selected) {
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
          setIsRunning(false);
          return;
        }
        const t0 = performance.now();
        const change = await optimizeCoursePlan(course.id, payload);
        const roundTripMs = Number((performance.now() - t0).toFixed(1));
        const scheduledMinutes = change.allocation.sessions.reduce((s, slot) => s + slot.minutes, 0);
        const budget = Math.max(1, payload.available_minutes);

        nextRows.push({
          algorithm: alg,
          planId: change.plan_id,
          utility: change.allocation.utility,
          unused: change.allocation.unused,
          scheduledMinutes,
          utilizationPct: Math.round((scheduledMinutes / budget) * 100),
          deferredCount: Object.keys(change.allocation.deferred).length,
          deferred: change.allocation.deferred,
          disruption: change.allocation.disruption,
          sessionCount: change.allocation.sessions.length,
          clientRoundTripMs: roundTripMs,
          change,
        });
      }
      setRows(nextRows);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Live comparison failed.');
    } finally {
      setIsRunning(false);
    }
  };

  const maxUtility = Math.max(0.001, ...rows.map((r) => r.utility));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl font-semibold text-navy">
          Scheduling Algorithm Comparison
        </h1>
        <p className="text-xs text-slate-meta">
          Compare scheduling policies on your active course input, or review the backend&apos;s
          offline synthetic benchmark separately.
        </p>
      </div>

      {error && <ErrorAlert error={error} onDismiss={() => setError(null)} />}

      {/* Live backend comparison */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-teal" />
              <h2 className="font-editorial text-lg font-semibold text-navy">
                Live Course Comparison
              </h2>
            </div>
            <p className="text-xs text-slate-meta max-w-2xl">
              Calls <span className="font-mono">POST /api/courses/&#123;c&#125;/optimize</span> once
              per selected algorithm using your current Study Planner topics ({optimizerTopics.length})
              and budget ({availableMinutesRaw} min). Each run persists a real plan snapshot in SQLite;
              timings reflect client round-trip latency, not server-only CPU time. Constraint
              violations and recovery-benchmark dry runs are requested in{' '}
              <span className="font-mono">frontend/BACKEND_REQUESTS.md</span>.
            </p>
          </div>

          <button
            type="button"
            disabled={!course || optimizerTopics.length === 0 || isRunning || selected.length === 0}
            onClick={() => void runLiveComparison()}
            className="inline-flex items-center gap-2 rounded-xl bg-teal px-4 py-2 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-50"
          >
            {isRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {isRunning ? 'Running…' : 'Run Live Comparison'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['equal', 'priority', 'marginal', 'dp'] as OptimizerAlgorithm[]).map((alg) => {
            const active = selected.includes(alg);
            return (
              <button
                key={alg}
                type="button"
                onClick={() =>
                  setSelected((prev) =>
                    prev.includes(alg) ? prev.filter((a) => a !== alg) : [...prev, alg],
                  )
                }
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-navy bg-navy text-canvas'
                    : 'border-border-subtle bg-canvas text-navy-muted hover:bg-subtle'
                }`}
              >
                {ALGORITHM_META[alg].label}
              </button>
            );
          })}
        </div>

        {rows.length > 0 && (
          <div className="space-y-4 pt-2">
            {/* Utility bar chart */}
            <div className="space-y-2.5">
              {rows.map((row) => (
                <div key={row.algorithm} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-navy">
                      {ALGORITHM_META[row.algorithm].label}{' '}
                      <span className="font-mono text-[10px] text-slate-meta">
                        (plan #{row.planId})
                      </span>
                    </span>
                    <span className="font-mono text-xs text-navy tabular-nums">
                      utility {row.utility.toFixed(4)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-border-subtle overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal"
                      style={{ width: `${(row.utility / maxUtility) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto thin-scroll">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-slate-meta">
                    <th className="py-2 pr-3">Algorithm</th>
                    <th className="py-2 px-3 text-right">Est. Utility</th>
                    <th className="py-2 px-3 text-right">Utilization</th>
                    <th className="py-2 px-3 text-right">Unused</th>
                    <th className="py-2 px-3 text-right">Deferred</th>
                    <th className="py-2 px-3 text-right">Disruption</th>
                    <th className="py-2 pl-3 text-right">Round-trip ms</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle/70 font-mono tabular-nums">
                  {rows.map((row) => (
                    <tr key={row.algorithm}>
                      <td className="py-2.5 pr-3 font-sans font-semibold text-navy">
                        {ALGORITHM_META[row.algorithm].label}
                      </td>
                      <td className="py-2.5 px-3 text-right text-teal-dark font-semibold">
                        {row.utility.toFixed(4)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-navy">{row.utilizationPct}%</td>
                      <td className="py-2.5 px-3 text-right text-navy-muted">{row.unused}m</td>
                      <td className="py-2.5 px-3 text-right text-navy-muted">{row.deferredCount}</td>
                      <td className="py-2.5 px-3 text-right text-navy-muted">
                        {row.disruption.toFixed(2)}
                      </td>
                      <td className="py-2.5 pl-3 text-right text-slate-meta">
                        {row.clientRoundTripMs}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
              {REPO_SIMULATION_REFERENCE.seed}, {REPO_SIMULATION_REFERENCE.cases} generated 10-topic
              DAGs, budget={REPO_SIMULATION_REFERENCE.budgetMinutes}m, first{' '}
              {REPO_SIMULATION_REFERENCE.lostMinutes}m lost). These are{' '}
              <strong>synthetic simulations</strong>, not live API timings or student learning
              outcomes.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto thin-scroll">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-slate-meta">
                <th className="py-2 pr-3">Method</th>
                <th className="py-2 px-3 text-right">Mean Utility</th>
                <th className="py-2 px-3 text-right">Violations (sum)</th>
                <th className="py-2 px-3 text-right">Utilization</th>
                <th className="py-2 px-3 text-right">Mean ms</th>
                <th className="py-2 px-3 text-right">Recovery Utility</th>
                <th className="py-2 pl-3 text-right">Recovery ms</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/70 font-mono tabular-nums">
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
