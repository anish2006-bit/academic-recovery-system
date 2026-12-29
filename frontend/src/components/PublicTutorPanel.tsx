import { AlertTriangle, Eye, EyeOff, Globe, Loader2, Send, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { ApiError, runPublicTutor } from '../lib/api';
import { AiAnswerItem, AiTutorTask, PublicTutorResult } from '../types/api';
import { ErrorAlert } from './ErrorAlert';
import { MathText } from './MathText';

export const TASK_CATEGORY_META: Record<
  AiTutorTask,
  { group: 'Explanation' | 'Quiz' | 'Flashcards' | 'Mathematics & corrections'; label: string }
> = {
  beginner: { group: 'Explanation', label: 'Beginner explanation' },
  detailed: { group: 'Explanation', label: 'Detailed explanation' },
  concepts: { group: 'Explanation', label: 'Key concepts' },
  doubt: { group: 'Explanation', label: 'Resolve doubt' },
  summary: { group: 'Explanation', label: 'Summary' },
  practice: { group: 'Quiz', label: 'Practice quiz (concealed answer)' },
  diagnostic: { group: 'Quiz', label: 'Diagnostic quiz (concealed answer)' },
  flashcards: { group: 'Flashcards', label: 'Flashcards (reveal on demand)' },
  formulas: { group: 'Mathematics & corrections', label: 'Formulas' },
  derivation: { group: 'Mathematics & corrections', label: 'Step-by-step derivation' },
  numerical: { group: 'Mathematics & corrections', label: 'Numerical problem' },
  mistake: { group: 'Mathematics & corrections', label: 'Mistake check & correction' },
};

const TASK_OPTIONS = Object.keys(TASK_CATEGORY_META) as AiTutorTask[];

function PublicItemCard({
  item,
  index,
  isQuizOrCard,
}: {
  item: AiAnswerItem;
  index: number;
  isQuizOrCard: boolean;
}) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="rounded-xl border border-border-subtle bg-surface p-3.5 space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-meta">
        <span>Item {index + 1}</span>
        <span>sources: {item.sources.join(', ')}</span>
      </div>

      <div className="leading-relaxed text-navy whitespace-pre-wrap">
        <MathText text={item.content} />
      </div>

      {item.answer && (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-teal-border bg-teal-soft px-2.5 py-1 text-[11px] font-medium text-teal-dark"
          >
            {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            {revealed
              ? 'Hide answer'
              : isQuizOrCard
                ? 'Reveal answer'
                : 'Show solution / correction'}
          </button>
          {revealed && (
            <div className="rounded-lg border border-emerald-border bg-emerald-soft/50 p-2.5 text-navy whitespace-pre-wrap">
              <MathText text={item.answer} />
            </div>
          )}
        </div>
      )}

      {(item.quotes ?? []).length > 0 && (
        <div className="space-y-1 border-t border-border-subtle pt-2">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-meta">
            Quotes checked against submitted passage
          </span>
          {(item.quotes ?? []).map((quote, qi) => (
            <blockquote
              key={qi}
              className="rounded border-l-2 border-teal bg-canvas px-2.5 py-1 text-[11px] text-navy-muted whitespace-pre-wrap"
            >
              &ldquo;{quote}&rdquo;
            </blockquote>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Isolated public-exercise form for POST /api/ai/public-tutor.
 * Never prefills from courses, documents, or chat history, and resets
 * consent_public_gemini to false after every submission.
 */
export function PublicTutorPanel() {
  const [question, setQuestion] = useState('');
  const [publicPassage, setPublicPassage] = useState('');
  const [task, setTask] = useState<AiTutorTask>('beginner');
  const [consentPublicGemini, setConsentPublicGemini] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);
  const [result, setResult] = useState<PublicTutorResult | null>(null);
  const [submittedTask, setSubmittedTask] = useState<AiTutorTask>('beginner');

  const trimmedQuestion = question.trim();
  const trimmedPassage = publicPassage.trim();
  const questionValid = trimmedQuestion.length >= 1 && question.length <= 500;
  const passageValid = trimmedPassage.length >= 8 && publicPassage.length <= 1600;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!questionValid) {
      setError('Enter a question between 1 and 500 characters (non-whitespace).');
      return;
    }
    if (!passageValid) {
      setError('Enter a public passage between 8 and 1600 characters.');
      return;
    }

    const consentSnapshot = consentPublicGemini;
    setIsSubmitting(true);
    try {
      const response = await runPublicTutor({
        question: question.trim(),
        public_passage: publicPassage.trim(),
        task,
        consent_public_gemini: consentSnapshot,
      });
      setSubmittedTask(task);
      setResult(response);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Public tutor request failed.');
    } finally {
      // Explicit opt-in applies to a single request only
      setConsentPublicGemini(false);
      setIsSubmitting(false);
    }
  };

  const resultMeta = TASK_CATEGORY_META[submittedTask];
  const isQuizOrCard = resultMeta.group === 'Quiz' || resultMeta.group === 'Flashcards';

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-border bg-amber-soft/55 p-4 text-xs text-amber-text space-y-1.5">
        <div className="flex items-center gap-2 font-semibold">
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Public-only Gemini exercise (separate from your course files)</span>
        </div>
        <p className="leading-relaxed">
          Fields below are never prefilled from your uploaded PDFs, account profile, or chat
          history. When you check consent and submit, <strong>Google Gemini receives both the
          exact question and public passage</strong> (if enabled on the server with{' '}
          <span className="font-mono">ALLOW_CLOUD=1</span> and{' '}
          <span className="font-mono">AI_PROVIDER=gemini</span>). Do not paste private coursework,
          names, or credentials. Consent resets unchecked after every submission, and failed
          requests are never retried in the cloud automatically.
        </p>
      </div>

      {error && <ErrorAlert error={error} onDismiss={() => setError(null)} />}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-navy-muted">
            <span className="font-semibold">Task mode</span>
            <select
              value={task}
              onChange={(e) => setTask(e.target.value as AiTutorTask)}
              className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-navy"
            >
              {TASK_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {TASK_CATEGORY_META[t].group}: {TASK_CATEGORY_META[t].label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end pb-1">
            <span className="rounded-full border border-teal-border bg-teal-soft px-2.5 py-1 text-[11px] font-medium text-teal-dark">
              UI mode: {TASK_CATEGORY_META[task].group}
            </span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label htmlFor="public-tutor-question" className="font-semibold text-navy-muted">
              Question (1–500 characters)
            </label>
            <span
              className={`font-mono text-[10px] tabular-nums ${
                question.length > 500 ? 'text-crimson-text' : 'text-slate-meta'
              }`}
            >
              {question.length}/500
            </span>
          </div>
          <input
            id="public-tutor-question"
            type="text"
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Derive the work-energy theorem from Newton's second law"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-navy focus:border-teal focus:bg-surface"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label htmlFor="public-tutor-passage" className="font-semibold text-navy-muted">
              Public passage (8–1600 characters)
            </label>
            <span
              className={`font-mono text-[10px] tabular-nums ${
                publicPassage.length > 1600 ? 'text-crimson-text' : 'text-slate-meta'
              }`}
            >
              {publicPassage.length}/1600
            </span>
          </div>
          <textarea
            id="public-tutor-passage"
            rows={4}
            maxLength={1600}
            value={publicPassage}
            onChange={(e) => setPublicPassage(e.target.value)}
            placeholder="Paste a short public textbook paragraph or problem statement (no private notes)…"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs leading-relaxed text-navy focus:border-teal focus:bg-surface"
          />
        </div>

        {(trimmedQuestion || trimmedPassage) && (
          <div className="rounded-xl border border-border-subtle bg-canvas/80 p-3 space-y-1.5">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-meta">
              Exact outbound payload preview
            </span>
            <p className="text-[11px] text-navy">
              <strong>question:</strong>{' '}
              <span className="font-mono whitespace-pre-wrap break-words">
                {trimmedQuestion || '(empty)'}
              </span>
            </p>
            <p className="text-[11px] text-navy">
              <strong>public_passage:</strong>{' '}
              <span className="font-mono whitespace-pre-wrap break-words">
                {trimmedPassage || '(empty)'}
              </span>
            </p>
          </div>
        )}

        <label className="flex items-start gap-2.5 rounded-xl border border-border-strong bg-surface p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={consentPublicGemini}
            onChange={(e) => setConsentPublicGemini(e.target.checked)}
            className="mt-0.5 accent-teal"
          />
          <span className="leading-relaxed text-navy">
            I confirm this question and passage are public and consent to sending both fields to
            Google Gemini for this single request (<span className="font-mono">consent_public_gemini</span>).
            Leave unchecked to stay offline / receive local fallback or excerpt only.
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isSubmitting || !questionValid || !passageValid}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal px-4 py-2 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : consentPublicGemini ? (
              <Globe className="h-3.5 w-3.5" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {consentPublicGemini ? 'Send Public Exercise to Gemini' : 'Submit Without Cloud Consent'}
          </button>
          <span className="text-[11px] text-slate-meta">
            Consent automatically resets unchecked after submit.
          </span>
        </div>
      </form>

      {result && (
        <div className="rounded-xl border border-border-subtle bg-canvas/70 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-navy">
                Public Exercise Result · {resultMeta.group}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                  result.status === 'generated'
                    ? 'border-emerald-border bg-emerald-soft text-emerald-text'
                    : 'border-amber-border bg-amber-soft text-amber-text'
                }`}
              >
                status: {result.status}
              </span>
            </div>
            {result.tokens !== null && result.tokens !== undefined && (
              <span className="font-mono text-[10px] text-slate-meta">{result.tokens} tokens</span>
            )}
          </div>

          {result.status !== 'generated' && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-border bg-amber-soft/50 px-3 py-2 text-[11px] text-amber-text">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                Only <span className="font-mono">status: generated</span> indicates a Gemini model
                response. This request returned <span className="font-mono">{result.status}</span>{' '}
                (offline, unconsented, rate-limited, or server-gated fallback). No automatic cloud
                retry was performed.
              </span>
            </div>
          )}

          {resultMeta.group === 'Mathematics & corrections' && (
            <p className="text-[11px] text-slate-meta">
              Always verify derived equations, signs, and numerical calculations independently.
            </p>
          )}

          {(result.items ?? []).length > 0 ? (
            <div className="space-y-2.5">
              {(result.items ?? []).map((item, idx) => (
                <PublicItemCard
                  key={`${submittedTask}-${idx}`}
                  item={item}
                  index={idx}
                  isQuizOrCard={isQuizOrCard}
                />
              ))}
            </div>
          ) : (
            <p className="text-slate-meta">No generated items returned; submitted excerpt shown below.</p>
          )}

          <div className="border-t border-border-subtle pt-2.5 space-y-1">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-meta">
              Submitted Passage Excerpt
            </span>
            <blockquote className="rounded-lg border-l-2 border-teal bg-surface px-3 py-2 text-[11px] text-navy-muted whitespace-pre-wrap">
              {result.excerpt}
            </blockquote>
          </div>
        </div>
      )}
    </div>
  );
}
