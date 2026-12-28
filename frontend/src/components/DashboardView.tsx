import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  Clock,
  FileText,
  GitBranch,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDuration, formatMinuteWindow } from '../lib/format';
import {
  ActiveTab,
  CoursePatch,
  CourseView,
  DocumentView,
  GraphResponse,
  MasteryProfile,
  PlanChangeResponse,
  SavedPlan,
} from '../types/api';

interface DashboardViewProps {
  courses: CourseView[];
  activeCourse: CourseView | null;
  documents: DocumentView[];
  graph: GraphResponse | null;
  mastery: MasteryProfile | null;
  activePlan: PlanChangeResponse | null;
  savedPlans: SavedPlan[];
  availableMinutes: number;
  onSelectCourse: (id: number) => void;
  onCreateCourse: (name: string) => Promise<void>;
  onUpdateCourse: (id: number, patch: CoursePatch) => Promise<void>;
  onDeleteCourse: (id: number) => Promise<void>;
  onOpenSavedPlan: (plan: SavedPlan) => Promise<void>;
  onApplyDailyBudget: (minutes: number) => void;
  onNavigate: (tab: ActiveTab) => void;
}

function toLocalDatetimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function computeCountdownLabel(iso: string | null | undefined): string {
  if (!iso) return '—';
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return '—';
  const diffMs = target.getTime() - Date.now();
  const absDays = Math.floor(Math.abs(diffMs) / (1000 * 60 * 60 * 24));
  const absHours = Math.floor((Math.abs(diffMs) % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  if (diffMs < 0) return `${absDays}d past`;
  return absDays > 0 ? `${absDays}d ${absHours}h` : `${absHours}h`;
}

export function DashboardView({
  courses,
  activeCourse,
  documents,
  graph,
  mastery,
  activePlan,
  savedPlans,
  availableMinutes,
  onSelectCourse,
  onCreateCourse,
  onUpdateCourse,
  onDeleteCourse,
  onOpenSavedPlan,
  onApplyDailyBudget,
  onNavigate,
}: DashboardViewProps) {
  const [newCourseName, setNewCourseName] = useState('');
  const [creating, setCreating] = useState(false);

  const [examInput, setExamInput] = useState('');
  const [dailyInput, setDailyInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);

  const [editingCourseId, setEditingCourseId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    setExamInput(toLocalDatetimeInput(activeCourse?.exam_at));
    setDailyInput(
      activeCourse?.daily_minutes !== null && activeCourse?.daily_minutes !== undefined
        ? String(activeCourse.daily_minutes)
        : '',
    );
    setSettingsMessage(null);
  }, [activeCourse?.id, activeCourse?.exam_at, activeCourse?.daily_minutes]);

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

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse) return;
    setSavingSettings(true);
    setSettingsMessage(null);
    try {
      const examIso = examInput.trim() ? new Date(examInput).toISOString() : null;
      const dailyVal = dailyInput.trim() ? Number(dailyInput) : null;
      await onUpdateCourse(activeCourse.id, {
        exam_at: examIso,
        daily_minutes: dailyVal,
      });
      setSettingsMessage('Saved to course settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRenameSubmit = async (id: number) => {
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    await onUpdateCourse(id, { name: trimmed });
    setEditingCourseId(null);
    setRenameValue('');
  };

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
                    ? 'Add topics in Knowledge Graph, record diagnostics, and run the optimizer in Study Planner to save a recovery schedule.'
                    : 'Courses persist locally in SQLite on port 8002 with exam dates, daily budgets, documents, prerequisite graphs, PYQ counts, mastery records, and saved plans.'}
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
              Diagnostics
            </button>
          </div>
        </div>

        {/* Persistent Exam Countdown & Daily Study Budget */}
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-5 space-y-3.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-teal-dark">
                Exam Countdown
              </span>
              <p className="mt-1 font-mono text-3xl font-semibold text-navy tabular-nums">
                {computeCountdownLabel(activeCourse?.exam_at)}
              </p>
              <p className="text-[11px] text-slate-meta">
                Persisted on course record via API
              </p>
            </div>
            {progressTotal > 0 && (
              <div className="text-right">
                <span className="text-[11px] font-medium text-slate-meta">Progress</span>
                <p className="font-mono text-xl font-semibold text-teal-dark tabular-nums">
                  {progressPct}%
                </p>
              </div>
            )}
          </div>

          {activeCourse && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block space-y-1 text-[11px] text-navy-muted">
                  <span className="font-semibold">Exam date &amp; time</span>
                  <input
                    type="datetime-local"
                    value={examInput}
                    onChange={(e) => setExamInput(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 text-xs text-navy focus:border-teal focus:bg-surface"
                  />
                </label>
                <label className="block space-y-1 text-[11px] text-navy-muted">
                  <span className="font-semibold">Daily budget (min)</span>
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    value={dailyInput}
                    onChange={(e) => setDailyInput(e.target.value)}
                    placeholder="90"
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-xs text-navy tabular-nums focus:border-teal focus:bg-surface"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-canvas hover:bg-navy-soft disabled:opacity-60"
                >
                  {savingSettings ? 'Saving…' : 'Save Settings'}
                </button>
                {activeCourse.daily_minutes !== null &&
                  activeCourse.daily_minutes !== undefined && (
                    <button
                      type="button"
                      onClick={() => onApplyDailyBudget(activeCourse.daily_minutes!)}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-border bg-teal-soft px-2.5 py-1.5 text-[11px] font-semibold text-teal-dark hover:bg-teal-border/50"
                    >
                      <Clock className="h-3 w-3" />
                      Use {formatDuration(activeCourse.daily_minutes)} in planner
                    </button>
                  )}
                {settingsMessage && (
                  <span className="text-[11px] font-medium text-emerald-text">
                    {settingsMessage}
                  </span>
                )}
              </div>
            </div>
          )}

          {!activeCourse && (
            <p className="text-xs text-slate-meta">
              Current planner window: {formatDuration(availableMinutes)}. Select a course to store
              an exam date and daily budget.
            </p>
          )}
        </form>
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
        <div className="space-y-5 lg:col-span-7">
          {/* Saved Plans */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-lg font-semibold text-navy">
                Saved Study Plans ({savedPlans.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-dark hover:underline"
              >
                New plan <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {savedPlans.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-6 text-center text-xs text-slate-meta">
                No saved plans found for this course and student yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1 thin-scroll">
                {savedPlans.map((saved) => {
                  const isCurrent = saved.plan_id === activePlan?.plan_id;
                  const pendingCount = saved.latest.after.filter((e) => e.status === 'pending').length;
                  return (
                    <div
                      key={saved.plan_id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                        isCurrent
                          ? 'border-teal bg-teal-soft/50'
                          : 'border-border-subtle bg-canvas/60'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-navy">
                            Plan #{saved.plan_id}
                          </span>
                          <span className="rounded-full bg-subtle px-2 py-0.5 font-mono text-[10px] uppercase text-navy-muted">
                            {saved.algorithm}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              saved.status === 'completed'
                                ? 'bg-emerald-soft text-emerald-text'
                                : saved.status === 'active'
                                  ? 'bg-teal-soft text-teal-dark'
                                  : 'bg-amber-soft text-amber-text'
                            }`}
                          >
                            {saved.status}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-slate-meta tabular-nums">
                          {pendingCount} pending · {saved.latest.remaining}m remaining · utility{' '}
                          {saved.latest.allocation.utility.toFixed(2)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onOpenSavedPlan(saved)}
                        className="rounded-lg border border-border-strong bg-surface px-2.5 py-1 text-[11px] font-semibold text-navy hover:bg-subtle"
                      >
                        {isCurrent ? 'Open' : 'Load'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Weak topic recommendations */}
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
                  ? 'No diagnostic assessments recorded yet.'
                  : 'No assessed topics are currently flagged weak.'}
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

        {/* Courses management (rename & delete) + Mastery Snapshot */}
        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
            <h2 className="font-editorial text-lg font-semibold text-navy">Courses</h2>
            {courses.length === 0 ? (
              <p className="text-xs text-slate-meta">
                No courses in SQLite yet. Create your first course below.
              </p>
            ) : (
              <ul className="space-y-2">
                {courses.map((course) => {
                  const selected = course.id === activeCourse?.id;
                  const isEditing = editingCourseId === course.id;
                  const isConfirmingDelete = confirmDeleteId === course.id;
                  return (
                    <li
                      key={course.id}
                      className={`rounded-xl border px-3 py-2 text-xs ${
                        selected
                          ? 'border-teal bg-teal-soft/60'
                          : 'border-border-subtle bg-canvas/70'
                      }`}
                    >
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={100}
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            className="flex-1 min-w-0 rounded border border-teal bg-surface px-2 py-1 text-xs text-navy"
                          />
                          <button
                            type="button"
                            aria-label="Save rename"
                            onClick={() => void handleRenameSubmit(course.id)}
                            className="rounded bg-teal p-1 text-canvas"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel rename"
                            onClick={() => setEditingCourseId(null)}
                            className="rounded bg-subtle p-1 text-navy-muted"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : isConfirmingDelete ? (
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-medium text-crimson-text">
                            Permanently delete &ldquo;{course.name}&rdquo; and all linked data?
                          </p>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                void onDeleteCourse(course.id);
                              }}
                              className="rounded bg-crimson-text px-2.5 py-1 text-[11px] font-semibold text-canvas"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded border border-border-strong bg-surface px-2.5 py-1 text-[11px] text-navy"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectCourse(course.id)}
                            className="flex-1 min-w-0 text-left"
                          >
                            <span className="block text-sm font-semibold text-navy truncate">
                              {course.name}
                            </span>
                            <span className="font-mono text-[10px] text-slate-meta">
                              #{course.id}
                              {course.daily_minutes ? ` · ${course.daily_minutes}m/day` : ''}
                            </span>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label={`Rename ${course.name}`}
                              onClick={() => {
                                setEditingCourseId(course.id);
                                setRenameValue(course.name);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded p-1 text-slate-meta hover:bg-subtle hover:text-navy"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${course.name}`}
                              onClick={() => {
                                setConfirmDeleteId(course.id);
                                setEditingCourseId(null);
                              }}
                              className="rounded p-1 text-slate-meta hover:bg-crimson-soft hover:text-crimson-text"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <form
              onSubmit={(e) => void handleCreate(e)}
              className="flex gap-2 pt-2 border-t border-border-subtle"
            >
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
                              backgroundColor:
                                pct >= 80 ? '#047857' : est?.weak ? '#b45309' : '#0d7c7b',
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
