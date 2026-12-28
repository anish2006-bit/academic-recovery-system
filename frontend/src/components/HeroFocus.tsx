import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  TimerOff,
} from 'lucide-react';
import { formatDuration, formatMinuteWindow, BLOCK_MINUTES } from '../lib/format';
import { ApiHealthStatus, PlanResponse, PlanSnapshot } from '../types/api';

interface HeroFocusProps {
  availableMinutesRaw: string;
  availableMinutesError?: string;
  onAvailableMinutesChange: (value: string) => void;
  currentSnapshot: PlanSnapshot | null;
  activePlan: PlanResponse | null;
  isStalePlan: boolean;
  isLoading: boolean;
  healthStatus: ApiHealthStatus;
  onGeneratePlan: () => void;
  onOpenMissedTime: () => void;
  onSelectTopic?: (topicName: string) => void;
}

const TIME_PRESETS = [30, 60, 90, 120, 185, 240];

export function HeroFocus({
  availableMinutesRaw,
  availableMinutesError,
  onAvailableMinutesChange,
  currentSnapshot,
  activePlan,
  isStalePlan,
  isLoading,
  healthStatus,
  onGeneratePlan,
  onOpenMissedTime,
  onSelectTopic,
}: HeroFocusProps) {
  const nextSession = activePlan?.sessions[0] ?? null;
  const followingSession = activePlan?.sessions[1] ?? null;

  const scheduledMinutes = activePlan
    ? activePlan.sessions.reduce((sum, s) => sum + s.minutes, 0)
    : 0;
  const unusedMinutes = activePlan?.unused_minutes ?? 0;
  const deferredCount = activePlan?.deferred.length ?? 0;

  const parsedBudget = Number(availableMinutesRaw);
  const safeBudget =
    Number.isFinite(parsedBudget) && parsedBudget >= 0 ? Math.min(1440, parsedBudget) : 0;

  const utilizationPct =
    currentSnapshot && currentSnapshot.availableMinutes > 0
      ? Math.round((scheduledMinutes / currentSnapshot.availableMinutes) * 100)
      : 0;

  return (
    <section
      aria-label="Next study block and remaining time"
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      {/* PRIMARY FOCUS: Next Study Block */}
      <div className="relative overflow-hidden rounded-2xl bg-navy p-6 text-canvas shadow-[var(--shadow-hero)] lg:col-span-7 flex flex-col justify-between">
        {/* Subtle decorative teal radial accent */}
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-teal/25 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-bright/40 bg-teal/20 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#9BF0EA]">
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              Next Study Block
            </div>

            <div className="flex items-center gap-2">
              {isStalePlan && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-border/60 bg-amber-soft/15 px-2.5 py-0.5 text-[11px] font-medium text-[#FCD34D]">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  Inputs changed · Replan
                </span>
              )}
              {currentSnapshot && (
                <span className="whitespace-nowrap font-mono text-xs text-canvas/70 tabular-nums">
                  Budget: {currentSnapshot.availableMinutes} min
                </span>
              )}
            </div>
          </div>

          {isLoading && !activePlan ? (
            <div className="flex items-center gap-3 py-8 text-canvas/80">
              <Loader2 className="h-6 w-6 animate-spin text-[#5EEAD4]" />
              <span className="text-sm">Calculating deterministic study plan via backend API…</span>
            </div>
          ) : nextSession ? (
            <div className="space-y-3">
              <div>
                <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-canvas leading-tight">
                  {onSelectTopic ? (
                    <button
                      type="button"
                      onClick={() => onSelectTopic(nextSession.topic)}
                      className="text-left transition-colors hover:text-[#9BF0EA]"
                    >
                      {nextSession.topic}
                    </button>
                  ) : (
                    nextSession.topic
                  )}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-sm">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-canvas/10 px-3 py-1.5 font-mono font-medium text-canvas tabular-nums">
                  <Clock className="h-4 w-4 text-[#5EEAD4]" aria-hidden="true" />
                  {formatMinuteWindow(nextSession.start_minute, nextSession.minutes)}
                </span>
                <span className="inline-flex items-center rounded-lg bg-teal px-3 py-1.5 font-mono text-xs font-semibold text-canvas tabular-nums">
                  {nextSession.minutes} min block
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-canvas/10 px-2.5 py-1.5 text-xs text-canvas/80 tabular-nums">
                  <Layers className="h-3.5 w-3.5 text-[#5EEAD4]" aria-hidden="true" />
                  {activePlan?.sessions.length ?? 0}{' '}
                  {(activePlan?.sessions.length ?? 0) === 1 ? 'block' : 'blocks'} scheduled
                </span>
              </div>

              <p className="max-w-2xl rounded-xl border border-canvas/12 bg-canvas/6 px-3.5 py-2.5 text-sm leading-relaxed text-canvas/88">
                <span className="font-semibold text-[#9BF0EA]">Why first: </span>
                {nextSession.reason}
              </p>
            </div>
          ) : (
            <div className="space-y-2 py-4">
              <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-canvas">
                {activePlan
                  ? safeBudget < BLOCK_MINUTES
                    ? 'Insufficient Time for a 15-Minute Block'
                    : 'No Eligible Study Blocks Remaining'
                  : healthStatus === 'offline'
                    ? 'Waiting for Local Backend API'
                    : 'Ready to Plan Your Study Window'}
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-canvas/75">
                {activePlan
                  ? safeBudget < BLOCK_MINUTES
                    ? `The planner allocates strictly in ${BLOCK_MINUTES}-minute blocks. Increase available minutes to at least ${BLOCK_MINUTES} min to schedule a session.`
                    : 'All topics may already meet the 80% prerequisite threshold, or remaining topics are blocked by unmet prerequisites.'
                  : healthStatus === 'offline'
                    ? 'Start the local FastAPI backend with start.cmd to compute a verified study plan. No results are fabricated offline.'
                    : 'Adjust your available minutes and topic estimates below, then generate a plan.'}
              </p>
            </div>
          )}
        </div>

        {/* Bottom strip: Up next preview */}
        <div className="relative mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-canvas/12 pt-4 text-xs text-canvas/75">
          {followingSession ? (
            <div className="flex items-center gap-2 min-w-0">
              <span className="shrink-0 font-semibold uppercase tracking-wide text-canvas/55">
                Up next:
              </span>
              <span className="truncate font-medium text-canvas/95">{followingSession.topic}</span>
              <span className="shrink-0 font-mono text-canvas/65 tabular-nums">
                ({formatMinuteWindow(followingSession.start_minute, followingSession.minutes)})
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#5EEAD4]" aria-hidden="true" />
            </div>
          ) : (
            <span className="text-canvas/60">
              {nextSession
                ? 'This is the only scheduled block in your current window.'
                : 'Blocks are scheduled strictly in 15-minute increments, excluding breaks.'}
            </span>
          )}

          <span className="text-[11px] text-canvas/55">
            Heuristic estimate · Not proof of learning
          </span>
        </div>
      </div>

      {/* REMAINING TIME & BUDGET CONTROLS */}
      <div className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] lg:col-span-5">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <label
                htmlFor="available-minutes-input"
                className="text-xs font-semibold uppercase tracking-wider text-teal-dark"
              >
                Remaining Study Time
              </label>
              <div className="mt-1 flex items-baseline gap-2">
                <input
                  id="available-minutes-input"
                  type="number"
                  min={0}
                  max={1440}
                  step={1}
                  value={availableMinutesRaw}
                  onChange={(e) => onAvailableMinutesChange(e.target.value)}
                  className={`w-28 rounded-lg border px-2.5 py-1 font-mono text-3xl font-semibold text-navy tabular-nums transition-colors ${
                    availableMinutesError
                      ? 'border-crimson-text bg-crimson-soft/40'
                      : 'border-border-subtle bg-canvas hover:border-border-strong focus:border-teal focus:bg-surface'
                  }`}
                />
                <span className="whitespace-nowrap text-sm font-medium text-navy-muted">
                  min <span className="text-slate-meta">({formatDuration(safeBudget)})</span>
                </span>
              </div>
              {availableMinutesError && (
                <p className="mt-1 text-xs font-medium text-crimson-text">{availableMinutesError}</p>
              )}
            </div>

            {activePlan && (
              <div className="text-right">
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-meta">
                  Utilization
                </span>
                <p className="font-mono text-2xl font-semibold text-navy tabular-nums">
                  {utilizationPct}%
                </p>
              </div>
            )}
          </div>

          <input
            type="range"
            aria-label="Adjust available study minutes"
            min={0}
            max={480}
            step={5}
            value={Math.min(480, safeBudget)}
            onChange={(e) => onAvailableMinutesChange(e.target.value)}
            className="teal-slider w-full"
          />

          {/* Quick presets */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick time presets">
            {TIME_PRESETS.map((preset) => {
              const isSelected = safeBudget === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onAvailableMinutesChange(String(preset))}
                  className={`rounded-md border px-2 py-1 font-mono text-xs tabular-nums transition-colors ${
                    isSelected
                      ? 'border-teal bg-teal-soft font-semibold text-teal-dark'
                      : 'border-border-subtle bg-canvas text-navy-muted hover:border-border-strong hover:text-navy'
                  }`}
                >
                  {preset}m
                </button>
              );
            })}
          </div>

          {/* 3-stat compact summary */}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <div className="rounded-xl border border-border-subtle bg-canvas px-3 py-2.5">
              <span className="block text-[11px] font-medium text-slate-meta">Scheduled</span>
              <span className="mt-0.5 block font-mono text-lg font-semibold text-navy tabular-nums">
                {activePlan ? `${scheduledMinutes}m` : '—'}
              </span>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas px-3 py-2.5">
              <span className="block text-[11px] font-medium text-slate-meta">Spare</span>
              <span className="mt-0.5 block font-mono text-lg font-semibold text-teal-dark tabular-nums">
                {activePlan ? `${unusedMinutes}m` : '—'}
              </span>
            </div>
            <div
              className={`rounded-xl border px-3 py-2.5 ${
                deferredCount > 0
                  ? 'border-amber-border/70 bg-amber-soft/50'
                  : 'border-border-subtle bg-canvas'
              }`}
            >
              <span className="block text-[11px] font-medium text-slate-meta">Deferred</span>
              <span
                className={`mt-0.5 block font-mono text-lg font-semibold tabular-nums ${
                  deferredCount > 0 ? 'text-amber-text' : 'text-navy'
                }`}
              >
                {activePlan ? deferredCount : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Action buttons */}
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={onGeneratePlan}
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-sm font-semibold text-canvas shadow-sm transition-colors hover:bg-teal-dark disabled:opacity-60"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            {isLoading ? 'Planning…' : isStalePlan ? 'Replan Now' : 'Generate Plan'}
          </button>

          <button
            type="button"
            onClick={onOpenMissedTime}
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-sm font-semibold text-navy transition-colors hover:bg-subtle disabled:opacity-60"
          >
            <TimerOff className="h-4 w-4 text-amber-text" aria-hidden="true" />
            Missed Time?
          </button>
        </div>
      </div>
    </section>
  );
}
