import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiTutorView } from './components/AiTutorView';
import { AlgorithmCompareView } from './components/AlgorithmCompareView';
import { AlgorithmInfoView } from './components/AlgorithmInfoView';
import { AuthPanel } from './components/AuthPanel';
import { CourseContextBar } from './components/CourseContextBar';
import { CoursePlannerView } from './components/CoursePlannerView';
import { DashboardView } from './components/DashboardView';
import { DocumentLibraryView } from './components/DocumentLibraryView';
import { ErrorAlert } from './components/ErrorAlert';
import { Header } from './components/Header';
import { HeroFocus } from './components/HeroFocus';
import { KnowledgeGraphView } from './components/KnowledgeGraphView';
import { MasteryChart } from './components/MasteryChart';
import { MasteryView } from './components/MasteryView';
import { MissedTimeModal } from './components/MissedTimeModal';
import { PdfReaderView } from './components/PdfReaderView';
import { PlanComparison } from './components/PlanComparison';
import { PlanSessions } from './components/PlanSessions';
import { PrerequisiteMap } from './components/PrerequisiteMap';
import { PyqAnalyticsView } from './components/PyqAnalyticsView';
import { StudyTimeline } from './components/StudyTimeline';
import { TopicEditor } from './components/TopicEditor';
import {
  ApiError,
  checkApiHealth,
  createCourse,
  deleteCourse,
  fetchAiStatus,
  fetchCourseGraph,
  fetchMasteryProfile,
  fetchPlanRevisions,
  listCourseDocuments,
  listCourses,
  listSavedPlans,
  listStudents,
  logoutAccount,
  restoreAccount,
  patchCourse,
  requestStudyPlan,
  setAuthToken,
  setOnUnauthorized,
} from './lib/api';
import {
  buildPlanPayload,
  createClassicalMechanicsDemo,
  createTopicId,
  DEFAULT_AVAILABLE_MINUTES,
  LocalFieldErrors,
} from './lib/demo';
import { syncOptimizerTopics } from './lib/optimizer';
import {
  ActiveTab,
  AiAvailability,
  ApiHealthStatus,
  AuthAccess,
  CoursePatch,
  CourseView,
  DocumentView,
  EditableOptimizerTopic,
  EditableTopic,
  GraphResponse,
  MasteryProfile,
  PdfPage,
  PlanChangeResponse,
  PlanSnapshot,
  SavedPlan,
} from './types/api';

function serializeInputState(availableRaw: string, topics: EditableTopic[]): string {
  return JSON.stringify({
    available: availableRaw.trim(),
    topics: topics.map((t) => ({
      name: t.name.trim(),
      weight: t.weight.trim(),
      mastery: t.masteryPercent.trim(),
      minutes: t.minutes.trim(),
      requires: [...t.requires].sort(),
    })),
  });
}

function formatTimeLabel(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [plannerMode, setPlannerMode] = useState<'course' | 'baseline'>('course');
  const [publicReaderMode, setPublicReaderMode] = useState(false);
  const [healthStatus, setHealthStatus] = useState<ApiHealthStatus>('checking');
  const [globalError, setGlobalError] = useState<ApiError | null>(null);
  const [aiStatus, setAiStatus] = useState<AiAvailability | null>(null);

  // In-memory account session (token is never stored in localStorage/sessionStorage/URLs)
  const [restoring, setRestoring] = useState(true);
  const [accountUsername, setAccountUsername] = useState<string | null>(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);

  // Account-scoped course & student state
  const [courses, setCourses] = useState<CourseView[]>([]);
  const [students, setStudents] = useState<string[]>([]);
  const [activeCourseId, setActiveCourseId] = useState<number | null>(null);
  const [studentId, setStudentId] = useState<string>('');
  const [isCreatingCourse, setIsCreatingCourse] = useState(false);

  const [documents, setDocuments] = useState<DocumentView[]>([]);
  const [courseGraph, setCourseGraph] = useState<GraphResponse | null>(null);
  const [masteryProfile, setMasteryProfile] = useState<MasteryProfile | null>(null);
  const [savedPlans, setSavedPlans] = useState<SavedPlan[]>([]);
  const [activeCoursePlan, setActiveCoursePlan] = useState<PlanChangeResponse | null>(null);
  const [planRevisions, setPlanRevisions] = useState<PlanChangeResponse[]>([]);
  const [optimizerTopics, setOptimizerTopics] = useState<EditableOptimizerTopic[]>([]);
  const [optimizerMinutesRaw, setOptimizerMinutesRaw] = useState('180');

  // Public stateless /api/plan baseline workspace
  const [availableMinutesRaw, setAvailableMinutesRaw] = useState<string>(
    String(DEFAULT_AVAILABLE_MINUTES),
  );
  const [topics, setTopics] = useState<EditableTopic[]>(() => createClassicalMechanicsDemo());
  const [isDemoData, setIsDemoData] = useState(true);
  const [currentSnapshot, setCurrentSnapshot] = useState<PlanSnapshot | null>(null);
  const [previousSnapshot, setPreviousSnapshot] = useState<PlanSnapshot | null>(null);
  const [lastSubmittedSignature, setLastSubmittedSignature] = useState<string | null>(null);
  const [showComparison, setShowComparison] = useState(false);
  const [isPlanning, setIsPlanning] = useState(false);
  const [apiError, setApiError] = useState<ApiError | null>(null);
  const [localErrors, setLocalErrors] = useState<LocalFieldErrors>({ topics: {} });
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [isMissedTimeOpen, setIsMissedTimeOpen] = useState(false);

  // Public stateless /api/pages reader state (in memory only)
  const [pdfPages, setPdfPages] = useState<PdfPage[]>([]);
  const [pdfFileName, setPdfFileName] = useState<string | null>(null);
  const [pdfFileSizeBytes, setPdfFileSizeBytes] = useState<number | null>(null);

  const planAbortRef = useRef<AbortController | null>(null);
  const initialBootRef = useRef(false);

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === activeCourseId) ?? courses[0] ?? null,
    [courses, activeCourseId],
  );

  const clearAccountState = useCallback((notice?: string) => {
    setAuthToken(null);
    setAccountUsername(null);
    setSessionExpiresAt(null);
    setCourses([]);
    setStudents([]);
    setActiveCourseId(null);
    setStudentId('');
    setDocuments([]);
    setCourseGraph(null);
    setMasteryProfile(null);
    setSavedPlans([]);
    setActiveCoursePlan(null);
    setPlanRevisions([]);
    setOptimizerTopics([]);
    setAiStatus(null);
    setGlobalError(null);
    setPdfPages([]);
    setPdfFileName(null);
    setPdfFileSizeBytes(null);
    setSessionEpoch((n) => n + 1);
    setAuthNotice(notice ?? null);
  }, []);

  // Register global 401 handler
  useEffect(() => {
    setOnUnauthorized(() => {
      clearAccountState('Your session expired or was revoked. Please sign in again.');
    });
    return () => setOnUnauthorized(null);
  }, [clearAccountState]);

  // Proactively expire the session when expires_at is reached
  useEffect(() => {
    if (!sessionExpiresAt) return;
    const msRemaining = sessionExpiresAt * 1000 - Date.now();
    if (msRemaining <= 0) {
      clearAccountState('Session expired. Refresh to restore a remembered session or sign in again.');
      return;
    }
    const timer = window.setTimeout(() => {
      clearAccountState('Session expired. Refresh to restore a remembered session or sign in again.');
    }, Math.min(msRemaining, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [sessionExpiresAt, clearAccountState]);

  const refreshAiStatus = useCallback(async () => {
    try {
      const status = await fetchAiStatus(true);
      setAiStatus(status);
    } catch {
      setAiStatus(null);
    }
  }, []);

  const checkHealthOnly = useCallback(async (): Promise<boolean> => {
    setHealthStatus('checking');
    try {
      await checkApiHealth();
      setHealthStatus('online');
      return true;
    } catch (err) {
      setHealthStatus('offline');
      if (err instanceof ApiError) setGlobalError(err);
      return false;
    }
  }, []);

  useEffect(() => {
    if (initialBootRef.current) return;
    initialBootRef.current = true;
    void checkHealthOnly();
  }, [checkHealthOnly]);

  const loadAccountOverview = useCallback(async () => {
    try {
      const [courseList, studentList] = await Promise.all([listCourses(), listStudents()]);
      setCourses(courseList);
      setStudents(studentList);
      setActiveCourseId((prev) => {
        if (prev && courseList.some((c) => c.id === prev)) return prev;
        return courseList[0]?.id ?? null;
      });
      void refreshAiStatus();
    } catch (err) {
      if (err instanceof ApiError && err.kind !== 'unauthorized') {
        setGlobalError(err);
      }
    }
  }, [refreshAiStatus]);

  const handleAuthenticated = useCallback(
    (access: AuthAccess) => {
      setAuthToken(access.access_token);
      setAccountUsername(access.username);
      setSessionExpiresAt(access.expires_at);
      setStudentId(access.username);
      setAuthNotice(null);
      setGlobalError(null);
      setPublicReaderMode(false);
      setSessionEpoch((n) => n + 1);
      setHealthStatus('online');
      void loadAccountOverview();
    },
    [loadAccountOverview],
  );

  const restoreStarted = useRef(false);
  useEffect(() => {
    if (restoreStarted.current) return;
    restoreStarted.current = true;
    void restoreAccount()
      .then((access) => {
        if (access) handleAuthenticated(access);
      })
      .catch(() => setAuthNotice('Could not restore a previous session. Sign in or retry after reconnecting.'))
      .finally(() => setRestoring(false));
  }, [handleAuthenticated]);

  const handleLogout = async () => {
    try {
      await logoutAccount();
      clearAccountState('You have signed out and your session was revoked.');
    } catch {
      clearAccountState('Local session cleared. Revocation was not confirmed. Clear site cookies before leaving this device.');
    }
    setActiveTab('dashboard');
  };

  const loadCourseData = useCallback(async (courseId: number, student: string) => {
    const cleanStudent = student.trim();
    try {
      const [docs, graph, mastery, plans, studentList] = await Promise.all([
        listCourseDocuments(courseId),
        fetchCourseGraph(courseId, { student: cleanStudent || undefined }),
        cleanStudent
          ? fetchMasteryProfile(courseId, cleanStudent)
          : Promise.resolve<MasteryProfile | null>(null),
        cleanStudent
          ? listSavedPlans(courseId, cleanStudent)
          : Promise.resolve<SavedPlan[]>([]),
        listStudents(),
      ]);
      setDocuments(docs);
      setCourseGraph(graph);
      setMasteryProfile(mastery);
      setSavedPlans(plans);
      setStudents(studentList);

      if (plans.length > 0) {
        const newest = plans[0];
        setActiveCoursePlan(newest.latest);
        try {
          const revs = await fetchPlanRevisions(newest.plan_id);
          setPlanRevisions(revs);
        } catch {
          setPlanRevisions([newest.latest]);
        }
      } else {
        setActiveCoursePlan(null);
        setPlanRevisions([]);
      }
    } catch (err) {
      if (err instanceof ApiError && err.kind !== 'unauthorized') {
        setGlobalError(err);
        if (err.kind === 'offline') setHealthStatus('offline');
      }
    }
  }, []);

  useEffect(() => {
    if (!accountUsername || healthStatus !== 'online' || !activeCourse) return;
    void loadCourseData(activeCourse.id, studentId);
  }, [accountUsername, healthStatus, activeCourse, studentId, loadCourseData]);

  // Keep optimizer topics aligned with course graph across Planner and Compare tabs
  useEffect(() => {
    if (!courseGraph) return;
    setOptimizerTopics((prev) => {
      const synced = syncOptimizerTopics(
        courseGraph.nodes,
        prev,
        masteryProfile,
        Number(optimizerMinutesRaw) || 180,
      );
      const unchanged =
        synced.length === prev.length &&
        synced.every(
          (t, i) =>
            t.name === prev[i].name &&
            t.requires.join('|') === prev[i].requires.join('|'),
        );
      return unchanged ? prev : synced;
    });
  }, [courseGraph, masteryProfile, optimizerMinutesRaw]);

  const handleCreateCourse = async (name: string) => {
    setIsCreatingCourse(true);
    setGlobalError(null);
    try {
      const created = await createCourse({ name });
      setCourses((prev) => [...prev, created]);
      setActiveCourseId(created.id);
      setDocuments([]);
      setCourseGraph(null);
      setMasteryProfile(null);
      setSavedPlans([]);
      setActiveCoursePlan(null);
      setPlanRevisions([]);
      setOptimizerTopics([]);
    } catch (err) {
      if (err instanceof ApiError && err.kind !== 'unauthorized') setGlobalError(err);
    } finally {
      setIsCreatingCourse(false);
    }
  };

  const handleUpdateCourse = async (id: number, patch: CoursePatch) => {
    setGlobalError(null);
    try {
      const updated = await patchCourse(id, patch);
      setCourses((prev) => prev.map((c) => (c.id === id ? updated : c)));
    } catch (err) {
      if (err instanceof ApiError && err.kind !== 'unauthorized') setGlobalError(err);
    }
  };

  const handleDeleteCourse = async (id: number) => {
    setGlobalError(null);
    try {
      await deleteCourse(id);
      setCourses((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (activeCourseId === id) {
          setActiveCourseId(next[0]?.id ?? null);
          setDocuments([]);
          setCourseGraph(null);
          setMasteryProfile(null);
          setSavedPlans([]);
          setActiveCoursePlan(null);
          setPlanRevisions([]);
          setOptimizerTopics([]);
        }
        return next;
      });
    } catch (err) {
      if (err instanceof ApiError && err.kind !== 'unauthorized') setGlobalError(err);
    }
  };

  const handleOpenSavedPlan = async (saved: SavedPlan) => {
    setActiveCoursePlan(saved.latest);
    try {
      const revs = await fetchPlanRevisions(saved.plan_id);
      setPlanRevisions(revs);
    } catch {
      setPlanRevisions([saved.latest]);
    }
    setPlannerMode('course');
    setActiveTab('planner');
    window.scrollTo?.({ top: 0 });
  };

  const handleRefreshDocuments = async () => {
    if (!activeCourse) return;
    const docs = await listCourseDocuments(activeCourse.id);
    setDocuments(docs);
  };

  const handleRefreshMasteryAndGraph = async () => {
    if (!activeCourse) return;
    const [mastery, graph, studentList] = await Promise.all([
      studentId.trim()
        ? fetchMasteryProfile(activeCourse.id, studentId.trim())
        : Promise.resolve<MasteryProfile | null>(null),
      fetchCourseGraph(activeCourse.id, { student: studentId.trim() || undefined }),
      listStudents(),
    ]);
    setMasteryProfile(mastery);
    setCourseGraph(graph);
    setStudents(studentList);
  };

  const handlePlanStateChange = async (plan: PlanChangeResponse, revs: PlanChangeResponse[]) => {
    setActiveCoursePlan(plan);
    setPlanRevisions(revs);
    if (activeCourse && studentId.trim()) {
      try {
        const [plans, studentList] = await Promise.all([
          listSavedPlans(activeCourse.id, studentId.trim()),
          listStudents(),
        ]);
        setSavedPlans(plans);
        setStudents(studentList);
      } catch {
        // Keep current displayed revision state
      }
    }
  };

  // --- Public stateless /api/plan baseline actions ---

  const currentSignature = useMemo(
    () => serializeInputState(availableMinutesRaw, topics),
    [availableMinutesRaw, topics],
  );
  const isStalePlan =
    currentSnapshot !== null &&
    lastSubmittedSignature !== null &&
    currentSignature !== lastSubmittedSignature;

  const executePlanRequest = useCallback(
    async (options: {
      availableRaw: string;
      topicList: EditableTopic[];
      label: string;
      preservePrevious: boolean;
      missedMinutes?: number;
    }) => {
      const { payload, errors } = buildPlanPayload(options.availableRaw, options.topicList);
      setLocalErrors(errors);
      if (!payload) return;

      planAbortRef.current?.abort();
      const controller = new AbortController();
      planAbortRef.current = controller;

      setIsPlanning(true);
      setApiError(null);
      try {
        const plan = await requestStudyPlan(payload, controller.signal);
        setHealthStatus('online');
        const newSnapshot: PlanSnapshot = {
          id: `snap-${Date.now().toString(36)}`,
          label: options.label,
          createdAt: formatTimeLabel(new Date()),
          availableMinutes: payload.available_minutes,
          missedMinutes: options.missedMinutes,
          requestTopics: payload.topics,
          plan,
        };
        setCurrentSnapshot((prev) => {
          if (options.preservePrevious && prev) {
            setPreviousSnapshot(prev);
            setShowComparison(true);
          }
          return newSnapshot;
        });
        setLastSubmittedSignature(serializeInputState(options.availableRaw, options.topicList));
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const parsedError =
          err instanceof ApiError
            ? err
            : new ApiError({
                message: 'Unexpected error while requesting study plan.',
                status: null,
                kind: 'server',
                actionHint: 'Check the backend server and try again.',
              });
        setApiError(parsedError);
        if (parsedError.kind === 'offline') setHealthStatus('offline');
      } finally {
        setIsPlanning(false);
      }
    },
    [],
  );

  const handleOpenBaseline = () => {
    setPlannerMode('baseline');
    setPublicReaderMode(false);
    setActiveTab('planner');
    if (!currentSnapshot && healthStatus === 'online') {
      void executePlanRequest({
        availableRaw: availableMinutesRaw,
        topicList: topics,
        label: 'Baseline Demo Plan',
        preservePrevious: false,
      });
    }
  };

  const handleOpenPublicReader = () => {
    setPublicReaderMode(true);
    setActiveTab('documents');
  };

  const handleGeneratePlan = () => {
    void executePlanRequest({
      availableRaw: availableMinutesRaw,
      topicList: topics,
      label: currentSnapshot ? `Updated Plan (${formatTimeLabel(new Date())})` : 'Initial Plan',
      preservePrevious: currentSnapshot !== null,
    });
  };

  const handleConfirmMissedTime = (missedMinutes: number, updatedTopics: EditableTopic[]) => {
    const currentBudget = Math.max(0, Math.round(Number(availableMinutesRaw) || 0));
    const newRemaining = Math.max(0, currentBudget - missedMinutes);
    const newAvailableRaw = String(newRemaining);
    setAvailableMinutesRaw(newAvailableRaw);
    setTopics(updatedTopics);
    setIsDemoData(false);
    setIsMissedTimeOpen(false);
    void executePlanRequest({
      availableRaw: newAvailableRaw,
      topicList: updatedTopics,
      label: missedMinutes > 0 ? `Replanned (−${missedMinutes}m missed)` : 'Replanned',
      preservePrevious: true,
      missedMinutes,
    });
  };

  const handleUpdateTopic = (id: string, patch: Partial<EditableTopic>) => {
    setIsDemoData(false);
    setTopics((prev) => {
      const target = prev.find((t) => t.id === id);
      const oldName = target?.name.trim();
      const newName = patch.name !== undefined ? patch.name.trim() : undefined;
      return prev.map((t) => {
        if (t.id === id) return { ...t, ...patch };
        if (oldName && newName && oldName !== newName && t.requires.includes(oldName)) {
          return { ...t, requires: t.requires.map((r) => (r === oldName ? newName : r)) };
        }
        return t;
      });
    });
    if (localErrors.topics[id]) {
      setLocalErrors((prev) => {
        const nextTopics = { ...prev.topics };
        delete nextTopics[id];
        return { ...prev, topics: nextTopics };
      });
    }
  };

  const handleRemoveTopic = (id: string) => {
    setIsDemoData(false);
    setTopics((prev) => {
      const target = prev.find((t) => t.id === id);
      const removedName = target?.name.trim();
      if (removedName && selectedTopic === removedName) setSelectedTopic(null);
      return prev
        .filter((t) => t.id !== id)
        .map((t) => ({
          ...t,
          requires: removedName ? t.requires.filter((r) => r !== removedName) : t.requires,
        }));
    });
  };

  const handleAddTopic = (newTopic: Omit<EditableTopic, 'id'>) => {
    setIsDemoData(false);
    setTopics((prev) => [...prev, { ...newTopic, id: createTopicId() }]);
  };

  const handleResetDemo = () => {
    const demoTopics = createClassicalMechanicsDemo();
    const demoMinutes = String(DEFAULT_AVAILABLE_MINUTES);
    setTopics(demoTopics);
    setAvailableMinutesRaw(demoMinutes);
    setIsDemoData(true);
    setSelectedTopic(null);
    setLocalErrors({ topics: {} });
    setApiError(null);
    setPreviousSnapshot(null);
    setShowComparison(false);
    void executePlanRequest({
      availableRaw: demoMinutes,
      topicList: demoTopics,
      label: 'Classical Mechanics Demo',
      preservePrevious: false,
    });
  };

  const isPublicBaselineView = activeTab === 'planner' && plannerMode === 'baseline';
  const isPublicReaderView = activeTab === 'documents' && publicReaderMode && !accountUsername;
  const requiresAuth =
    !accountUsername && activeTab !== 'guide' && !isPublicBaselineView && !isPublicReaderView;

  const showContextBar =
    Boolean(accountUsername) && activeTab !== 'guide' && !isPublicBaselineView;

  return (
    <div className="min-h-screen flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-navy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-canvas"
      >
        Skip to main content
      </a>

      <Header
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          if (tab !== 'documents') setPublicReaderMode(false);
          window.scrollTo?.({ top: 0 });
        }}
        healthStatus={healthStatus}
        onRetryHealth={() => {
          void checkHealthOnly().then((ok) => {
            if (ok && accountUsername) void loadAccountOverview();
          });
        }}
        accountUsername={accountUsername}
        sessionExpiresAt={sessionExpiresAt}
        onLogout={() => void handleLogout()}
        courseCount={courses.length}
        documentCount={documents.length}
        topicCount={courseGraph?.nodes.length ?? 0}
      />

      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 lg:px-8 space-y-5">
        {globalError && (
          <ErrorAlert
            error={globalError}
            onRetry={() => {
              void checkHealthOnly().then((ok) => {
                if (ok && accountUsername) void loadAccountOverview();
              });
            }}
            onDismiss={() => setGlobalError(null)}
          />
        )}

        {showContextBar && (
          <CourseContextBar
            courses={courses}
            activeCourseId={activeCourse?.id ?? null}
            studentId={studentId}
            students={students}
            onSelectCourse={(id) => {
              setActiveCourseId(id);
              setOptimizerTopics([]);
            }}
            onStudentIdChange={setStudentId}
            onCreateCourse={handleCreateCourse}
            isCreatingCourse={isCreatingCourse}
          />
        )}

        {requiresAuth && restoring ? (
          <p role="status" className="text-sm text-slate-meta">Checking for a remembered session...</p>
        ) : requiresAuth ? (
          <AuthPanel
            notice={authNotice}
            onAuthenticated={handleAuthenticated}
            onOpenPublicDemo={handleOpenBaseline}
            onOpenLocalReader={handleOpenPublicReader}
          />
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                courses={courses}
                activeCourse={activeCourse}
                documents={documents}
                graph={courseGraph}
                mastery={masteryProfile}
                activePlan={activeCoursePlan}
                savedPlans={savedPlans}
                availableMinutes={Number(optimizerMinutesRaw) || 0}
                onSelectCourse={(id) => {
                  setActiveCourseId(id);
                  setOptimizerTopics([]);
                }}
                onCreateCourse={handleCreateCourse}
                onUpdateCourse={handleUpdateCourse}
                onDeleteCourse={handleDeleteCourse}
                onOpenSavedPlan={handleOpenSavedPlan}
                onApplyDailyBudget={(minutes) => {
                  setOptimizerMinutesRaw(String(minutes));
                  setPlannerMode('course');
                  setActiveTab('planner');
                }}
                onNavigate={(tab) => {
                  if (tab === 'planner') setPlannerMode('course');
                  setActiveTab(tab);
                  window.scrollTo?.({ top: 0 });
                }}
              />
            )}

            {activeTab === 'documents' &&
              (isPublicReaderView ? (
                <div className="space-y-4">
                  <div className="flex justify-between items-center text-xs text-slate-meta">
                    <span>Stateless PDF extractor (<span className="font-mono">POST /api/pages</span> — requires sign-in)</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPublicReaderMode(false);
                        setActiveTab('dashboard');
                      }}
                      className="rounded-lg border border-border-strong bg-surface px-3 py-1 font-medium text-navy"
                    >
                      Sign In for Course Library
                    </button>
                  </div>
                  <PdfReaderView
                    pages={pdfPages}
                    fileName={pdfFileName}
                    fileSizeBytes={pdfFileSizeBytes}
                    existingTopics={topics}
                    onPagesLoaded={(p, name, size) => {
                      setPdfPages(p);
                      setPdfFileName(name);
                      setPdfFileSizeBytes(size);
                    }}
                    onClearDocument={() => {
                      setPdfPages([]);
                      setPdfFileName(null);
                      setPdfFileSizeBytes(null);
                    }}
                    onAddTopicToPlanner={handleAddTopic}
                    onGoToPlanner={handleOpenBaseline}
                  />
                </div>
              ) : (
                <DocumentLibraryView
                  key={sessionEpoch}
                  course={activeCourse}
                  studentId={studentId}
                  documents={documents}
                  graph={courseGraph}
                  aiStatus={aiStatus}
                  onDocumentsChanged={handleRefreshDocuments}
                  onRefreshWorkspace={handleRefreshMasteryAndGraph}
                  onPlanGenerated={async (change) => {
                    const revs = await fetchPlanRevisions(change.plan_id);
                    await handlePlanStateChange(change, revs);
                  }}
                  pages={pdfPages}
                  fileName={pdfFileName}
                  fileSizeBytes={pdfFileSizeBytes}
                  existingTopics={topics}
                  onPagesLoaded={(p, name, size) => {
                    setPdfPages(p);
                    setPdfFileName(name);
                    setPdfFileSizeBytes(size);
                  }}
                  onClearDocument={() => {
                    setPdfPages([]);
                    setPdfFileName(null);
                    setPdfFileSizeBytes(null);
                  }}
                  onAddTopicToPlanner={handleAddTopic}
                  onGoToPlanner={handleOpenBaseline}
                />
              ))}

            {activeTab === 'graph' && (
              <KnowledgeGraphView
                course={activeCourse}
                studentId={studentId}
                graph={courseGraph}
                mastery={masteryProfile}
                documents={documents}
                onGraphUpdated={(next) => setCourseGraph(next)}
                onRefreshGraphAndMastery={handleRefreshMasteryAndGraph}
              />
            )}

            {activeTab === 'pyq' && <PyqAnalyticsView course={activeCourse} documents={documents} />}

            {activeTab === 'mastery' && (
              <MasteryView
                key={sessionEpoch}
                course={activeCourse}
                studentId={studentId}
                graph={courseGraph}
                mastery={masteryProfile}
                onAssessmentSaved={handleRefreshMasteryAndGraph}
              />
            )}

            {activeTab === 'planner' &&
              (plannerMode === 'course' ? (
                <CoursePlannerView
                  course={activeCourse}
                  studentId={studentId}
                  graph={courseGraph}
                  mastery={masteryProfile}
                  availableMinutesRaw={optimizerMinutesRaw}
                  onAvailableMinutesChange={setOptimizerMinutesRaw}
                  activePlan={activeCoursePlan}
                  revisions={planRevisions}
                  onPlanStateChange={(p, r) => void handlePlanStateChange(p, r)}
                  optimizerTopics={optimizerTopics}
                  onOptimizerTopicsChange={setOptimizerTopics}
                  onOpenBaseline={handleOpenBaseline}
                />
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-meta">
                      Sample study planner demo — Classical Mechanics (changes are not saved to a
                      course).
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPlannerMode('course');
                        if (!accountUsername) setActiveTab('dashboard');
                      }}
                      className="rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-navy hover:bg-subtle"
                    >
                      {accountUsername ? 'Back to Course Optimizer' : 'Sign In for Courses'}
                    </button>
                  </div>

                  {apiError && (
                    <ErrorAlert
                      error={apiError}
                      onRetry={handleGeneratePlan}
                      onDismiss={() => setApiError(null)}
                    />
                  )}

                  <HeroFocus
                    availableMinutesRaw={availableMinutesRaw}
                    availableMinutesError={localErrors.availableMinutes}
                    onAvailableMinutesChange={(val) => {
                      setAvailableMinutesRaw(val);
                      if (localErrors.availableMinutes) {
                        setLocalErrors((prev) => ({ ...prev, availableMinutes: undefined }));
                      }
                    }}
                    currentSnapshot={currentSnapshot}
                    activePlan={currentSnapshot?.plan ?? null}
                    isStalePlan={isStalePlan}
                    isLoading={isPlanning}
                    healthStatus={healthStatus}
                    onGeneratePlan={handleGeneratePlan}
                    onOpenMissedTime={() => setIsMissedTimeOpen(true)}
                    onSelectTopic={(name) =>
                      setSelectedTopic((prev) => (prev === name ? null : name))
                    }
                  />

                  {showComparison && previousSnapshot && currentSnapshot && (
                    <PlanComparison
                      previous={previousSnapshot}
                      current={currentSnapshot}
                      onDismiss={() => setShowComparison(false)}
                    />
                  )}

                  {currentSnapshot && (
                    <StudyTimeline
                      plan={currentSnapshot.plan}
                      availableMinutes={currentSnapshot.availableMinutes}
                      topicOrder={currentSnapshot.requestTopics.map((t) => t.name)}
                      selectedTopic={selectedTopic}
                      onSelectTopic={setSelectedTopic}
                    />
                  )}

                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    <div className="lg:col-span-5">
                      <MasteryChart
                        topics={topics}
                        plan={currentSnapshot?.plan ?? null}
                        selectedTopic={selectedTopic}
                        onSelectTopic={setSelectedTopic}
                      />
                    </div>
                    <div className="lg:col-span-7">
                      <PrerequisiteMap
                        topics={topics}
                        plan={currentSnapshot?.plan ?? null}
                        selectedTopic={selectedTopic}
                        onSelectTopic={setSelectedTopic}
                      />
                    </div>
                  </div>

                  {currentSnapshot && (
                    <PlanSessions
                      plan={currentSnapshot.plan}
                      requestTopics={currentSnapshot.requestTopics}
                      selectedTopic={selectedTopic}
                      onSelectTopic={setSelectedTopic}
                    />
                  )}

                  <TopicEditor
                    topics={topics}
                    isDemoData={isDemoData}
                    localErrors={localErrors}
                    selectedTopic={selectedTopic}
                    onSelectTopic={setSelectedTopic}
                    onUpdateTopic={handleUpdateTopic}
                    onRemoveTopic={handleRemoveTopic}
                    onAddTopic={handleAddTopic}
                    onResetDemo={handleResetDemo}
                  />
                </div>
              ))}

            {activeTab === 'compare' && (
              <AlgorithmCompareView
                course={activeCourse}
                studentId={studentId}
                availableMinutesRaw={optimizerMinutesRaw}
                optimizerTopics={optimizerTopics}
                onPlanSaved={async (change) => {
                  const revs = await fetchPlanRevisions(change.plan_id);
                  await handlePlanStateChange(change, revs);
                }}
              />
            )}

            {activeTab === 'tutor' && (
              <AiTutorView
                key={sessionEpoch}
                course={activeCourse}
                studentId={studentId}
                graph={courseGraph}
                aiStatus={aiStatus}
                onRefreshAiStatus={refreshAiStatus}
              />
            )}

            {activeTab === 'guide' && <AlgorithmInfoView aiStatus={aiStatus} />}
          </>
        )}
      </main>

      <footer className="border-t border-border-subtle bg-canvas/80 py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-slate-meta sm:px-6 lg:px-8">
          <span>
            Academic Recovery · Local-first adaptive learning workspace · Cloud Gemini is opt-in
            only for public exercises
          </span>
          <span className="text-[11px] text-slate-meta">Data stays on this computer</span>
        </div>
      </footer>

      <MissedTimeModal
        isOpen={isMissedTimeOpen}
        currentAvailableMinutes={Math.max(0, Math.round(Number(availableMinutesRaw) || 0))}
        topics={topics}
        onClose={() => setIsMissedTimeOpen(false)}
        onConfirmReplan={handleConfirmMissedTime}
      />
    </div>
  );
}
