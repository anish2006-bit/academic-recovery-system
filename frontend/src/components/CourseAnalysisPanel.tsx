import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  GitBranch,
  Link2,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import {
  ApiError,
  autoPlanCourse,
  compareCourseSources,
  reanalyseCourse,
} from '../lib/api';
import { formatMinuteWindow } from '../lib/format';
import {
  AiAvailability,
  CourseAnalysisReport,
  CourseView,
  DocumentView,
  OptimizerAlgorithm,
  PlanChangeResponse,
  SearchMode,
  SourceComparisonResult,
} from '../types/api';
import { ErrorAlert } from './ErrorAlert';

interface CourseAnalysisPanelProps {
  course: CourseView;
  studentId: string;
  documents: DocumentView[];
  aiStatus: AiAvailability | null;
  onRefreshWorkspace?: () => Promise<void>;
  onPlanGenerated?: (change: PlanChangeResponse) => Promise<void>;
  onOpenDocumentPages?: (docId: number) => void;
  onOpenReader?: () => void;
  onOpenRevision?: () => void;
}

export function CourseAnalysisPanel({
  course,
  studentId,
  documents,
  aiStatus,
  onRefreshWorkspace,
  onPlanGenerated,
  onOpenDocumentPages,
  onOpenReader,
  onOpenRevision,
}: CourseAnalysisPanelProps) {
  const effectiveStudent = studentId.trim() || 'student-1';
  const docNameById = new Map(documents.map((d) => [d.id, d.source]));
  const [linkFilter, setLinkFilter] = useState<'all' | 'assignment' | 'notes' | 'exam'>('all');

  // Reanalyse state
  const [limitRaw, setLimitRaw] = useState('16');
  const [selectedEdges, setSelectedEdges] = useState<string[]>([]);
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [analysisError, setAnalysisError] = useState<ApiError | string | null>(null);
  const [report, setReport] = useState<CourseAnalysisReport | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Auto-plan state
  const [availableMinutesRaw, setAvailableMinutesRaw] = useState('120');
  const [breakMinutesRaw, setBreakMinutesRaw] = useState('5');
  const [revisionMinutesRaw, setRevisionMinutesRaw] = useState('15');
  const [algorithm, setAlgorithm] = useState<OptimizerAlgorithm>('marginal');
  const [isPlanning, setIsPlanning] = useState(false);
  const [planError, setPlanError] = useState<ApiError | string | null>(null);
  const [autoPlan, setAutoPlan] = useState<PlanChangeResponse | null>(null);

  // Source comparison state
  const [compareQuery, setCompareQuery] = useState('');
  const [compareMode, setCompareMode] = useState<SearchMode>(
    aiStatus?.dense ? 'hybrid' : 'bm25',
  );
  const [compareK, setCompareK] = useState('5');
  const [isComparing, setIsComparing] = useState(false);
  const [compareError, setCompareError] = useState<ApiError | string | null>(null);
  const [comparison, setComparison] = useState<SourceComparisonResult | null>(null);

  const edgeKey = (parent: string, child: string) => `${parent}=>${child}`;

  const acceptedPairs = (): [string, string][] => {
    if (!report) return [];
    const selected = new Set(selectedEdges);
    return report.suggestions
      .filter((s) => selected.has(edgeKey(s.parent, s.child)))
      .map((s) => [s.parent, s.child]);
  };

  const handleAnalyse = async (saveTopics: boolean) => {
    setIsAnalysing(true);
    setAnalysisError(null);
    setSaveNotice(null);
    try {
      const limit = Math.min(40, Math.max(1, Math.round(Number(limitRaw) || 16)));
      const result = await reanalyseCourse(course.id, {
        student: effectiveStudent,
        limit,
        save_topics: saveTopics,
        accept: saveTopics ? acceptedPairs() : [],
      });
      setReport(result);
      if (!saveTopics) {
        setSelectedEdges([]);
      } else {
        setSelectedEdges([]);
        setSaveNotice(
          `Saved ${result.graph.nodes.length} topic(s) and ${result.graph.edges.length} prerequisite edge(s) to the course graph.`,
        );
        if (onRefreshWorkspace) await onRefreshWorkspace();
      }
    } catch (err) {
      setAnalysisError(err instanceof ApiError ? err : 'Course analysis failed.');
    } finally {
      setIsAnalysing(false);
    }
  };

  const handleAutoPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPlanning(true);
    setPlanError(null);
    try {
      const availableMinutes = Math.min(1440, Math.max(15, Math.round(Number(availableMinutesRaw) || 120)));
      const breakMinutes = Math.min(120, Math.max(0, Math.round(Number(breakMinutesRaw) || 0)));
      const revisionMinutes = Math.min(1440, Math.max(0, Math.round(Number(revisionMinutesRaw) || 0)));
      const limit = Math.min(40, Math.max(1, Math.round(Number(limitRaw) || 16)));
      const change = await autoPlanCourse(course.id, {
        student: effectiveStudent,
        limit,
        save_topics: false,
        accept: acceptedPairs(),
        available_minutes: availableMinutes,
        break_minutes: breakMinutes,
        revision_minutes: revisionMinutes,
        algorithm,
      });
      setAutoPlan(change);
      if (onPlanGenerated) await onPlanGenerated(change);
    } catch (err) {
      setPlanError(err instanceof ApiError ? err : 'Auto-planning failed.');
    } finally {
      setIsPlanning(false);
    }
  };

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = compareQuery.trim();
    if (!q) return;
    setIsComparing(true);
    setCompareError(null);
    try {
      const res = await compareCourseSources(course.id, {
        text: q,
        mode: compareMode,
        k: Math.min(50, Math.max(1, Math.round(Number(compareK) || 5))),
      });
      setComparison(res);
    } catch (err) {
      setCompareError(err instanceof ApiError ? err : 'Source comparison failed.');
    } finally {
      setIsComparing(false);
    }
  };

  const usableChecks = report ? report.checks.filter((c) => c.usable).length : 0;
  const flaggedList = report ? report.checks.filter((c) => !c.usable) : [];
  const flaggedChecks = flaggedList.length;
  const filteredConnections = report
    ? report.connections.filter((m) => linkFilter === 'all' || m.right.kind === linkFilter)
    : [];

  return (
    <div className="space-y-5">
      {/* 1. Course Reanalysis */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-editorial text-lg font-semibold text-navy flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-teal" />
              Automatic Course Analysis
            </h2>
            <p className="text-xs text-slate-meta">
              Discover key concepts, inspect scanned page readability, review evidence-backed
              prerequisite suggestions, and match assignments to past exam questions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 text-navy-muted">
              <span>Limit</span>
              <input
                type="number"
                min={1}
                max={40}
                value={limitRaw}
                onChange={(e) => setLimitRaw(e.target.value)}
                aria-label="Concept discovery limit"
                className="w-16 rounded-lg border border-border-subtle bg-canvas px-2 py-1 font-mono text-xs text-navy"
              />
            </label>
            <button
              type="button"
              disabled={isAnalysing}
              onClick={() => void handleAnalyse(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 font-semibold text-canvas hover:bg-navy-soft disabled:opacity-60"
            >
              {isAnalysing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Run Analysis
            </button>
            {report && (
              <button
                type="button"
                disabled={isAnalysing}
                onClick={() => void handleAnalyse(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-3 py-1.5 font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
              >
                Save Topics{selectedEdges.length > 0 ? ` & ${selectedEdges.length} Edge(s)` : ''}
              </button>
            )}
          </div>
        </div>

        {analysisError && (
          <ErrorAlert error={analysisError} onDismiss={() => setAnalysisError(null)} />
        )}

        {saveNotice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-border bg-emerald-soft px-3.5 py-2.5 text-xs text-emerald-text">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{saveNotice}</span>
          </div>
        )}

        {!report ? (
          <div className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-8 text-center text-xs text-slate-meta">
            Click <strong>Run Analysis</strong> to inspect readable pages, discovered concepts,
            prerequisite suggestions, and assignment-to-PYQ connections for{' '}
            <strong>{course.name}</strong>.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 font-mono text-[11px]">
              <span className="rounded-full border border-teal-border bg-teal-soft px-2.5 py-0.5 font-semibold text-teal-dark">
                method: {report.method}
              </span>
              <span className="rounded-full border border-emerald-border bg-emerald-soft px-2.5 py-0.5 text-emerald-text">
                usable pages: {usableChecks}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 ${
                  flaggedChecks > 0
                    ? 'border-amber-border bg-amber-soft text-amber-text'
                    : 'border-border-subtle bg-canvas text-navy-muted'
                }`}
              >
                flagged pages: {flaggedChecks}
              </span>
              <span className="rounded-full border border-border-subtle bg-canvas px-2.5 py-0.5 text-navy-muted">
                concepts: {report.concepts.length}
              </span>
              <span className="rounded-full border border-border-subtle bg-canvas px-2.5 py-0.5 text-navy-muted">
                suggestions: {report.suggestions.length}
              </span>
              <span className="rounded-full border border-border-subtle bg-canvas px-2.5 py-0.5 text-navy-muted">
                cross-links: {report.connections.length}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Discovered concepts */}
              <div className="rounded-xl border border-border-subtle bg-canvas/60 p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-navy-muted">
                  Discovered Concepts ({report.concepts.length})
                </h3>
                {report.concepts.length === 0 ? (
                  <p className="text-xs text-slate-meta">
                    No concepts discovered from currently usable pages.
                  </p>
                ) : (
                  <ul className="space-y-1.5 max-h-60 overflow-y-auto pr-1 thin-scroll text-xs">
                    {report.concepts.map((c) => (
                      <li
                        key={c.name}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-navy">{c.name}</span>
                          {c.aliases.length > 0 && (
                            <span className="ml-1.5 text-[11px] text-slate-meta">
                              ({c.aliases.slice(0, 3).join(', ')})
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-teal-dark tabular-nums">
                          {c.score.toFixed(1)} · {c.evidence.length} ref
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Prerequisite suggestions */}
              <div className="rounded-xl border border-border-subtle bg-canvas/60 p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-navy-muted flex items-center gap-1.5">
                  <GitBranch className="h-3.5 w-3.5 text-teal" />
                  Prerequisite Suggestions ({report.suggestions.length})
                </h3>
                {report.suggestions.length === 0 ? (
                  <p className="text-xs text-slate-meta">
                    No explicit prerequisite sentences were detected in readable course text.
                  </p>
                ) : (
                  <ul className="space-y-2 max-h-60 overflow-y-auto pr-1 thin-scroll text-xs">
                    {report.suggestions.map((s) => {
                      const key = edgeKey(s.parent, s.child);
                      const checked = selectedEdges.includes(key);
                      const sourceLabel =
                        docNameById.get(s.source.document_id) ?? `doc #${s.source.document_id}`;
                      return (
                        <li
                          key={key}
                          className="rounded-lg border border-border-subtle bg-surface p-2.5 space-y-1"
                        >
                          <label className="flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedEdges((prev) =>
                                  e.target.checked
                                    ? [...prev, key]
                                    : prev.filter((item) => item !== key),
                                )
                              }
                              className="mt-0.5 accent-teal"
                            />
                            <span className="min-w-0 flex-1 space-y-0.5">
                              <span className="block font-medium text-navy">
                                {s.parent} → {s.child}{' '}
                                <span className="font-mono text-[10px] text-teal-dark">
                                  ({Math.round(s.confidence * 100)}%)
                                </span>
                              </span>
                              <span className="block text-[11px] text-slate-meta">
                                {sourceLabel} p.{s.source.page}: {s.explanation}
                              </span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            {/* OCR Quality & Flagged Pages */}
            {flaggedList.length > 0 && (
              <div className="rounded-xl border border-amber-border bg-amber-soft/35 p-4 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-text flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      OCR Quality Flags ({flaggedList.length} page{flaggedList.length === 1 ? '' : 's'})
                    </h3>
                    <p className="text-[11px] text-amber-text/90">
                      These pages were excluded from search and topic discovery because the extracted
                      text looked incomplete or damaged. Stored originals are never overwritten; you
                      can inspect a page, retry local OCR in the Page Reader, or draft equation
                      corrections in the local formula scratchpad.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {onOpenReader && (
                      <button
                        type="button"
                        onClick={onOpenReader}
                        className="rounded-lg border border-amber-border bg-surface px-2.5 py-1 font-medium text-navy hover:border-teal"
                      >
                        Retry in Page Reader
                      </button>
                    )}
                    {onOpenRevision && (
                      <button
                        type="button"
                        onClick={onOpenRevision}
                        className="rounded-lg border border-amber-border bg-surface px-2.5 py-1 font-medium text-navy hover:border-teal"
                      >
                        Formula Scratchpad
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-48 overflow-y-auto pr-1 thin-scroll text-xs">
                  {flaggedList.slice(0, 36).map((check) => {
                    const docLabel =
                      docNameById.get(check.document_id) ?? `Document #${check.document_id}`;
                    return (
                      <div
                        key={`${check.document_id}-${check.page}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-amber-border/70 bg-surface px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <span className="block font-medium text-navy truncate">
                            {docLabel} · p.{check.page}
                          </span>
                          <span className="block text-[10px] text-slate-meta truncate">
                            {check.reason} (score {check.score.toFixed(2)})
                          </span>
                        </div>
                        {onOpenDocumentPages && (
                          <button
                            type="button"
                            onClick={() => onOpenDocumentPages(check.document_id)}
                            className="shrink-0 rounded border border-border-subtle bg-canvas px-2 py-0.5 text-[10px] font-medium text-navy hover:border-teal"
                          >
                            Preview
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                {flaggedList.length > 36 && (
                  <p className="text-[11px] text-amber-text">
                    Showing the first 36 of {flaggedList.length} flagged pages.
                  </p>
                )}
              </div>
            )}

            {/* Cross-source assignment/PYQ links */}
            <div className="rounded-xl border border-border-subtle bg-canvas/60 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-navy-muted flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5 text-teal" />
                  Assignment &amp; PYQ Connections ({filteredConnections.length})
                </h3>
                <div className="flex flex-wrap gap-1 text-[11px]">
                  {(['all', 'assignment', 'notes', 'exam'] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setLinkFilter(key)}
                      className={`rounded-md px-2 py-0.5 font-medium capitalize ${
                        linkFilter === key
                          ? 'bg-navy text-canvas'
                          : 'bg-surface border border-border-subtle text-navy-muted hover:text-navy'
                      }`}
                    >
                      {key === 'all' ? 'All' : key === 'exam' ? 'Exams' : key === 'assignment' ? 'Assignments' : 'Notes'}
                    </button>
                  ))}
                </div>
              </div>
              {filteredConnections.length === 0 ? (
                <p className="text-xs text-slate-meta">
                  No matching connections in this category met the similarity threshold.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 max-h-72 overflow-y-auto pr-1 thin-scroll text-xs">
                  {filteredConnections.slice(0, 40).map((m, idx) => {
                    const leftName =
                      docNameById.get(m.left.document_id) ?? `Document #${m.left.document_id}`;
                    const rightName =
                      docNameById.get(m.right.document_id) ?? `Document #${m.right.document_id}`;
                    return (
                      <article
                        key={`${m.left.document_id}-${m.question}-${m.right.document_id}-${idx}`}
                        className="rounded-xl border border-border-subtle bg-surface p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-navy font-semibold truncate">
                              {leftName}{' '}
                              <span className="font-mono text-[11px] text-teal-dark">
                                Q{m.question} · p.{m.left.page}
                              </span>
                            </p>
                            <p className="text-[11px] text-navy-muted truncate">
                              ↔ <span className="font-medium text-navy">{rightName}</span>{' '}
                              <span className="capitalize">({m.right.kind})</span> ·{' '}
                              {m.other_question ? `Q${m.other_question} · ` : ''}p.{m.right.page}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full border border-teal-border bg-teal-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-teal-dark tabular-nums">
                            {Math.round(m.score * 100)}%
                          </span>
                        </div>
                        {m.shared.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {m.shared.slice(0, 6).map((term) => (
                              <span
                                key={term}
                                className="rounded-md bg-subtle px-1.5 py-0.5 text-[10px] text-navy-muted"
                              >
                                {term}
                              </span>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 2. Auto-Plan */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-navy flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-teal" />
            Auto-Generate Study Plan
          </h2>
          <p className="text-xs text-slate-meta">
            Build and save a personalised study plan using your discovered concepts and past exam
            weights.
          </p>
        </div>

        <form onSubmit={(e) => void handleAutoPlan(e)} className="flex flex-wrap items-end gap-3 text-xs">
          <label className="space-y-1 text-navy-muted">
            <span className="block font-semibold">Available min</span>
            <input
              type="number"
              min={15}
              max={1440}
              step={15}
              value={availableMinutesRaw}
              onChange={(e) => setAvailableMinutesRaw(e.target.value)}
              className="w-24 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-navy"
            />
          </label>
          <label className="space-y-1 text-navy-muted">
            <span className="block font-semibold">Break min</span>
            <input
              type="number"
              min={0}
              max={120}
              value={breakMinutesRaw}
              onChange={(e) => setBreakMinutesRaw(e.target.value)}
              className="w-20 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-navy"
            />
          </label>
          <label className="space-y-1 text-navy-muted">
            <span className="block font-semibold">Revision min</span>
            <input
              type="number"
              min={0}
              max={1440}
              value={revisionMinutesRaw}
              onChange={(e) => setRevisionMinutesRaw(e.target.value)}
              className="w-24 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-navy"
            />
          </label>
          <label className="space-y-1 text-navy-muted">
            <span className="block font-semibold">Algorithm</span>
            <select
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value as OptimizerAlgorithm)}
              className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-navy"
            >
              <option value="marginal">Marginal</option>
              <option value="dp">DP</option>
              <option value="priority">Priority</option>
              <option value="equal">Equal</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={isPlanning}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-4 py-1.5 font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
          >
            {isPlanning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Generate Auto-Plan
          </button>
        </form>

        {planError && <ErrorAlert error={planError} onDismiss={() => setPlanError(null)} />}

        {autoPlan && (
          <div className="rounded-xl border border-emerald-border bg-emerald-soft/45 p-3.5 space-y-2 text-xs">
            <p className="font-semibold text-emerald-text">
              Saved plan #{autoPlan.plan_id} · {autoPlan.after.length} session(s) · utility{' '}
              {autoPlan.allocation.utility.toFixed(2)} · unused {autoPlan.allocation.unused}m
            </p>
            {autoPlan.after.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {autoPlan.after.map((slot) => (
                  <span
                    key={slot.id}
                    className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 font-mono text-[11px] text-navy"
                  >
                    {formatMinuteWindow(slot.start, slot.minutes)} · {slot.topic}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Compare Sources */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-navy flex items-center gap-2">
            <Search className="h-4 w-4 text-teal" />
            Compare Across Source Types
          </h2>
          <p className="text-xs text-slate-meta">
            Check how a concept appears across exams, assignments, notes, transcripts, and syllabus.
          </p>
        </div>

        <form onSubmit={(e) => void handleCompare(e)} className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            maxLength={1500}
            value={compareQuery}
            onChange={(e) => setCompareQuery(e.target.value)}
            placeholder="e.g. Compare perturbation theory in exams and assignments"
            aria-label="Query for source comparison"
            className="flex-1 min-w-[220px] rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-navy focus:border-teal focus:bg-surface"
          />
          <select
            value={compareMode}
            onChange={(e) => setCompareMode(e.target.value as SearchMode)}
            aria-label="Source comparison search mode"
            className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-2 text-navy"
          >
            <option value="bm25">Keyword (exact)</option>
            <option value="dense">Meaning-based</option>
            <option value="hybrid">Hybrid (recommended)</option>
          </select>
          <input
            type="number"
            min={1}
            max={50}
            value={compareK}
            onChange={(e) => setCompareK(e.target.value)}
            aria-label="Top k matches"
            className="w-14 rounded-lg border border-border-subtle bg-canvas px-2 py-2 font-mono text-navy"
          />
          <button
            type="submit"
            disabled={isComparing || !compareQuery.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 font-semibold text-canvas hover:bg-navy-soft disabled:opacity-50"
          >
            {isComparing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Compare
          </button>
        </form>

        {compareError && (
          <ErrorAlert error={compareError} onDismiss={() => setCompareError(null)} />
        )}

        {comparison && (
          <div className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${
                  comparison.status === 'supported'
                    ? 'border-emerald-border bg-emerald-soft text-emerald-text'
                    : 'border-amber-border bg-amber-soft text-amber-text'
                }`}
              >
                {comparison.status === 'supported' ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <AlertTriangle className="h-3 w-3" />
                )}
                status: {comparison.status}
              </span>
              {comparison.missing.length > 0 && (
                <span className="text-amber-text">
                  missing: {comparison.missing.join(', ')}
                </span>
              )}
            </div>
            {comparison.hits.length === 0 ? (
              <p className="text-slate-meta">No supporting excerpts met the comparison threshold.</p>
            ) : (
              <div className="space-y-2">
                {comparison.hits.map((hit, idx) => (
                  <article
                    key={`${hit.document_id}-${hit.page}-${hit.start}-${idx}`}
                    className="rounded-xl border border-border-subtle bg-canvas/70 p-3 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="font-semibold text-navy">
                        {hit.source} · p.{hit.page}
                      </span>
                      <span className="text-slate-meta">score {hit.score.toFixed(3)}</span>
                    </div>
                    <p className="text-navy-muted leading-relaxed">{hit.text}</p>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
