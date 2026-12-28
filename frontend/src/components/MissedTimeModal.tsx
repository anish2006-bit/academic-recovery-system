import { Clock, TimerOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EditableTopic } from '../types/api';

interface MissedTimeModalProps {
  isOpen: boolean;
  currentAvailableMinutes: number;
  topics: EditableTopic[];
  onClose: () => void;
  onConfirmReplan: (missedMinutes: number, updatedTopics: EditableTopic[]) => void;
}

const QUICK_MISSED = [15, 30, 45, 60, 90];

export function MissedTimeModal({
  isOpen,
  currentAvailableMinutes,
  topics,
  onClose,
  onConfirmReplan,
}: MissedTimeModalProps) {
  const [missedRaw, setMissedRaw] = useState('30');
  const [draftTopics, setDraftTopics] = useState<EditableTopic[]>(topics);

  useEffect(() => {
    if (isOpen) {
      setDraftTopics(topics.map((t) => ({ ...t, requires: [...t.requires] })));
      setMissedRaw('30');
    }
  }, [isOpen, topics]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const missedNum = Math.max(0, Math.round(Number(missedRaw) || 0));
  const newRemaining = Math.max(0, currentAvailableMinutes - missedNum);

  const updateDraft = (id: string, field: 'masteryPercent' | 'minutes', value: string) => {
    setDraftTopics((prev) =>
      prev.map((t) => (t.id === id ? { ...t, [field]: value } : t)),
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmReplan(missedNum, draftTopics);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="missed-time-title"
      onClick={onClose}
    >
      <div
        className="animate-fade-in w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-[var(--shadow-modal)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border-subtle bg-canvas px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-soft text-amber-text">
              <TimerOff className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="missed-time-title" className="font-editorial text-xl font-semibold text-navy">
                Log Missed Time &amp; Replan
              </h2>
              <p className="text-xs text-slate-meta">
                Your current plan will be preserved for side-by-side comparison.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-meta hover:bg-subtle hover:text-navy"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 thin-scroll">
            {/* Missed minutes selector */}
            <div className="rounded-xl border border-amber-border/80 bg-amber-soft/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <label
                    htmlFor="missed-minutes-input"
                    className="block text-xs font-semibold uppercase tracking-wider text-amber-text"
                  >
                    Minutes Missed / Elapsed
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      id="missed-minutes-input"
                      type="number"
                      min={0}
                      max={currentAvailableMinutes}
                      step={1}
                      value={missedRaw}
                      onChange={(e) => setMissedRaw(e.target.value)}
                      className="w-24 rounded-lg border border-amber-border bg-surface px-3 py-1.5 font-mono text-xl font-semibold text-navy tabular-nums focus:border-teal"
                    />
                    <span className="text-sm text-navy-muted">min</span>
                  </div>
                </div>

                <div className="rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-right">
                  <span className="block text-[11px] font-medium text-slate-meta">
                    New Remaining Window
                  </span>
                  <span className="flex items-center justify-end gap-1.5 font-mono text-lg font-semibold text-navy tabular-nums">
                    <span className="text-xs font-normal text-slate-meta line-through">
                      {currentAvailableMinutes}m
                    </span>
                    <Clock className="h-4 w-4 text-teal" aria-hidden="true" />
                    <span className="text-teal-dark">{newRemaining}m</span>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_MISSED.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMissedRaw(String(Math.min(preset, currentAvailableMinutes)))}
                    className={`rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums transition-colors ${
                      missedNum === preset
                        ? 'border-amber-text bg-amber-text text-canvas font-semibold'
                        : 'border-amber-border bg-surface text-amber-text hover:bg-amber-soft'
                    }`}
                  >
                    −{preset}m
                  </button>
                ))}
              </div>
            </div>

            {/* Optional estimate updates */}
            <div className="space-y-2.5">
              <div>
                <h3 className="text-sm font-semibold text-navy">
                  Optional: Update Your Topic Estimates Before Replanning
                </h3>
                <p className="text-xs text-slate-meta">
                  If you already studied part of a topic, adjust your estimated mastery (%) or remaining duration.
                </p>
              </div>

              <div className="space-y-2">
                {draftTopics.map((topic) => (
                  <div
                    key={topic.id}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 sm:grid-cols-12 sm:items-center"
                  >
                    <span className="sm:col-span-5 text-xs font-semibold text-navy truncate">
                      {topic.name}
                    </span>
                    <div className="sm:col-span-4 flex items-center gap-1.5">
                      <label className="text-[11px] text-slate-meta shrink-0">Mastery</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        aria-label={`Updated mastery percent for ${topic.name}`}
                        value={topic.masteryPercent}
                        onChange={(e) => updateDraft(topic.id, 'masteryPercent', e.target.value)}
                        className="w-16 rounded-md border border-border-subtle bg-surface px-2 py-1 text-right font-mono text-xs text-navy tabular-nums"
                      />
                      <span className="text-[11px] text-slate-meta">%</span>
                    </div>
                    <div className="sm:col-span-3 flex items-center gap-1.5 sm:justify-end">
                      <label className="text-[11px] text-slate-meta shrink-0">Min</label>
                      <input
                        type="number"
                        min={15}
                        max={1440}
                        step={1}
                        aria-label={`Updated minutes for ${topic.name}`}
                        value={topic.minutes}
                        onChange={(e) => updateDraft(topic.id, 'minutes', e.target.value)}
                        className="w-16 rounded-md border border-border-subtle bg-surface px-2 py-1 text-right font-mono text-xs text-navy tabular-nums"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border-subtle bg-canvas px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-navy hover:bg-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-teal px-5 py-2 text-sm font-semibold text-canvas shadow-sm hover:bg-teal-dark"
            >
              Keep Old Plan &amp; Replan ({newRemaining}m)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
