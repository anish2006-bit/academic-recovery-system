import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  createDiagnosticQuestion,
  gradeDiagnosticQuestion,
  listDiagnosticQuestions,
  submitAssessment,
} from '../lib/api';
import {
  CourseView,
  DiagnosticGrade,
  GraphResponse,
  MasteryEstimate,
  MasteryParameters,
  MasteryProfile,
  StoredDiagnosticQuestion,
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

  // Diagnostic Question Bank & Auto-Grading
  const [questions, setQuestions] = useState<StoredDiagnosticQuestion[]>([]);
  const [filterTopic, setFilterTopic] = useState('');
  const [selectedChoices, setSelectedChoices] = useState<Record<number, number>>({});
  const [grades, setGrades] = useState<Record<number, DiagnosticGrade>>({});
  const [qText, setQText] = useState('');
  const [qTopic, setQTopic] = useState('');
  const [qChoices, setQChoices] = useState(['', '']);
  const [qCorrectIdx, setQCorrectIdx] = useState('0');
  const [qRubric, setQRubric] = useState('');
  const [showAddQuestion, setShowAddQuestion] = useState(false);
  const [savingQuestion, setSavingQuestion] = useState(false);

  const effectiveTopic =
    selectedTopic && topicNames.includes(selectedTopic) ? selectedTopic : topicNames[0] ?? '';
  const effectiveQTopic =
    qTopic && topicNames.includes(qTopic) ? qTopic : topicNames[0] ?? '';

  const loadQuestions = useCallback(async () => {
    if (!course) {
      setQuestions([]);
      return;
    }
    try {
      const list = await listDiagnosticQuestions(course.id, filterTopic || undefined);
      setQuestions(list);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Failed to load diagnostic questions.');
    }
  }, [course, filterTopic]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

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

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course || !effectiveQTopic) return;
    const cleanChoices = qChoices.map((c) => c.trim()).filter(Boolean);
    if (!qText.trim() || cleanChoices.length < 2) {
      setError('Enter question text and at least 2 non-empty choices.');
      return;
    }
    const idx = Number(qCorrectIdx);
    if (!Number.isInteger(idx) || idx < 0 || idx >= cleanChoices.length) {
      setError('Correct choice index must match one of the entered choices.');
      return;
    }
    setSavingQuestion(true);
    setError(null);
    try {
      await createDiagnosticQuestion(course.id, {
        topic: effectiveQTopic,
        text: qText.trim(),
        choices: cleanChoices,
        correct_index: idx,
        rubric: qRubric.trim() || null,
      });
      setQText('');
      setQChoices(['', '']);
      setQCorrectIdx('0');
      setQRubric('');
      setShowAddQuestion(false);
      await loadQuestions();
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Failed to save diagnostic question.');
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleGrade = async (question: StoredDiagnosticQuestion) => {
    if (!course || !studentId.trim()) return;
    const choice = selectedChoices[question.id];
    if (choice === undefined) return;
    setError(null);
    try {
      const result = await gradeDiagnosticQuestion(course.id, question.id, {
        student: studentId.trim(),
        choice,
      });
      setGrades((prev) => ({ ...prev, [question.id]: result }));
      await onAssessmentSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Grading failed.');
    }
  };

  const topicNameById = new Map<number, string>();
  if (mastery) {
    for (const [name, est] of Object.entries(mastery.topics)) {
      topicNameById.set(est.topic_id, name);
    }
  }
  const assessedEntries = mastery ? Object.entries(mastery.topics) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-editorial text-2xl font-semibold text-navy">
            Student Mastery &amp; Diagnostics
          </h1>
          <p className="text-xs text-slate-meta">
            Single-choice automatic grading (<span className="font-mono">/diagnostics</span>) and
            manual outcome logging for <span className="font-mono">{studentId || '—'}</span>.
          </p>
        </div>
        {mastery && (
          <span className="rounded-full border border-amber-border bg-amber-soft px-2.5 py-0.5 text-[11px] font-medium text-amber-text">
            {mastery.bkt_calibrated ? 'BKT calibrated' : 'BKT uncalibrated'}
          </span>
        )}
      </div>

      {error && <ErrorAlert error={error} onDismiss={() => setError(null)} />}

      {!course ? (
        <div className="rounded-2xl border border-dashed border-border-strong bg-surface p-10 text-center text-sm text-navy-muted">
          Create or select a course to track diagnostic mastery.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Diagnostic Question Bank & Automatic Grading */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-editorial text-lg font-semibold text-navy">
                  Diagnostic Question Bank ({questions.length})
                </h2>
                <p className="text-xs text-slate-meta">
                  Answer keys stay on the server. Grading updates BKT and Beta mastery automatically
                  (do not submit a duplicate manual assessment).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Filter diagnostics by topic"
                  value={filterTopic}
                  onChange={(e) => setFilterTopic(e.target.value)}
                  className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs text-navy"
                >
                  <option value="">All topics</option>
                  {topicNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={topicNames.length === 0}
                  onClick={() => setShowAddQuestion((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-canvas hover:bg-navy-soft disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Question
                </button>
              </div>
            </div>

            {showAddQuestion && (
              <form
                onSubmit={(e) => void handleAddQuestion(e)}
                className="rounded-xl border border-teal-border bg-teal-soft/35 p-4 space-y-3 text-xs"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="space-y-1">
                    <span className="font-semibold text-navy-muted">Topic</span>
                    <select
                      value={effectiveQTopic}
                      onChange={(e) => setQTopic(e.target.value)}
                      className="w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5"
                    >
                      {topicNames.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-semibold text-navy-muted">Question prompt</span>
                    <input
                      type="text"
                      value={qText}
                      onChange={(e) => setQText(e.target.value)}
                      placeholder="e.g. SI unit of force?"
                      className="w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-navy-muted">Choices (select correct)</span>
                    {qChoices.length < 10 && (
                      <button
                        type="button"
                        onClick={() => setQChoices((prev) => [...prev, ''])}
                        className="text-teal-dark font-medium hover:underline"
                      >
                        + Add choice
                      </button>
                    )}
                  </div>
                  {qChoices.map((choice, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correct-choice-idx"
                        checked={Number(qCorrectIdx) === idx}
                        onChange={() => setQCorrectIdx(String(idx))}
                        className="accent-teal"
                        aria-label={`Mark choice ${idx + 1} as correct`}
                      />
                      <input
                        type="text"
                        value={choice}
                        placeholder={`Choice ${idx + 1}`}
                        onChange={(e) =>
                          setQChoices((prev) =>
                            prev.map((c, i) => (i === idx ? e.target.value : c)),
                          )
                        }
                        className="flex-1 rounded-lg border border-border-strong bg-surface px-2.5 py-1"
                      />
                      {qChoices.length > 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            setQChoices((prev) => prev.filter((_, i) => i !== idx));
                            if (Number(qCorrectIdx) >= qChoices.length - 1) setQCorrectIdx('0');
                          }}
                          className="text-slate-meta hover:text-crimson-text"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-navy-muted">Rubric / feedback (optional)</span>
                  <input
                    type="text"
                    value={qRubric}
                    onChange={(e) => setQRubric(e.target.value)}
                    placeholder="Force is measured in newtons."
                    className="w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5"
                  />
                </label>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddQuestion(false)}
                    className="rounded-lg px-3 py-1.5 text-navy-muted"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingQuestion}
                    className="rounded-lg bg-teal px-4 py-1.5 font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
                  >
                    {savingQuestion ? 'Saving…' : 'Save Question'}
                  </button>
                </div>
              </form>
            )}

            {questions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-6 text-center text-xs text-slate-meta">
                No diagnostic questions saved yet. Click &ldquo;Add Question&rdquo; to create a
                graded single-choice item.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {questions.map((q) => {
                  const chosen = selectedChoices[q.id];
                  const grade = grades[q.id];
                  return (
                    <article
                      key={q.id}
                      className="rounded-xl border border-border-subtle bg-canvas/60 p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-teal-soft px-2 py-0.5 text-[10px] font-semibold text-teal-dark">
                          {q.topic}
                        </span>
                        <span className="font-mono text-[10px] text-slate-meta">Q#{q.id}</span>
                      </div>
                      <p className="text-sm font-medium text-navy">{q.text}</p>
                      <div className="space-y-1.5">
                        {q.choices.map((label, idx) => (
                          <label
                            key={idx}
                            className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 cursor-pointer hover:border-teal"
                          >
                            <input
                              type="radio"
                              name={`diag-${q.id}`}
                              checked={chosen === idx}
                              onChange={() =>
                                setSelectedChoices((prev) => ({ ...prev, [q.id]: idx }))
                              }
                              className="accent-teal"
                            />
                            <span className="text-navy">{label}</span>
                          </label>
                        ))}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          disabled={chosen === undefined}
                          onClick={() => void handleGrade(q)}
                          className="rounded-lg bg-teal px-3 py-1.5 font-semibold text-canvas hover:bg-teal-dark disabled:opacity-50"
                        >
                          Submit &amp; Grade
                        </button>
                        {grade && (
                          <span
                            className={`font-semibold ${
                              grade.correct ? 'text-emerald-text' : 'text-crimson-text'
                            }`}
                          >
                            {grade.correct ? 'Correct' : 'Incorrect'} · BKT{' '}
                            {(grade.mastery.bkt * 100).toFixed(1)}%
                          </span>
                        )}
                      </div>
                      {grade?.rubric && (
                        <p className="rounded-lg bg-surface border border-border-subtle px-2.5 py-1.5 text-[11px] text-navy-muted">
                          {grade.rubric}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
            {/* Manual outcome logging */}
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-5 space-y-4"
            >
              <h2 className="font-editorial text-lg font-semibold text-navy">
                Record Self-Reported Outcome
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
                      className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-sm text-navy"
                    >
                      {topicNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCorrect(true)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold ${
                        correct
                          ? 'border-emerald-border bg-emerald-soft text-emerald-text'
                          : 'border-border-subtle bg-canvas text-navy-muted'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" /> Correct
                    </button>
                    <button
                      type="button"
                      onClick={() => setCorrect(false)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold ${
                        !correct
                          ? 'border-crimson-border bg-crimson-soft text-crimson-text'
                          : 'border-border-subtle bg-canvas text-navy-muted'
                      }`}
                    >
                      <XCircle className="h-4 w-4" /> Incorrect
                    </button>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-navy-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={diagnostic}
                      onChange={(e) => setDiagnostic(e.target.checked)}
                      className="accent-teal"
                    />
                    <span>Diagnostic attempt</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowParams((prev) => !prev)}
                    className="flex items-center gap-1 text-xs font-medium text-teal-dark hover:underline"
                  >
                    {showParams ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    First-assessment BKT / Beta parameters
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
                    Submit Manual Outcome
                  </button>

                  {lastEstimate && (
                    <p className="rounded-lg border border-teal-border bg-teal-soft/50 px-3 py-2 font-mono text-[11px] text-navy">
                      {lastEstimate.topic}: BKT {(lastEstimate.est.bkt * 100).toFixed(1)}% · Beta{' '}
                      {(lastEstimate.est.beta_mean * 100).toFixed(1)}% ±
                      {(lastEstimate.est.beta_sd * 100).toFixed(1)}%
                    </p>
                  )}
                </>
              )}
            </form>

            {/* Mastery cards + attempt history */}
            <div className="space-y-5 lg:col-span-7">
              <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                <h2 className="font-editorial text-lg font-semibold text-navy">
                  Topic Mastery Estimates ({assessedEntries.length})
                </h2>

                {assessedEntries.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-6 text-center text-xs text-slate-meta">
                    No assessed topics yet.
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
                                <AlertTriangle className="h-3 w-3" /> Weak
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
                          <div className="absolute top-0 bottom-0 w-0.5 bg-navy/70" style={{ left: '80%' }} />
                        </div>
                        <div className="flex flex-wrap justify-between font-mono text-[11px] text-slate-meta tabular-nums">
                          <span>BKT: {(est.bkt * 100).toFixed(1)}%</span>
                          <span>
                            Beta mean: {(est.beta_mean * 100).toFixed(1)}% (±
                            {(est.beta_sd * 100).toFixed(1)}% SD)
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                <h2 className="font-editorial text-lg font-semibold text-navy">
                  Attempt History ({mastery?.history.length ?? 0})
                </h2>
                {!mastery || mastery.history.length === 0 ? (
                  <p className="text-xs text-slate-meta">No attempts recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto max-h-[280px] overflow-y-auto thin-scroll">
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
                              <span className={`font-semibold ${obs.correct ? 'text-emerald-text' : 'text-crimson-text'}`}>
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
        </div>
      )}
    </div>
  );
}
