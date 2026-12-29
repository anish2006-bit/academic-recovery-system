import { AlertTriangle, BarChart2, CheckCircle2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, fetchPyqHistory } from '../lib/api';
import { computeYearTrendSeries, extractDistinctYears, groupSimilarQuestions } from '../lib/pyq';
import { CourseView, DocumentView, PyqCoverage, PyqHistoryResponse, PyqPattern } from '../types/api';
import { ErrorAlert } from './ErrorAlert';

interface PyqAnalyticsViewProps {
  course: CourseView | null;
  documents?: DocumentView[];
}

function getCoverageBadge(c: PyqCoverage): {
  label: string;
  className: string;
  kind: 'exact' | 'inferred' | 'mismatch' | 'unknown';
} {
  const warnings = c.warnings ?? [];
  const mismatch = warnings.find((w) => w.code === 'full_marks_mismatch');
  const inferred = warnings.find((w) => w.code === 'marks_inferred');
  const hasFullMarks = c.full_marks !== null && c.full_marks !== undefined;
  const parsed = c.parsed_marks ?? 0;

  if (mismatch || (hasFullMarks && parsed !== c.full_marks)) {
    const diff = mismatch ? mismatch.difference : parsed - (c.full_marks ?? 0);
    const sign = diff > 0 ? `+${diff}` : `${diff}`;
    return {
      label: `Mismatch (${sign})`,
      className: 'border-crimson-border bg-crimson-soft text-crimson-text',
      kind: 'mismatch',
    };
  }
  if (inferred || (c.inferred_marks ?? 0) > 0) {
    return {
      label: 'Marks inferred',
      className: 'border-amber-border bg-amber-soft text-amber-text',
      kind: 'inferred',
    };
  }
  if (hasFullMarks && parsed === c.full_marks) {
    return {
      label: 'Exact match',
      className: 'border-emerald-border bg-emerald-soft text-emerald-text',
      kind: 'exact',
    };
  }
  return {
    label: 'Full marks unknown',
    className: 'border-border-subtle bg-subtle text-slate-meta',
    kind: 'unknown',
  };
}

export function PyqAnalyticsView({ course, documents = [] }: PyqAnalyticsViewProps) {
  const docNameById = useMemo(
    () => new Map(documents.map((d) => [d.id, d.source])),
    [documents],
  );
  const [decayRaw, setDecayRaw] = useState('0.8');
  const [thresholdRaw, setThresholdRaw] = useState('0.65');
  const [pattern, setPattern] = useState<PyqPattern>('standard');
  const [selectedYears, setSelectedYears] = useState<number[]>([]);
  const [knownYears, setKnownYears] = useState<number[]>([]);

  const [data, setData] = useState<PyqHistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);
  const [activeGroup, setActiveGroup] = useState<number | null>(null);

  const loadPyq = useCallback(async () => {
    if (!course) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetchPyqHistory(course.id, {
        decay: Math.min(1, Math.max(0, Number(decayRaw) || 0.8)),
        threshold: Math.min(1, Math.max(0.05, Number(thresholdRaw) || 0.65)),
        years: selectedYears,
        pattern,
      });
      setData(result);
      if (selectedYears.length === 0) {
        setKnownYears(extractDistinctYears(result.questions));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Failed to load PYQ analytics.');
    } finally {
      setIsLoading(false);
    }
  }, [course, decayRaw, thresholdRaw, selectedYears, pattern]);

  useEffect(() => {
    void loadPyq();
  }, [loadPyq]);

  const yearTrend = useMemo(
    () => (data ? computeYearTrendSeries(data.questions) : []),
    [data],
  );
  const groups = useMemo(
    () => (data ? groupSimilarQuestions(data.questions) : []),
    [data],
  );

  const freqEntries = data
    ? Object.entries(data.frequency).sort((a, b) => b[1] - a[1])
    : [];
  const marksEntries = data
    ? Object.entries(data.known_marks).sort((a, b) => b[1] - a[1])
    : [];
  const maxFreq = Math.max(1, ...freqEntries.map(([, v]) => v));
  const maxMarks = Math.max(1, ...marksEntries.map(([, v]) => v));
  const maxTrend = Math.max(1, ...yearTrend.map((t) => t.totalQuestions));
  const repeatedGroups = groups.filter((g) => g.questions.length > 1);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-editorial text-2xl font-semibold text-navy">
            Previous-Year Question Analytics
          </h1>
          <p className="text-xs text-slate-meta">
            Server-side filtering, pattern selection, and per-paper extraction diagnostics.
          </p>
        </div>

        {course && (
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <label className="inline-flex items-center gap-1.5 text-navy-muted">
              <span>Pattern</span>
              <select
                aria-label="Exam question numbering pattern"
                value={pattern}
                onChange={(e) => setPattern(e.target.value as PyqPattern)}
                className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-xs text-navy"
              >
                <option value="standard">Standard (1. / Q1.)</option>
                <option value="parenthesized">Parenthesized ((1))</option>
                <option value="numbered">Numbered (1 )</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 text-navy-muted">
              <span>Decay</span>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={decayRaw}
                onChange={(e) => setDecayRaw(e.target.value)}
                className="w-16 rounded-lg border border-border-subtle bg-surface px-2 py-1 font-mono text-xs text-navy"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-navy-muted">
              <span>Sim</span>
              <input
                type="number"
                min={0.05}
                max={1}
                step={0.05}
                value={thresholdRaw}
                onChange={(e) => setThresholdRaw(e.target.value)}
                className="w-16 rounded-lg border border-border-subtle bg-surface px-2 py-1 font-mono text-xs text-navy"
              />
            </label>
            <button
              type="button"
              onClick={() => void loadPyq()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 font-semibold text-canvas hover:bg-navy-soft disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        )}
      </div>

      {error && <ErrorAlert error={error} onRetry={() => void loadPyq()} />}

      {!course ? (
        <div className="rounded-2xl border border-dashed border-border-strong bg-surface p-10 text-center text-sm text-navy-muted">
          Create or select a course and upload exam PDFs to analyze historical questions.
        </div>
      ) : data ? (
        <>
          <div className="rounded-2xl border border-amber-border/80 bg-amber-soft/45 px-5 py-3.5 text-xs text-amber-text space-y-1.5">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed font-medium">{data.warning}</p>
            </div>
            <div className="flex flex-wrap gap-3 font-mono text-[11px] pl-6">
              <span>Papers: {data.papers}</span>
              <span>Questions: {data.questions.length}</span>
              <span>Missing marks: {data.missing_marks}</span>
              <span>Missing year: {data.missing_year}</span>
              <span>Unmatched topics: {data.unmatched}</span>
            </div>
          </div>

          {knownYears.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-navy-muted">Filter year (server-side):</span>
              <button
                type="button"
                onClick={() => setSelectedYears([])}
                className={`rounded-full border px-2.5 py-1 ${
                  selectedYears.length === 0
                    ? 'border-navy bg-navy text-canvas font-medium'
                    : 'border-border-subtle bg-surface text-navy-muted hover:bg-subtle'
                }`}
              >
                All years
              </button>
              {knownYears.map((yr) => {
                const active = selectedYears.includes(yr);
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() =>
                      setSelectedYears((prev) =>
                        prev.includes(yr) ? prev.filter((y) => y !== yr) : [...prev, yr],
                      )
                    }
                    className={`rounded-full border px-2.5 py-1 font-mono tabular-nums ${
                      active
                        ? 'border-teal bg-teal text-canvas font-medium'
                        : 'border-border-subtle bg-surface text-navy-muted hover:bg-subtle'
                    }`}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
          )}

          {/* Extraction coverage diagnostics */}
          {data.coverage && data.coverage.length > 0 && (
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-2.5">
              <h2 className="font-editorial text-lg font-semibold text-navy">
                Extraction Coverage Diagnostics
              </h2>
              <p className="text-[11px] text-slate-meta">
                Unparsed lines count nonblank lines before the first matched question on each page
                (including headers).
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-border-subtle font-sans text-[11px] uppercase tracking-wider text-slate-meta">
                      <th className="py-1.5 pr-3">Paper</th>
                      <th className="py-1.5 px-3 text-right">Questions Extracted</th>
                      <th className="py-1.5 px-3 text-right">Extracted / Full Marks</th>
                      <th className="py-1.5 px-3">Verification</th>
                      <th className="py-1.5 pl-3 text-right">Unparsed Lines</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/70">
                    {data.coverage.map((c) => {
                      const badge = getCoverageBadge(c);
                      const paperName = docNameById.get(c.document_id);
                      const parsedMarks = c.parsed_marks ?? 0;
                      const fullMarksLabel =
                        c.full_marks !== null && c.full_marks !== undefined ? c.full_marks : '—';
                      const hasInferred = (c.inferred_marks ?? 0) > 0;
                      return (
                        <tr key={c.document_id}>
                          <td className="py-2 pr-3 text-navy">
                            <span className="font-sans font-medium">
                              {paperName ?? `doc #${c.document_id}`}
                            </span>
                            {paperName && (
                              <span className="ml-1.5 text-[10px] text-slate-meta">
                                #{c.document_id}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right text-teal-dark font-semibold">
                            {c.questions}
                          </td>
                          <td className="py-2 px-3 text-right text-navy">
                            <span className="font-semibold">{parsedMarks}</span>
                            <span className="text-slate-meta"> / {fullMarksLabel}</span>
                            {hasInferred && (
                              <span className="block text-[10px] text-amber-text font-sans">
                                ({c.observed_marks ?? 0} observed, {c.inferred_marks} inferred)
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-sans">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                            >
                              {badge.kind === 'exact' ? (
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                              ) : badge.kind === 'mismatch' || badge.kind === 'inferred' ? (
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                              ) : null}
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-2 pl-3 text-right text-navy-muted">
                            {c.unparsed_lines}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {data.papers === 0 || data.questions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border-strong bg-surface p-10 text-center space-y-2">
              <BarChart2 className="mx-auto h-8 w-8 text-border-strong" />
              <p className="text-sm font-medium text-navy">No exam questions extracted</p>
              <p className="text-xs text-slate-meta max-w-md mx-auto">
                Upload PDFs classified as <strong>Previous-year paper</strong> or try another
                numbering pattern above.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                  <h2 className="font-editorial text-lg font-semibold text-navy">
                    Topic Frequency &amp; Weighted Count
                  </h2>
                  {freqEntries.length === 0 ? (
                    <p className="text-xs text-slate-meta">No questions matched course topics.</p>
                  ) : (
                    <div className="space-y-3">
                      {freqEntries.map(([topic, count]) => (
                        <div key={topic} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-navy truncate pr-2">{topic}</span>
                            <span className="font-mono text-[11px] text-navy-muted tabular-nums">
                              {count} q · w:{(data.weighted_counts[topic] ?? 0).toFixed(2)}
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-border-subtle overflow-hidden">
                            <div
                              className="h-full rounded-full bg-teal"
                              style={{ width: `${(count / maxFreq) * 100}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                  <h2 className="font-editorial text-lg font-semibold text-navy">
                    Known Marks Distribution
                  </h2>
                  {marksEntries.length === 0 ? (
                    <p className="text-xs text-slate-meta">
                      No explicit integer marks were extracted for matched questions.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {marksEntries.map(([topic, marks]) => (
                        <div key={topic} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-navy truncate pr-2">{topic}</span>
                            <span className="font-mono text-[11px] text-navy-muted tabular-nums">
                              {marks} marks
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-border-subtle overflow-hidden">
                            <div
                              className="h-full rounded-full bg-navy"
                              style={{ width: `${(marks / maxMarks) * 100}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {yearTrend.length > 0 && (
                <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                  <h2 className="font-editorial text-lg font-semibold text-navy">
                    Historical Trend by Year
                  </h2>
                  <div className="flex items-end gap-4 h-36 pt-4 overflow-x-auto">
                    {yearTrend.map((point) => (
                      <div key={point.year} className="flex flex-col items-center gap-1.5 min-w-[60px]">
                        <span className="font-mono text-[11px] text-navy tabular-nums">
                          {point.totalQuestions}q
                        </span>
                        <div
                          className="w-10 rounded-t-md bg-teal"
                          style={{ height: `${Math.max(12, (point.totalQuestions / maxTrend) * 84)}px` }}
                        />
                        <span className="font-mono text-[11px] text-slate-meta">{point.year}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-editorial text-lg font-semibold text-navy">
                    Repeated Question Groups ({repeatedGroups.length})
                  </h2>
                  {activeGroup !== null && (
                    <button
                      type="button"
                      onClick={() => setActiveGroup(null)}
                      className="text-xs font-medium text-teal-dark hover:underline"
                    >
                      Show all groups
                    </button>
                  )}
                </div>
                {repeatedGroups.length === 0 ? (
                  <p className="text-xs text-slate-meta">
                    No repeated clusters met similarity threshold {thresholdRaw}.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {repeatedGroups.map((g) => (
                      <button
                        key={g.group}
                        type="button"
                        onClick={() => setActiveGroup(activeGroup === g.group ? null : g.group)}
                        className={`rounded-lg border px-3 py-1.5 text-xs ${
                          activeGroup === g.group
                            ? 'border-teal bg-teal-soft font-semibold text-teal-dark'
                            : 'border-border-subtle bg-canvas text-navy-muted hover:bg-subtle'
                        }`}
                      >
                        Group #{g.group} · {g.questions.length} similar (max sim{' '}
                        {g.similarityMax.toFixed(2)})
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                <h2 className="font-editorial text-lg font-semibold text-navy">
                  Extracted Questions ({data.questions.length})
                </h2>
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1 thin-scroll">
                  {data.questions
                    .filter((q) => activeGroup === null || q.group === activeGroup)
                    .map((q, idx) => (
                      <article
                        key={`${q.document_id}-${q.page}-${q.number}-${idx}`}
                        className="rounded-xl border border-border-subtle bg-canvas/60 p-3.5 space-y-1.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                            <span className="font-semibold text-navy">Q{q.number}</span>
                            <span className="text-slate-meta">
                              doc #{q.document_id}, p.{q.page}
                            </span>
                            <span className="text-slate-meta">{q.year ?? 'Year unknown'}</span>
                            <span className="text-slate-meta">
                              {q.marks !== null ? `${q.marks} marks` : 'Marks unknown'}
                            </span>
                            <span className="text-slate-meta">group #{q.group}</span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              q.topic
                                ? 'bg-teal-soft text-teal-dark border border-teal-border'
                                : 'bg-subtle text-slate-meta'
                            }`}
                          >
                            {q.topic ?? 'Unmatched'}
                          </span>
                        </div>
                        <p className="text-navy leading-relaxed">{q.text}</p>
                      </article>
                    ))}
                </div>
              </section>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
