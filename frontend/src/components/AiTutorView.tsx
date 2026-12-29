import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Workflow,
} from 'lucide-react';
import { useState } from 'react';
import {
  ApiError,
  askCourseDocuments,
  runCourseWorkflow,
  tutorCourseTopic,
} from '../lib/api';
import {
  AiAnswer,
  AiAnswerItem,
  AiAvailability,
  AiTeaching,
  AiTutorTask,
  AiTurn,
  AiWorkflowIntent,
  AiWorkflowOutcome,
  CourseView,
  GraphResponse,
  SearchMode,
} from '../types/api';
import { ErrorAlert } from './ErrorAlert';
import { MathText } from './MathText';
import { PublicTutorPanel, TASK_CATEGORY_META } from './PublicTutorPanel';

interface AiTutorViewProps {
  course: CourseView | null;
  studentId: string;
  graph: GraphResponse | null;
  aiStatus: AiAvailability | null;
  onRefreshAiStatus: () => Promise<void>;
}

const TUTOR_TASKS: AiTutorTask[] = [
  'beginner',
  'detailed',
  'derivation',
  'numerical',
  'formulas',
  'summary',
  'flashcards',
  'practice',
  'diagnostic',
  'mistake',
  'doubt',
  'concepts',
];

function ItemQuotes({ item, sources }: { item: AiAnswerItem; sources: AiAnswer['sources'] }) {
  const quotes = item.quotes ?? [];
  if (quotes.length === 0) return null;
  return (
    <div className="space-y-1 border-t border-border-subtle pt-2">
      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-meta">
        Verified Provenance Quotes (does not verify factual accuracy)
      </span>
      {quotes.map((quote, qi) => {
        const refNum = item.sources[qi];
        const src = refNum ? sources[refNum - 1] : undefined;
        return (
          <blockquote
            key={qi}
            className="rounded border-l-2 border-teal bg-canvas px-2.5 py-1.5 text-[11px] text-navy-muted whitespace-pre-wrap"
          >
            &ldquo;{quote}&rdquo;
            {src && (
              <span className="ml-1.5 font-mono text-[10px] text-teal-dark">
                [{refNum}] {src.source} p.{src.page}
              </span>
            )}
          </blockquote>
        );
      })}
    </div>
  );
}

const RESPONSE_STATUS_META: Record<
  AiAnswer['status'],
  { label: string; badgeClass: string; note?: string }
> = {
  generated: {
    label: 'Local AI generated',
    badgeClass: 'border-emerald-border bg-emerald-soft text-emerald-text',
  },
  extractive: {
    label: 'Extractive fallback (no AI model)',
    badgeClass: 'border-amber-border bg-amber-soft text-amber-text',
    note: 'No local AI model is active. Showing direct excerpts and simple fill-in-the-blank prompts from your course files instead.',
  },
  unavailable: {
    label: 'Provider unavailable',
    badgeClass: 'border-border-strong bg-subtle text-navy-muted',
    note: 'The configured AI provider is offline or unavailable. Relevant course excerpts are shown verbatim below.',
  },
  rate_limited: {
    label: 'Provider busy',
    badgeClass: 'border-amber-border bg-amber-soft text-amber-text',
    note: 'The AI provider is temporarily rate-limited. Wait briefly before trying again.',
  },
  insufficient: {
    label: 'No matching excerpts',
    badgeClass: 'border-border-subtle bg-subtle text-slate-meta',
    note: 'No course excerpts matched this question closely enough to answer safely.',
  },
  invalid_response: {
    label: 'Draft rejected (citation check failed)',
    badgeClass: 'border-crimson-border bg-crimson-soft text-crimson-text',
    note: 'Generated items were rejected because quote/citation validation failed. Retained source excerpts are shown verbatim below.',
  },
  test: {
    label: 'Test mode output',
    badgeClass: 'border-amber-border bg-amber-soft text-amber-text',
    note: 'Generated using the offline test fixture.',
  },
};

function FlashcardDeck({ answer }: { answer: AiAnswer }) {
  const cards = answer.items ?? [];
  const [index, setIndex] = useState(0);
  const [showBack, setShowBack] = useState(false);

  if (cards.length === 0) return null;
  const safeIndex = Math.min(index, cards.length - 1);
  const card = cards[safeIndex];

  return (
    <div className="rounded-xl border border-teal-border bg-surface p-5 space-y-3">
      {answer.status === 'extractive' && (
        <p className="rounded-lg border border-amber-border bg-amber-soft/55 px-3 py-1.5 text-[11px] text-amber-text">
          Fill-in-the-blank fallback (not AI-generated). Verify prompts and math tokens against your
          source notes.
        </p>
      )}
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-teal-dark">
          Flashcard {safeIndex + 1} / {cards.length}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => {
              setIndex((i) => Math.max(0, i - 1));
              setShowBack(false);
            }}
            aria-label="Previous flashcard"
            className="rounded border border-border-subtle bg-canvas p-1 text-navy disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={safeIndex >= cards.length - 1}
            onClick={() => {
              setIndex((i) => Math.min(cards.length - 1, i + 1));
              setShowBack(false);
            }}
            aria-label="Next flashcard"
            className="rounded border border-border-subtle bg-canvas p-1 text-navy disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border-subtle bg-canvas p-4 min-h-[96px] space-y-2">
        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-meta">
          Prompt
        </span>
        <p className="text-sm font-medium text-navy whitespace-pre-wrap">
          <MathText text={card.content} />
        </p>
      </div>

      {card.answer && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowBack((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-border bg-teal-soft px-3 py-1.5 text-xs font-semibold text-teal-dark"
          >
            {showBack ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showBack ? 'Hide Answer' : 'Reveal Answer'}
          </button>
          {showBack && (
            <div className="rounded-xl border border-emerald-border bg-emerald-soft/60 p-4 text-xs text-navy whitespace-pre-wrap">
              <MathText text={card.answer} />
            </div>
          )}
        </div>
      )}

      <ItemQuotes item={card} sources={answer.sources} />
    </div>
  );
}

function AnswerCard({
  answer,
  title,
  flashcardMode = false,
}: {
  answer: AiAnswer;
  title?: string;
  flashcardMode?: boolean;
}) {
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const useDeck = flashcardMode && (answer.items ?? []).length > 0;
  const statusMeta = RESPONSE_STATUS_META[answer.status] ?? {
    label: answer.status,
    badgeClass: 'border-teal-border bg-teal-soft text-teal-dark',
  };

  return (
    <div className="rounded-xl border border-border-subtle bg-canvas/70 p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-navy">{title ?? 'Grounded Response'}</span>
        <div className="flex items-center gap-2 text-[10px]">
          <span
            className={`rounded-full border px-2 py-0.5 font-semibold ${statusMeta.badgeClass}`}
          >
            {statusMeta.label}
          </span>
          {answer.tokens !== null && answer.tokens !== undefined && (
            <span className="font-mono text-slate-meta">{answer.tokens} tokens</span>
          )}
        </div>
      </div>

      {statusMeta.note && !useDeck && (
        <p
          className={`rounded border px-2.5 py-1.5 text-[11px] ${
            answer.status === 'invalid_response'
              ? 'border-crimson-border bg-crimson-soft/70 text-crimson-text'
              : answer.status === 'unavailable' || answer.status === 'insufficient'
                ? 'border-border-subtle bg-surface text-slate-meta'
                : 'border-amber-border bg-amber-soft/60 text-amber-text'
          }`}
        >
          {statusMeta.note}
        </p>
      )}

      {useDeck ? (
        <FlashcardDeck answer={answer} />
      ) : (answer.items ?? []).length === 0 ? (
        <p className="text-slate-meta">
          {answer.status === 'insufficient'
            ? 'Try broader keywords or check that the relevant notes are indexed.'
            : answer.status === 'unavailable'
              ? 'Use a local model to generate answers, or read the matched excerpts below.'
              : 'No structured items returned.'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {(answer.items ?? []).map((item, idx) => {
            const isOpen = Boolean(revealed[idx]);
            return (
              <div
                key={idx}
                className="rounded-lg border border-border-subtle bg-surface p-3 space-y-2"
              >
                <p className="text-xs leading-relaxed text-navy whitespace-pre-wrap">
                  <MathText text={item.content} />
                </p>
                {item.answer && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setRevealed((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                      className="inline-flex items-center gap-1 rounded border border-teal-border bg-teal-soft px-2 py-0.5 text-[11px] font-medium text-teal-dark"
                    >
                      {isOpen ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      {isOpen ? 'Hide answer' : 'Reveal answer'}
                    </button>
                    {isOpen && (
                      <div className="mt-1.5 rounded bg-canvas p-2 text-xs text-navy whitespace-pre-wrap border border-border-subtle">
                        <MathText text={item.answer} />
                      </div>
                    )}
                  </div>
                )}
                <ItemQuotes item={item} sources={answer.sources} />
                <p className="font-mono text-[10px] text-slate-meta">
                  Citations:{' '}
                  {item.sources
                    .map((s) => {
                      const src = answer.sources[s - 1];
                      return src
                        ? `[${s}] ${src.source} (doc #${src.document_id}, p.${src.page})`
                        : `[${s}]`;
                    })
                    .join(' · ')}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {answer.sources.length > 0 && (
        <div className="border-t border-border-subtle pt-2.5 space-y-1.5">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-meta">
            Source Excerpts ({answer.sources.length})
          </span>
          {answer.sources.map((src, idx) => (
            <blockquote
              key={`${src.document_id}-${src.page}-${src.start}-${idx}`}
              className="rounded-lg border-l-2 border-teal bg-surface px-3 py-2 text-[11px] text-navy-muted"
            >
              <span className="block font-mono text-[10px] font-semibold text-navy mb-0.5">
                [{idx + 1}] {src.source} · doc #{src.document_id}, p.{src.page} (score{' '}
                {src.score.toFixed(3)})
              </span>
              <span className="whitespace-pre-wrap">{src.text}</span>
            </blockquote>
          ))}
        </div>
      )}
    </div>
  );
}

export function AiTutorView({
  course,
  studentId,
  graph,
  aiStatus,
  onRefreshAiStatus,
}: AiTutorViewProps) {
  const [subTab, setSubTab] = useState<'ask' | 'tutor' | 'workflow' | 'public'>('ask');
  const [searchMode, setSearchMode] = useState<SearchMode>(
    aiStatus?.dense ? 'hybrid' : 'bm25',
  );
  const [prompt, setPrompt] = useState('');
  const [history, setHistory] = useState<AiTurn[]>([]);
  const [error, setError] = useState<ApiError | string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const topicNames = graph?.nodes.map((n) => n.name) ?? [];
  const [selectedTopic, setSelectedTopic] = useState('');
  const [task, setTask] = useState<AiTutorTask>('flashcards');
  const [conceptsRaw, setConceptsRaw] = useState('');
  const [waitFlag, setWaitFlag] = useState(true);
  const [step, setStep] = useState(0);
  const [teaching, setTeaching] = useState<AiTeaching | null>(null);

  const [workflowIntent, setWorkflowIntent] = useState<
    'auto' | Exclude<AiWorkflowIntent, 'assess' | 'plan' | 'recover'>
  >('auto');
  const [outcome, setOutcome] = useState<AiWorkflowOutcome | null>(null);

  const effectiveTopic =
    selectedTopic && topicNames.includes(selectedTopic)
      ? selectedTopic
      : topicNames[0] ?? 'General';

  const conceptsList = conceptsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const handleClearHistory = () => {
    setHistory([]);
    setAnswer(null);
    setTeaching(null);
    setOutcome(null);
    setStep(0);
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course || !prompt.trim()) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await askCourseDocuments(course.id, {
        text: prompt.trim(),
        mode: searchMode,
        k: 4,
        history: history.slice(-6),
      });
      setAnswer(result);
      setHistory((prev) => [
        ...prev.slice(-4),
        { role: 'user', text: prompt.trim().slice(0, 800) },
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Ask request failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleTutor = async (nextStepValue = 0) => {
    if (!course || !prompt.trim()) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await tutorCourseTopic(course.id, {
        text: prompt.trim(),
        mode: searchMode,
        k: 4,
        student: studentId.trim() || 'student-1',
        topic: effectiveTopic,
        task,
        concepts: conceptsList,
        step: nextStepValue,
        wait: waitFlag,
        history: history.slice(-6),
      });
      setTeaching(result);
      setStep(nextStepValue);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Tutor request failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course || !prompt.trim()) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await runCourseWorkflow(course.id, {
        lesson: {
          text: prompt.trim(),
          mode: searchMode,
          k: 4,
          student: studentId.trim() || 'student-1',
          topic: effectiveTopic,
          task,
          concepts: conceptsList,
          step,
          wait: waitFlag,
        },
        intent: workflowIntent === 'auto' ? null : workflowIntent,
      });
      setOutcome(result);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Workflow execution failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-editorial text-2xl font-semibold text-navy">
            Grounded AI Tutor &amp; Flashcards
          </h1>
          <p className="text-xs text-slate-meta">
            Validated provenance quotes and hidden recall answers. Quotes confirm source origin,
            not factual or mathematical correctness.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleClearHistory}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-navy-muted hover:text-navy"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Session
          </button>
          <button
            type="button"
            onClick={() => void onRefreshAiStatus()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-navy-muted hover:text-navy"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Check AI Status
          </button>
        </div>
      </div>

      {aiStatus && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-[11px]">
          <span className="font-semibold text-navy-muted">Assistant mode:</span>
          {aiStatus.private_generation ? (
            <span className="rounded-full border border-emerald-border bg-emerald-soft px-2.5 py-0.5 font-semibold text-emerald-text">
              Local AI ({aiStatus.provider})
              {aiStatus.local_available === false ? ' — offline' : ''}
            </span>
          ) : (
            <span className="rounded-full border border-amber-border bg-amber-soft px-2.5 py-0.5 font-semibold text-amber-text">
              {aiStatus.provider === 'disabled'
                ? 'Extractive fallback only (no AI model configured)'
                : `Private AI off (${aiStatus.provider} unavailable for course notes)`}
            </span>
          )}
          <span
            className={`rounded-full px-2 py-0.5 ${
              aiStatus.dense ? 'bg-emerald-soft text-emerald-text' : 'bg-subtle text-slate-meta'
            }`}
          >
            {aiStatus.dense ? 'Smart search ready' : 'Keyword search only'}
          </span>
          {aiStatus.reranker && (
            <span className="rounded-full bg-subtle px-2 py-0.5 text-navy-muted">
              Reranking ready
            </span>
          )}
        </div>
      )}

      {error && <ErrorAlert error={error} onDismiss={() => setError(null)} />}

      {!course && subTab !== 'public' ? (
        <div className="rounded-2xl border border-dashed border-border-strong bg-surface p-10 text-center space-y-3 text-sm text-navy-muted">
          <p>Create or select a course with uploaded documents to use Ask, Tutor, or Workflows.</p>
          <button
            type="button"
            onClick={() => setSubTab('public')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-border bg-teal-soft px-3.5 py-1.5 text-xs font-semibold text-teal-dark"
          >
            <Globe className="h-3.5 w-3.5" />
            Open Public Exercise (Gemini Opt-in)
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap rounded-lg border border-border-subtle bg-canvas p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setSubTab('ask')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                  subTab === 'ask' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" /> Ask Notes
              </button>
              <button
                type="button"
                onClick={() => setSubTab('tutor')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                  subTab === 'tutor' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" /> Tutor &amp; Flashcards
              </button>
              <button
                type="button"
                onClick={() => setSubTab('workflow')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                  subTab === 'workflow' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
                }`}
              >
                <Workflow className="h-3.5 w-3.5" /> Workflow
              </button>
              <button
                type="button"
                onClick={() => setSubTab('public')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                  subTab === 'public' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
                }`}
              >
                <Globe className="h-3.5 w-3.5" /> Public Exercise
              </button>
            </div>

            {subTab !== 'public' && (
              <select
                aria-label="Retrieval mode"
                value={searchMode}
                onChange={(e) => setSearchMode(e.target.value as SearchMode)}
                className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs text-navy"
              >
                <option value="bm25">Keyword (exact)</option>
                <option value="dense">Meaning-based</option>
                <option value="hybrid">Hybrid (recommended)</option>
              </select>
            )}
          </div>

          {subTab === 'public' ? (
            <PublicTutorPanel />
          ) : (
            <>

          {(subTab === 'tutor' || subTab === 'workflow') && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <label className="space-y-1 text-navy-muted">
                <span className="font-semibold">Topic</span>
                {topicNames.length > 0 ? (
                  <select
                    value={effectiveTopic}
                    onChange={(e) => setSelectedTopic(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-navy"
                  >
                    {topicNames.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={selectedTopic}
                    onChange={(e) => setSelectedTopic(e.target.value)}
                    placeholder="General"
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-navy"
                  />
                )}
              </label>

              <label className="space-y-1 text-navy-muted">
                <span className="font-semibold">Tutor task</span>
                <select
                  value={task}
                  onChange={(e) => setTask(e.target.value as AiTutorTask)}
                  className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-navy"
                >
                  {TUTOR_TASKS.map((t) => (
                    <option key={t} value={t}>
                      {TASK_CATEGORY_META[t].label}
                    </option>
                  ))}
                </select>
              </label>

              {subTab === 'workflow' ? (
                <label className="space-y-1 text-navy-muted">
                  <span className="font-semibold">Workflow intent</span>
                  <select
                    value={workflowIntent}
                    onChange={(e) =>
                      setWorkflowIntent(
                        e.target.value as
                          | 'auto'
                          | Exclude<AiWorkflowIntent, 'assess' | 'plan' | 'recover'>,
                      )
                    }
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-navy"
                  >
                    <option value="auto">Auto-infer (review/quiz/tutor)</option>
                    <option value="review">review (weak &amp; unassessed)</option>
                    <option value="quiz">quiz</option>
                    <option value="tutor">tutor</option>
                  </select>
                </label>
              ) : (
                <label className="space-y-1 text-navy-muted">
                  <span className="font-semibold">Concepts (comma-separated)</span>
                  <input
                    type="text"
                    value={conceptsRaw}
                    onChange={(e) => setConceptsRaw(e.target.value)}
                    placeholder="Force, Work"
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-navy"
                  />
                </label>
              )}
            </div>
          )}

          {subTab === 'tutor' && (
            <label className="inline-flex items-center gap-2 text-xs text-navy-muted cursor-pointer">
              <input
                type="checkbox"
                checked={waitFlag}
                onChange={(e) => setWaitFlag(e.target.checked)}
                className="accent-teal"
              />
              <span>Step through concepts one at a time (wait mode)</span>
            </label>
          )}

          <form
            onSubmit={(e) => {
              if (subTab === 'ask') void handleAsk(e);
              else if (subTab === 'tutor') {
                e.preventDefault();
                void handleTutor(0);
              } else void handleWorkflow(e);
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              maxLength={1500}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                subTab === 'ask'
                  ? 'Ask a question grounded in your uploaded PDFs…'
                  : subTab === 'tutor'
                    ? task === 'flashcards'
                      ? 'Topic or concept for recall flashcards…'
                      : 'Enter your question, concept, or attempted solution…'
                    : 'e.g. Review weak topics or Quiz me on Force…'
              }
              className="flex-1 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-navy focus:border-teal focus:bg-surface"
            />
            <button
              type="submit"
              disabled={isLoading || !prompt.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal px-4 py-2 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-50"
            >
              {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {subTab === 'ask'
                ? 'Ask'
                : subTab === 'tutor'
                  ? task === 'flashcards'
                    ? 'Generate Flashcards'
                    : 'Start Lesson'
                  : 'Run Workflow'}
            </button>
          </form>

          {subTab === 'ask' && answer && <AnswerCard answer={answer} />}

          {subTab === 'tutor' && teaching && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex flex-wrap gap-2">
                  <span className="rounded bg-subtle px-2 py-0.5 text-navy">
                    topic: {teaching.topic}
                  </span>
                  <span className="rounded bg-subtle px-2 py-0.5 text-navy">
                    difficulty: {teaching.difficulty}
                  </span>
                  <span className="rounded bg-subtle px-2 py-0.5 text-navy">
                    mastery:{' '}
                    {teaching.mastery !== null ? `${Math.round(teaching.mastery * 100)}%` : 'unassessed'}
                  </span>
                </div>
                {teaching.next_step !== null && (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => void handleTutor(teaching.next_step!)}
                    className="rounded-lg bg-navy px-3 py-1 font-sans text-xs font-semibold text-canvas hover:bg-navy-soft"
                  >
                    Next Step ({teaching.next_step})
                  </button>
                )}
              </div>
              <AnswerCard
                answer={teaching.response}
                title={`${TASK_CATEGORY_META[task].group} · ${TASK_CATEGORY_META[task].label}`}
                flashcardMode={task === 'flashcards'}
              />
            </div>
          )}

          {subTab === 'workflow' && outcome && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                <span className="rounded-full bg-teal-soft border border-teal-border px-2.5 py-0.5 text-teal-dark">
                  intent: {outcome.intent}
                </span>
                <span className="rounded-full bg-subtle px-2.5 py-0.5 text-navy">
                  status: {outcome.status ?? 'done'}
                </span>
                <span className="rounded-full bg-subtle px-2.5 py-0.5 text-navy-muted">
                  engine: {outcome.engine ?? 'python'}
                </span>
              </div>
              {(outcome.log ?? []).length > 0 && (
                <p className="text-[11px] font-mono text-slate-meta">
                  Steps: {outcome.log?.join(' → ')}
                </p>
              )}
              {(outcome.review ?? []).length > 0 && (
                <div className="rounded-xl border border-amber-border bg-amber-soft/45 p-3 text-xs text-navy">
                  <strong>Review queue:</strong> {outcome.review?.join(', ')}
                </div>
              )}
              {(outcome.path ?? []).length > 0 && (
                <div className="rounded-xl border border-teal-border bg-teal-soft/50 p-3 text-xs text-navy">
                  <strong>Path:</strong> {outcome.path?.join(' → ')}
                </div>
              )}
              {outcome.teaching && (
                <AnswerCard
                  answer={outcome.teaching.response}
                  title={`Tutor (${outcome.teaching.topic})`}
                  flashcardMode={task === 'flashcards'}
                />
              )}
            </div>
          )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
