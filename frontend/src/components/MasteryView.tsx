import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Loader2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { ApiError, submitAssessment } from '../lib/api';
import {
  CourseView,
  GraphResponse,
  MasteryEstimate,
  MasteryParameters,
  MasteryProfile,
} from '../types/api';
import { ErrorAlert } from './ErrorAlert';

interface MasteryViewProps {
  course: CourseView | null;
  studentId: string;
  graph: GraphResponse | null;
  mastery: MasteryProfile | null;
  onAssessmentSaved: () => Promise<void>;
}

export function MasteryView({
  course,
  studentId,
  graph,
  mastery,
  onAssessmentSaved,
}: MasteryViewProps) {
  const topicNames = graph?.nodes.map((n) => n.name) ?? [];
  const [selectedTopic, setSelectedTopic] = useState('');
  const [correct, setCorrect] = useState(true);
  const [diagnostic, setDiagnostic] = useState(true);
  const [showParams, setShowParams] = useState(false);
  const [paramInit, setParamInit] = useState('0.2');
  const [paramLearn, setParamLearn] = useState('0.1');
  const [paramGuess, setParamGuess] = useState('0.2');
  const [paramSlip, setParamSlip] = useState('0.1');
  const [paramAlpha, setParamAlpha] = useState('1');
  const [paramBeta, setParamBeta] = useState('1');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastEstimate, setLastEstimate] = useState<{ topic: string; est: MasteryEstimate } | null>(
    null,
  );
  const [error, setError] = useState<ApiError | string | null>(null);

  const effectiveTopic = selectedTopic && topicNames.includes(selectedTopic)
    ? selectedTopic
    : topicNames[0] ?? '';

  const topicNameById = new Map<number, string>();
  if (mastery) {
    for (const [name, est] of Object.entries(mastery.topics)) {
      topicNameById.set(est.topic_id, name);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course || !studentId.trim() || !effectiveTopic) return;

    let parameters: MasteryParameters | null = null;
    if (showParams) {
      parameters = {
        initial: Number(paramInit),
        learn: Number(paramLearn),
        guess: Number(paramGuess),
        slip: Number(paramSlip),
        alpha: Number(paramAlpha),
        beta: Number(paramBeta),
      };
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const est = await submitAssessment(course.id, {
        student: studentId.trim(),
        topic: effectiveTopic,
        correct,
        diagnostic,
        parameters,
      });
      setLastEstimate({ topic: effectiveTopic, est });
      await onAssessmentSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Failed to record assessment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const assessedEntries = mastery ? Object.entries(mastery.topics) : [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-editorial text-2xl font-semibold text-navy">
          Student Mastery &amp; Diagnostics
        </h1>
        <p className="text-xs text-slate-meta">
          Tracks BKT and Beta estimates for <span className="font-mono">{studentId || '—'}</span>.
          Both models are <strong>uncalibrated</strong>. Responses are self-reported because no
          server-side question bank is exposed yet.
        </p>
      </div>

      {error && <ErrorAlert error={error} onDismiss={() => setError(null)} />}

      {!course ? (
        <div className="rounded-2xl border border-dashed border-border-strong bg-surface p-10 text-center text-sm text-navy-muted">
          Create or select a course to track diagnostic mastery.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Submission form */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-5 space-y-4"
          >
            <h2 className="font-editorial text-lg font-semibold text-navy">
              Record Assessment Outcome
            </h2>

            {topicNames.length === 0 ? (
              <p className="text-xs text-slate-meta">
                Add topics in Knowledge Graph first before logging assessments.
              </p>
            ) : (
              <>
                <div>
                  <label htmlFor="assess-topic" className="block text-[11px] font-semibold text-navy-muted mb-1">
                    Topic
                  </label>
                  <select
                    id="assess-topic"
                    value={effectiveTopic}
                    onChange={(e) => setSelectedTopic(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-sm text-navy focus:border-teal focus:bg-surface"
                  >
                    {topicNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-navy-muted mb-1.5">
                    Attempt outcome
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCorrect(true)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                        correct
                          ? 'border-emerald-border bg-emerald-soft text-emerald-text'
                          : 'border-border-subtle bg-canvas text-navy-muted hover:bg-subtle'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Correct
                    </button>
                    <button
                      type="button"
                      onClick={() => setCorrect(false)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                        !correct
                          ? 'border-crimson-border bg-crimson-soft text-crimson-text'
                          : 'border-border-subtle bg-canvas text-navy-muted hover:bg-subtle'
                      }`}
                    >
                      <XCircle className="h-4 w-4" />
                      Incorrect
                    </button>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-navy-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={diagnostic}
                    onChange={(e) => setDiagnostic(e.target.checked)}
                    className="accent-teal"
                  />
                  <span>Diagnostic attempt (does not apply learning transition)</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowParams((prev) => !prev)}
                  className="flex items-center gap-1 text-xs font-medium text-teal-dark hover:underline"
                >
                  {showParams ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  First-assessment BKT / Beta parameters (optional)
                </button>

                {showParams && (
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-border-subtle bg-canvas p-3 text-[11px]">
                    {[
                      ['Initial', paramInit, setParamInit],
                      ['Learn', paramLearn, setParamLearn],
                      ['Guess', paramGuess, setParamGuess],
                      ['Slip', paramSlip, setParamSlip],
                      ['Alpha', paramAlpha, setParamAlpha],
                      ['Beta', paramBeta, setParamBeta],
                    ].map(([label, val, setter]) => (
                      <label key={label as string} className="space-y-0.5 text-navy-muted">
                        <span>{label as string}</span>
                        <input
                          type="number"
                          step="any"
                          value={val as string}
                          onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                          className="w-full rounded border border-border-subtle bg-surface px-1.5 py-1 font-mono text-xs text-navy"
                        />
                      </label>
                    ))}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-sm font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Submit Assessment
                </button>

                {lastEstimate && (
                  <div className="rounded-xl border border-teal-border bg-teal-soft/50 px-3.5 py-2.5 text-xs text-navy space-y-0.5">
                    <p className="font-semibold">Updated {lastEstimate.topic}</p>
                    <p className="font-mono text-[11px] tabular-nums">
                      BKT {(lastEstimate.est.bkt * 100).toFixed(1)}% · Beta{' '}
                      {(lastEstimate.est.beta_mean * 100).toFixed(1)}% ±{' '}
                      {(lastEstimate.est.beta_sd * 100).toFixed(1)}% ·{' '}
                      {lastEstimate.est.weak ? 'Flagged weak' : 'Not flagged weak'}
                    </p>
                  </div>
                )}
              </>
            )}
          </form>

          {/* Right: Mastery cards + history */}
          <div className="space-y-5 lg:col-span-7">
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
              <h2 className="font-editorial text-lg font-semibold text-navy">
                Topic Mastery Estimates ({assessedEntries.length})
              </h2>

              {assessedEntries.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-8 text-center text-xs text-slate-meta">
                  No assessed topics yet. Unassessed topics are omitted by the backend until an
                  attempt is recorded.
                </p>
              ) : (
                <div className="space-y-3">
                  {assessedEntries.map(([name, est]) => (
                    <div
                      key={name}
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        est.weak
                          ? 'border-amber-border bg-amber-soft/35'
                          : 'border-border-subtle bg-canvas/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-navy">{name}</span>
                          {est.weak && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-border bg-amber-soft px-2 py-0.5 text-[10px] font-semibold text-amber-text">
                              <AlertTriangle className="h-3 w-3" />
                              Weak
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-xs text-navy tabular-nums">
                          {est.correct} correct · {est.incorrect} incorrect
                        </span>
                      </div>

                      <div className="relative h-2.5 w-full rounded-full bg-border-subtle overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.round(est.bkt * 100)}%`,
                            backgroundColor:
                              est.bkt >= 0.8 ? '#047857' : est.weak ? '#b45309' : '#0d7c7b',
                          }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-navy/70"
                          style={{ left: '80%' }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-meta tabular-nums">
                        <span>BKT: {(est.bkt * 100).toFixed(1)}%</span>
                        <span title="Beta posterior standard deviation — smaller values indicate tighter uncertainty.">
                          Beta mean: {(est.beta_mean * 100).toFixed(1)}% (±
                          {(est.beta_sd * 100).toFixed(1)}% SD)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Chronological attempt history */}
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
              <h2 className="font-editorial text-lg font-semibold text-navy">
                Attempt History ({mastery?.history.length ?? 0})
              </h2>

              {!mastery || mastery.history.length === 0 ? (
                <p className="text-xs text-slate-meta">No attempts recorded for this student yet.</p>
              ) : (
                <div className="overflow-x-auto max-h-[300px] overflow-y-auto thin-scroll">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-slate-meta">
                        <th className="py-2 pr-2">#</th>
                        <th className="py-2 px-2">Topic</th>
                        <th className="py-2 px-2">Outcome</th>
                        <th className="py-2 px-2">Type</th>
                        <th className="py-2 px-2 text-right">BKT</th>
                        <th className="py-2 pl-2 text-right">Beta ± SD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle/70">
                      {mastery.history.map((obs, idx) => (
                        <tr key={idx}>
                          <td className="py-2 pr-2 font-mono text-slate-meta">{idx + 1}</td>
                          <td className="py-2 px-2 font-medium text-navy">
                            {topicNameById.get(obs.snapshot.topic_id) ??
                              `Topic #${obs.snapshot.topic_id}`}
                          </td>
                          <td className="py-2 px-2">
                            <span
                              className={`font-semibold ${
                                obs.correct ? 'text-emerald-text' : 'text-crimson-text'
                              }`}
                            >
                              {obs.correct ? 'Correct' : 'Incorrect'}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-slate-meta">
                            {obs.diagnostic ? 'Diagnostic' : 'Practice'}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">
                            {(obs.snapshot.bkt * 100).toFixed(1)}%
                          </td>
                          <td className="py-2 pl-2 text-right font-mono tabular-nums text-navy-muted">
                            {(obs.snapshot.beta_mean * 100).toFixed(1)}% ±
                            {(obs.snapshot.beta_sd * 100).toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
