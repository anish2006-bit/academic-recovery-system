import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Clock,
  FileText,
  GitBranch,
  Plus,
  Target,
} from 'lucide-react';
import { useState } from 'react';
import { formatDuration, formatMinuteWindow } from '../lib/format';
import {
  ActiveTab,
  CourseView,
  DocumentView,
  GraphResponse,
  MasteryProfile,
  PlanChangeResponse,
} from '../types/api';

interface DashboardViewProps {
  courses: CourseView[];
  activeCourse: CourseView | null;
  documents: DocumentView[];
  graph: GraphResponse | null;
  mastery: MasteryProfile | null;
  activePlan: PlanChangeResponse | null;
  availableMinutes: number;
  examDate: string;
  onExamDateChange: (dateStr: string) => void;
  onSelectCourse: (id: number) => void;
  onCreateCourse: (name: string) => Promise<void>;
  onNavigate: (tab: ActiveTab) => void;
}

function daysUntilExam(isoDate: string): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T09:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function DashboardView({
  courses,
  activeCourse,
  documents,
  graph,
  mastery,
  activePlan,
  availableMinutes,
  examDate,
  onExamDateChange,
  onSelectCourse,
  onCreateCourse,
  onNavigate,
}: DashboardViewProps) {
  const [newCourseName, setNewCourseName] = useState('');
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCourseName.trim();
    if (!trimmed) return;
    setCreating(true);
    try {
      await onCreateCourse(trimmed);
      setNewCourseName('');
    } finally {
      setCreating(false);
    }
  };

  const daysLeft = daysUntilExam(examDate);
  const topicNames = graph?.nodes.map((n) => n.name) ?? [];
  const masteryEntries = mastery ? Object.entries(mastery.topics) : [];
  const masteredCount = masteryEntries.filter(([, est]) => est.bkt >= 0.8).length;
  const weakTopics = masteryEntries
    .filter(([, est]) => est.weak)
    .sort((a, b) => a[1].bkt - b[1].bkt);

  const pendingSessions = activePlan?.after.filter((e) => e.status === 'pending') ?? [];
  const completedSessions = activePlan?.completed ?? [];
  const nextSession = pendingSessions[0] ?? null;
  const progressTotal = pendingSessions.length + completedSessions.length;
  const progressPct =
    progressTotal > 0 ? Math.round((completedSessions.length / progressTotal) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Top Hero Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-2xl bg-navy p-6 text-canvas shadow-[var(--shadow-hero)] lg:col-span-7 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#9BF0EA]">
              {activeCourse ? activeCourse.name : 'Student Dashboard'}
            </p>
            {nextSession ? (
              <>
                <h1 className="font-editorial text-3xl font-semibold tracking-tight leading-tight">
                  Next: {nextSession.topic}
                </h1>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                  <span className="rounded-lg bg-canvas/12 px-2.5 py-1">
                    {formatMinuteWindow(nextSession.start, nextSession.minutes)}
                  </span>
                  <span className="rounded-lg bg-teal px-2.5 py-1 font-semibold">
                    {nextSession.minutes} min
                  </span>
                  <span className="text-canvas/75">Plan #{activePlan?.plan_id}</span>
                </div>
              </>
            ) : (
              <>
                <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight">
                  {activeCourse
                    ? 'No Active Study Plan Yet'
                    : 'Create or Select a Course to Begin'}
                </h1>
                <p className="text-sm text-canvas/75 max-w-xl leading-relaxed">
                  {activeCourse
                    ? 'Add topics in Knowledge Graph, record diagnostic outcomes, then run the optimizer in Study Planner to generate a persistent schedule.'
                    : 'Courses persist locally in SQLite on port 8001, keeping documents, prerequisite graphs, PYQ counts, mastery history, and recovery revisions organized together.'}
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-canvas/15">
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-3.5 py-2 text-xs font-semibold text-canvas hover:bg-teal-dark"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              {nextSession ? 'Open Active Plan' : 'Open Study Planner'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-canvas/12 px-3.5 py-2 text-xs font-semibold text-canvas hover:bg-canvas/20"
            >
              <FileText className="h-3.5 w-3.5" />
              Upload PDFs
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mastery')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-canvas/12 px-3.5 py-2 text-xs font-semibold text-canvas hover:bg-canvas/20"
            >
              <Target className="h-3.5 w-3.5" />
              Log Diagnostic
            </button>
          </div>
        </div>

        {/* Countdown & Time Budget */}
        <div className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] lg:col-span-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-teal-dark">
                Exam Countdown
              </span>
              <p className="mt-1 font-mono text-3xl font-semibold text-navy tabular-nums">
                {daysLeft === null
                  ? '—'
                  : daysLeft < 0
                    ? `${Math.abs(daysLeft)}d past`
                    : `${daysLeft}d`}
              </p>
              <p className="text-[11px] text-slate-meta">
                Local reminder only (not stored on backend yet)
              </p>
            </div>
            <input
              type="date"
              aria-label="Exam date reminder"
              value={examDate}
              onChange={(e) => onExamDateChange(e.target.value)}
              className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs text-navy focus:border-teal focus:bg-surface"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="flex items-center gap-1 text-[11px] font-medium text-slate-meta">
                <Clock className="h-3 w-3 text-teal" />
                Preparation Window
              </span>
              <p className="mt-1 font-mono text-lg font-semibold text-navy tabular-nums">
                {formatDuration(activePlan ? activePlan.remaining : availableMinutes)}
              </p>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="block text-[11px] font-medium text-slate-meta">
                Session Progress
              </span>
              <p className="mt-1 font-mono text-lg font-semibold text-navy tabular-nums">
                {progressTotal > 0 ? `${progressPct}%` : '—'}
              </p>
            </div>
          </div>

          {progressTotal > 0 && (
            <div className="space-y-1">
              <div className="h-2 w-full rounded-full bg-border-subtle overflow-hidden">
                <div
                  className="h-full rounded-full bg-teal transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-meta font-mono tabular-nums">
                {completedSessions.length} completed · {pendingSessions.length} pending
              </p>
            </div>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('documents')}
          className="rounded-xl border border-border-subtle bg-surface p-4 text-left shadow-xs hover:border-border-strong"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-meta">
            Documents
          </span>
          <p className="mt-1 font-mono text-2xl font-semibold text-navy tabular-nums">
            {documents.length}
          </p>
          <p className="text-xs text-slate-meta mt-0.5">
            {documents.filter((d) => d.kind === 'exam').length} exam papers
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('graph')}
          className="rounded-xl border border-border-subtle bg-surface p-4 text-left shadow-xs hover:border-border-strong"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-meta">
            Graph Topics
          </span>
          <p className="mt-1 font-mono text-2xl font-semibold text-navy tabular-nums">
            {topicNames.length}
          </p>
          <p className="text-xs text-slate-meta mt-0.5">
            {graph?.edges.length ?? 0} prerequisite edges
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('mastery')}
          className="rounded-xl border border-border-subtle bg-surface p-4 text-left shadow-xs hover:border-border-strong"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-meta">
            Assessed Mastered
          </span>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-text tabular-nums">
            {masteredCount}
            <span className="text-sm font-normal text-slate-meta">/{topicNames.length}</span>
          </p>
          <p className="text-xs text-slate-meta mt-0.5">BKT ≥ 80% threshold</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('mastery')}
          className="rounded-xl border border-border-subtle bg-surface p-4 text-left shadow-xs hover:border-border-strong"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-meta">
            Weak Topics
          </span>
          <p
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              weakTopics.length > 0 ? 'text-amber-text' : 'text-navy'
            }`}
          >
            {weakTopics.length}
          </p>
          <p className="text-xs text-slate-meta mt-0.5">
            {mastery?.history.length ?? 0} recorded attempts
          </p>
        </button>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Upcoming sessions + Weak topic recommendations */}
        <div className="space-y-5 lg:col-span-7">
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-lg font-semibold text-navy">
                Upcoming Study Sessions
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-dark hover:underline"
              >
                Manage plan <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {pendingSessions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-6 text-center text-xs text-slate-meta">
                No pending sessions for this course. Run the optimizer in Study Planner to create one.
              </p>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {pendingSessions.slice(0, 5).map((entry, idx) => (
                  <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-subtle font-mono text-[11px] font-semibold text-navy">
                        {idx + 1}
                      </span>
                      <span className="text-sm font-medium text-navy truncate">{entry.topic}</span>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-navy-muted tabular-nums">
                      {formatMinuteWindow(entry.start, entry.minutes)} ({entry.minutes}m)
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-lg font-semibold text-navy">
                Weak-Topic Recommendations
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('mastery')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-dark hover:underline"
              >
                Assess mastery <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {weakTopics.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-6 text-center text-xs text-slate-meta">
                {masteryEntries.length === 0
                  ? 'No diagnostic assessments recorded yet. Unassessed topics are absent until you log an attempt.'
                  : 'No assessed topics are currently flagged weak by the backend model.'}
              </p>
            ) : (
              <div className="space-y-2">
                {weakTopics.map(([topicName, est]) => (
                  <div
                    key={topicName}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-border/80 bg-amber-soft/40 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="h-4 w-4 text-amber-text shrink-0" />
                      <span className="text-sm font-semibold text-navy truncate">{topicName}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-navy-muted">
                      <span>BKT {(est.bkt * 100).toFixed(0)}%</span>
                      <span>
                        {est.correct}/{est.correct + est.incorrect} right
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Course Management + Mastery Overview */}
        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
            <h2 className="font-editorial text-lg font-semibold text-navy">Courses</h2>
            {courses.length === 0 ? (
              <p className="text-xs text-slate-meta">
                No courses in SQLite yet. Create your first course below.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {courses.map((course) => {
                  const selected = course.id === activeCourse?.id;
                  return (
                    <li key={course.id}>
                      <button
                        type="button"
                        onClick={() => onSelectCourse(course.id)}
                        className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2 text-left text-sm transition-colors ${
                          selected
                            ? 'border-teal bg-teal-soft font-semibold text-navy'
                            : 'border-border-subtle bg-canvas text-navy-muted hover:bg-subtle hover:text-navy'
                        }`}
                      >
                        <span className="truncate">{course.name}</span>
                        <span className="font-mono text-[11px] text-slate-meta">#{course.id}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <form onSubmit={(e) => void handleCreate(e)} className="flex gap-2 pt-2 border-t border-border-subtle">
              <input
                type="text"
                maxLength={100}
                placeholder="New course name"
                value={newCourseName}
                onChange={(e) => setNewCourseName(e.target.value)}
                className="flex-1 min-w-0 rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-navy focus:border-teal focus:bg-surface"
              />
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-canvas hover:bg-navy-soft disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-lg font-semibold text-navy">
                Topic Mastery Snapshot
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('graph')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-dark hover:underline"
              >
                <GitBranch className="h-3.5 w-3.5" /> Graph
              </button>
            </div>

            {topicNames.length === 0 ? (
              <p className="text-xs text-slate-meta">
                No topics configured for this course yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {topicNames.slice(0, 6).map((name) => {
                  const est = mastery?.topics[name];
                  const pct = est ? Math.round(est.bkt * 100) : null;
                  return (
                    <div key={name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-navy truncate pr-2">{name}</span>
                        <span className="font-mono text-[11px] text-navy-muted tabular-nums">
                          {pct === null ? 'Unassessed' : `${pct}%`}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-border-subtle overflow-hidden">
                        {pct !== null && (
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: pct >= 80 ? '#047857' : est?.weak ? '#b45309' : '#0d7c7b',
                            }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
