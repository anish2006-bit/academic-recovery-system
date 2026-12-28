import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlgorithmInfoView } from './components/AlgorithmInfoView';
import { ErrorAlert } from './components/ErrorAlert';
import { Header } from './components/Header';
import { HeroFocus } from './components/HeroFocus';
import { MasteryChart } from './components/MasteryChart';
import { MissedTimeModal } from './components/MissedTimeModal';
import { PdfReaderView } from './components/PdfReaderView';
import { PlanComparison } from './components/PlanComparison';
import { PlanSessions } from './components/PlanSessions';
import { PrerequisiteMap } from './components/PrerequisiteMap';
import { StudyTimeline } from './components/StudyTimeline';
import { TopicEditor } from './components/TopicEditor';
import { ApiError, checkApiHealth, requestStudyPlan } from './lib/api';
import {
  buildPlanPayload,
  createClassicalMechanicsDemo,
  createTopicId,
  DEFAULT_AVAILABLE_MINUTES,
  LocalFieldErrors,
} from './lib/demo';
import { ActiveTab, ApiHealthStatus, EditableTopic, PdfPage, PlanSnapshot } from './types/api';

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
  const [activeTab, setActiveTab] = useState<ActiveTab>('planner');
  const [healthStatus, setHealthStatus] = useState<ApiHealthStatus>('checking');

  // Editable planner state (Classical Mechanics demo)
  const [availableMinutesRaw, setAvailableMinutesRaw] = useState<string>(
    String(DEFAULT_AVAILABLE_MINUTES),
  );
  const [topics, setTopics] = useState<EditableTopic[]>(() => createClassicalMechanicsDemo());
  const [isDemoData, setIsDemoData] = useState(true);

  // Plan response & snapshot history (memory only)
  const [currentSnapshot, setCurrentSnapshot] = useState<PlanSnapshot | null>(null);
  const [previousSnapshot, setPreviousSnapshot] = useState<PlanSnapshot | null>(null);
  const [lastSubmittedSignature, setLastSubmittedSignature] = useState<string | null>(null);
  const [showComparison, setShowComparison] = useState(false);

  // Errors & loading
  const [isPlanning, setIsPlanning] = useState(false);
  const [apiError, setApiError] = useState<ApiError | null>(null);
  const [localErrors, setLocalErrors] = useState<LocalFieldErrors>({ topics: {} });

  // Interactive cross-filtering across timeline, chart, map & schedule
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);

  // Missed-time modal
  const [isMissedTimeOpen, setIsMissedTimeOpen] = useState(false);

  // In-memory PDF reader state (never persisted to storage)
  const [pdfPages, setPdfPages] = useState<PdfPage[]>([]);
  const [pdfFileName, setPdfFileName] = useState<string | null>(null);
  const [pdfFileSizeBytes, setPdfFileSizeBytes] = useState<number | null>(null);

  const planAbortRef = useRef<AbortController | null>(null);
  const initialBootRef = useRef(false);

  const currentSignature = useMemo(
    () => serializeInputState(availableMinutesRaw, topics),
    [availableMinutesRaw, topics],
  );
  const isStalePlan =
    currentSnapshot !== null &&
    lastSubmittedSignature !== null &&
    currentSignature !== lastSubmittedSignature;

  const runHealthCheck = useCallback(async (): Promise<boolean> => {
    setHealthStatus('checking');
    try {
      await checkApiHealth();
      setHealthStatus('online');
      return true;
    } catch {
      setHealthStatus('offline');
      return false;
    }
  }, []);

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
      if (!payload) {
        return;
      }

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
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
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
        if (parsedError.kind === 'offline') {
          setHealthStatus('offline');
        }
      } finally {
        setIsPlanning(false);
      }
    },
    [],
  );

  // Initial health check + first plan request from real backend API
  useEffect(() => {
    if (initialBootRef.current) return;
    initialBootRef.current = true;

    const boot = async () => {
      const online = await runHealthCheck();
      if (online) {
        await executePlanRequest({
          availableRaw: String(DEFAULT_AVAILABLE_MINUTES),
          topicList: topics,
          label: 'Initial Plan',
          preservePrevious: false,
        });
      }
    };
    void boot();
  }, [executePlanRequest, runHealthCheck, topics]);

  const handleGeneratePlan = () => {
    void executePlanRequest({
      availableRaw: availableMinutesRaw,
      topicList: topics,
      label: currentSnapshot ? `Updated Plan (${formatTimeLabel(new Date())})` : 'Initial Plan',
      preservePrevious: currentSnapshot !== null,
    });
  };

  const handleRetryAll = async () => {
    const online = await runHealthCheck();
    if (online && activeTab === 'planner') {
      handleGeneratePlan();
    }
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
        if (t.id === id) {
          return { ...t, ...patch };
        }
        // Keep prerequisite references intact when a topic is renamed cleanly
        if (oldName && newName && oldName !== newName && t.requires.includes(oldName)) {
          return {
            ...t,
            requires: t.requires.map((r) => (r === oldName ? newName : r)),
          };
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
      if (removedName && selectedTopic === removedName) {
        setSelectedTopic(null);
      }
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
    setTopics((prev) => [
      ...prev,
      {
        ...newTopic,
        id: createTopicId(),
      },
    ]);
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

  const handleAvailableMinutesChange = (value: string) => {
    setAvailableMinutesRaw(value);
    if (localErrors.availableMinutes) {
      setLocalErrors((prev) => ({ ...prev, availableMinutes: undefined }));
    }
  };

  const handlePagesLoaded = (pages: PdfPage[], fileName: string, sizeBytes: number) => {
    setPdfPages(pages);
    setPdfFileName(fileName);
    setPdfFileSizeBytes(sizeBytes);
  };

  const handleClearDocument = () => {
    setPdfPages([]);
    setPdfFileName(null);
    setPdfFileSizeBytes(null);
  };

  const parsedCurrentAvailable = Math.max(0, Math.round(Number(availableMinutesRaw) || 0));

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
        onTabChange={setActiveTab}
        healthStatus={healthStatus}
        onRetryHealth={() => void handleRetryAll()}
        onResetDemo={handleResetDemo}
        topicCount={topics.length}
        pdfPageCount={pdfPages.length}
      />

      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {activeTab === 'planner' && (
          <div className="space-y-6 animate-fade-in">
            {/* Offline or API Error Banner */}
            {apiError && (
              <ErrorAlert
                error={apiError}
                onRetry={handleGeneratePlan}
                onDismiss={() => setApiError(null)}
              />
            )}

            {/* Primary Focus: Next Study Block + Remaining Time */}
            <HeroFocus
              availableMinutesRaw={availableMinutesRaw}
              availableMinutesError={localErrors.availableMinutes}
              onAvailableMinutesChange={handleAvailableMinutesChange}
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

            {/* Old vs New Plan Comparison (after replanning) */}
            {showComparison && previousSnapshot && currentSnapshot && (
              <PlanComparison
                previous={previousSnapshot}
                current={currentSnapshot}
                onDismiss={() => setShowComparison(false)}
              />
            )}

            {/* Re-open comparison button if user closed it */}
            {!showComparison && previousSnapshot && currentSnapshot && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowComparison(true)}
                  className="rounded-lg border border-teal-border bg-teal-soft px-3 py-1.5 text-xs font-semibold text-teal-dark hover:bg-teal-border/50"
                >
                  Show Previous vs Current Plan Comparison
                </button>
              </div>
            )}

            {/* Study Window Timeline Ribbon */}
            {currentSnapshot && (
              <StudyTimeline
                plan={currentSnapshot.plan}
                availableMinutes={currentSnapshot.availableMinutes}
                topicOrder={currentSnapshot.requestTopics.map((t) => t.name)}
                selectedTopic={selectedTopic}
                onSelectTopic={setSelectedTopic}
              />
            )}

            {/* Visual Analytics Row: Mastery Readiness + Prerequisite Dependency Layers */}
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

            {/* Ordered Sessions & Explanations + Unfinished/Deferred */}
            {currentSnapshot && (
              <PlanSessions
                plan={currentSnapshot.plan}
                requestTopics={currentSnapshot.requestTopics}
                selectedTopic={selectedTopic}
                onSelectTopic={setSelectedTopic}
              />
            )}

            {/* Editable Classical Mechanics Demo & Topic Management */}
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
        )}

        {activeTab === 'pdf' && (
          <div className="animate-fade-in">
            <PdfReaderView
              pages={pdfPages}
              fileName={pdfFileName}
              fileSizeBytes={pdfFileSizeBytes}
              existingTopics={topics}
              onPagesLoaded={handlePagesLoaded}
              onClearDocument={handleClearDocument}
              onAddTopicToPlanner={handleAddTopic}
              onGoToPlanner={() => setActiveTab('planner')}
            />
          </div>
        )}

        {activeTab === 'guide' && (
          <div className="animate-fade-in">
            <AlgorithmInfoView />
          </div>
        )}
      </main>

      <footer className="border-t border-border-subtle bg-canvas/80 py-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-slate-meta sm:px-6 lg:px-8">
          <span>
            Academic Recovery · Local deterministic study workspace · No external AI or cloud uploads
          </span>
          <span className="font-mono text-[11px]">
            API proxy: /api → http://127.0.0.1:8000
          </span>
        </div>
      </footer>

      <MissedTimeModal
        isOpen={isMissedTimeOpen}
        currentAvailableMinutes={parsedCurrentAvailable}
        topics={topics}
        onClose={() => setIsMissedTimeOpen(false)}
        onConfirmReplan={handleConfirmMissedTime}
      />
    </div>
  );
}
