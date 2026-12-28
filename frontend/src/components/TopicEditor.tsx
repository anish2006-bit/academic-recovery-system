import { ChevronDown, ChevronUp, Plus, Trash2, AlertCircle, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { LocalFieldErrors } from '../lib/demo';
import { formatFraction, getTopicColor, percentToFraction, roundUpToBlock } from '../lib/format';
import { EditableTopic } from '../types/api';

interface TopicEditorProps {
  topics: EditableTopic[];
  isDemoData: boolean;
  localErrors: LocalFieldErrors;
  selectedTopic: string | null;
  onSelectTopic: (name: string | null) => void;
  onUpdateTopic: (id: string, patch: Partial<EditableTopic>) => void;
  onRemoveTopic: (id: string) => void;
  onAddTopic: (topic: Omit<EditableTopic, 'id'>) => void;
  onResetDemo: () => void;
}

export function TopicEditor({
  topics,
  isDemoData,
  localErrors,
  selectedTopic,
  onSelectTopic,
  onUpdateTopic,
  onRemoveTopic,
  onAddTopic,
  onResetDemo,
}: TopicEditorProps) {
  const [expandedPrereqId, setExpandedPrereqId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newWeight, setNewWeight] = useState('15');
  const [newMastery, setNewMastery] = useState('35');
  const [newMinutes, setNewMinutes] = useState('45');
  const [newRequires, setNewRequires] = useState<string[]>([]);
  const [newError, setNewError] = useState<string | null>(null);

  const allTopicNames = topics.map((t) => t.name.trim()).filter(Boolean);

  const togglePrerequisite = (topic: EditableTopic, prereqName: string) => {
    const exists = topic.requires.includes(prereqName);
    const updated = exists
      ? topic.requires.filter((r) => r !== prereqName)
      : [...topic.requires, prereqName];
    onUpdateTopic(topic.id, { requires: updated });
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setNewError('Enter a topic name.');
      return;
    }
    if (allTopicNames.some((n) => n.toLowerCase() === trimmed.toLowerCase())) {
      setNewError(`A topic named "${trimmed}" already exists.`);
      return;
    }
    const w = Number(newWeight);
    if (!Number.isFinite(w) || w <= 0 || w > 100) {
      setNewError('Weight must be greater than 0 and at most 100.');
      return;
    }
    const m = Number(newMastery);
    if (!Number.isFinite(m) || m < 0 || m > 100) {
      setNewError('Mastery must be between 0% and 100%.');
      return;
    }
    const mins = Number(newMinutes);
    if (!Number.isInteger(mins) || mins < 15 || mins > 1440) {
      setNewError('Duration must be a whole number from 15 to 1440 minutes.');
      return;
    }

    onAddTopic({
      name: trimmed,
      weight: String(w),
      masteryPercent: String(m),
      minutes: String(mins),
      requires: newRequires,
    });

    setNewName('');
    setNewWeight('15');
    setNewMastery('35');
    setNewMinutes('45');
    setNewRequires([]);
    setNewError(null);
    setShowAddForm(false);
  };

  return (
    <section
      aria-label="Course topics editor"
      className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)]"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-editorial text-xl font-semibold text-navy">
              Topics &amp; Estimates
            </h2>
            {isDemoData && (
              <span className="inline-flex items-center gap-1 rounded-full border border-teal-border bg-teal-soft px-2.5 py-0.5 text-[11px] font-semibold text-teal-dark">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Classical Mechanics Demo
              </span>
            )}
          </div>
          <p className="text-xs text-slate-meta max-w-2xl">
            Editable sample estimates — mastery percentages are converted to fractions{' '}
            <span className="font-mono text-[11px] text-navy-muted">(0–1)</span> for{' '}
            <span className="font-mono text-[11px] text-navy-muted">POST /api/plan</span>.
            No grades or mastery values are invented automatically.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3.5 py-2 text-xs font-semibold text-canvas shadow-xs transition-colors hover:bg-navy-soft"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Topic
          </button>
        </div>
      </div>

      {localErrors.general && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-crimson-border bg-crimson-soft/70 px-3.5 py-2.5 text-xs font-medium text-crimson-text">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{localErrors.general}</span>
        </div>
      )}

      {/* Add Topic Inline Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="animate-fade-in mb-5 rounded-xl border border-teal-border bg-teal-soft/35 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-navy">New Study Topic</h3>
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setNewError(null);
              }}
              className="text-xs font-medium text-navy-muted hover:text-navy"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2 lg:col-span-1">
              <label htmlFor="new-topic-name" className="block text-[11px] font-semibold text-navy-muted mb-1">
                Topic name
              </label>
              <input
                id="new-topic-name"
                type="text"
                maxLength={100}
                placeholder="e.g. Small Oscillations"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-navy focus:border-teal"
              />
            </div>

            <div>
              <label htmlFor="new-topic-weight" className="block text-[11px] font-semibold text-navy-muted mb-1">
                Weight (0–100)
              </label>
              <input
                id="new-topic-weight"
                type="number"
                step="any"
                min={0.1}
                max={100}
                value={newWeight}
                onChange={(e) => setNewWeight(e.target.value)}
                className="w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 font-mono text-sm text-navy tabular-nums focus:border-teal"
              />
            </div>

            <div>
              <label htmlFor="new-topic-mastery" className="block text-[11px] font-semibold text-navy-muted mb-1">
                Mastery % → {formatFraction(percentToFraction(Number(newMastery) || 0))}
              </label>
              <input
                id="new-topic-mastery"
                type="number"
                step="any"
                min={0}
                max={100}
                value={newMastery}
                onChange={(e) => setNewMastery(e.target.value)}
                className="w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 font-mono text-sm text-navy tabular-nums focus:border-teal"
              />
            </div>

            <div>
              <label htmlFor="new-topic-minutes" className="block text-[11px] font-semibold text-navy-muted mb-1">
                Duration (min)
              </label>
              <input
                id="new-topic-minutes"
                type="number"
                step={1}
                min={15}
                max={1440}
                value={newMinutes}
                onChange={(e) => setNewMinutes(e.target.value)}
                className="w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 font-mono text-sm text-navy tabular-nums focus:border-teal"
              />
            </div>
          </div>

          {allTopicNames.length > 0 && (
            <div>
              <span className="block text-[11px] font-semibold text-navy-muted mb-1.5">
                Prerequisites (optional)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {allTopicNames.map((name) => {
                  const active = newRequires.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() =>
                        setNewRequires((prev) =>
                          prev.includes(name) ? prev.filter((r) => r !== name) : [...prev, name],
                        )
                      }
                      className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                        active
                          ? 'border-teal bg-teal text-canvas font-medium'
                          : 'border-border-strong bg-surface text-navy-muted hover:bg-subtle'
                      }`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {newError && (
            <p className="text-xs font-medium text-crimson-text">{newError}</p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-4 py-1.5 text-xs font-semibold text-canvas hover:bg-teal-dark"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Topic
            </button>
          </div>
        </form>
      )}

      {/* Topics List */}
      {topics.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-strong bg-canvas py-10 px-4 text-center space-y-3">
          <p className="text-sm text-navy-muted">No topics in your plan yet.</p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="rounded-lg bg-teal px-3.5 py-1.5 text-xs font-semibold text-canvas hover:bg-teal-dark"
            >
              Add First Topic
            </button>
            <button
              type="button"
              onClick={onResetDemo}
              className="rounded-lg border border-border-strong bg-surface px-3.5 py-1.5 text-xs font-semibold text-navy hover:bg-subtle"
            >
              Load Classical Mechanics Demo
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Desktop column headers */}
          <div className="hidden lg:grid lg:grid-cols-12 gap-3 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-meta">
            <div className="col-span-3">Topic</div>
            <div className="col-span-1">Weight</div>
            <div className="col-span-3">Mastery (% → fraction)</div>
            <div className="col-span-2">Duration (min)</div>
            <div className="col-span-2">Prerequisites</div>
            <div className="col-span-1 text-right">Remove</div>
          </div>

          {topics.map((topic, idx) => {
            const name = topic.name.trim();
            const palette = getTopicColor(idx);
            const masteryNum = Number(topic.masteryPercent);
            const safeMastery = Number.isFinite(masteryNum) ? Math.min(100, Math.max(0, masteryNum)) : 0;
            const fraction = percentToFraction(safeMastery);
            const durationNum = Number(topic.minutes);
            const roundedBlock =
              Number.isFinite(durationNum) && durationNum >= 15 ? roundUpToBlock(durationNum) : null;
            const rowErrors = localErrors.topics[topic.id] ?? [];
            const isSelected = Boolean(name && selectedTopic === name);
            const isPrereqOpen = expandedPrereqId === topic.id;
            const candidatePrereqs = topics
              .filter((other) => other.id !== topic.id && other.name.trim().length > 0)
              .map((other) => other.name.trim());
            const unknownPrereqs = topic.requires.filter(
              (r) => !topics.some((other) => other.id !== topic.id && other.name.trim() === r),
            );

            return (
              <div
                key={topic.id}
                className={`rounded-xl border p-3 transition-all ${
                  rowErrors.length > 0
                    ? 'border-crimson-border bg-crimson-soft/25'
                    : isSelected
                      ? 'border-teal bg-teal-soft/30 shadow-xs'
                      : 'border-border-subtle bg-canvas/55 hover:border-border-strong'
                }`}
              >
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center">
                  {/* Topic Name */}
                  <div className="lg:col-span-3 flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => name && onSelectTopic(isSelected ? null : name)}
                      title="Highlight this topic across charts and timeline"
                      className="h-3 w-3 shrink-0 rounded-full transition-transform hover:scale-125"
                      style={{ backgroundColor: palette.bg }}
                      aria-label={`Highlight ${name || 'topic'}`}
                    />
                    <input
                      type="text"
                      aria-label={`Topic name for row ${idx + 1}`}
                      value={topic.name}
                      maxLength={100}
                      onChange={(e) => onUpdateTopic(topic.id, { name: e.target.value })}
                      className="w-full min-w-0 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-navy transition-colors hover:border-border-subtle hover:bg-surface focus:border-teal focus:bg-surface"
                    />
                  </div>

                  {/* Weight */}
                  <div className="lg:col-span-1 flex items-center justify-between lg:block">
                    <span className="text-[11px] font-medium text-slate-meta lg:hidden">Weight</span>
                    <input
                      type="number"
                      aria-label={`Weight for ${name || `topic ${idx + 1}`}`}
                      min={0.1}
                      max={100}
                      step="any"
                      value={topic.weight}
                      onChange={(e) => onUpdateTopic(topic.id, { weight: e.target.value })}
                      className="w-20 lg:w-full rounded-lg border border-border-subtle bg-surface px-2 py-1 font-mono text-sm text-navy tabular-nums focus:border-teal"
                    />
                  </div>

                  {/* Mastery % + fraction */}
                  <div className="lg:col-span-3 space-y-1">
                    <div className="flex items-center justify-between lg:hidden text-[11px] font-medium text-slate-meta">
                      <span>Mastery estimate</span>
                      <span className="font-mono text-navy">→ {formatFraction(fraction)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        aria-label={`Mastery slider for ${name || `topic ${idx + 1}`}`}
                        min={0}
                        max={100}
                        step={5}
                        value={safeMastery}
                        onChange={(e) => onUpdateTopic(topic.id, { masteryPercent: e.target.value })}
                        className="teal-slider flex-1 min-w-[60px]"
                      />
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          aria-label={`Mastery percent for ${name || `topic ${idx + 1}`}`}
                          min={0}
                          max={100}
                          step="any"
                          value={topic.masteryPercent}
                          onChange={(e) => onUpdateTopic(topic.id, { masteryPercent: e.target.value })}
                          className="w-14 rounded-lg border border-border-subtle bg-surface px-1.5 py-1 text-right font-mono text-xs text-navy tabular-nums focus:border-teal"
                        />
                        <span className="text-xs text-slate-meta">%</span>
                      </div>
                      <span
                        className="hidden sm:inline-block w-11 text-right font-mono text-[11px] text-teal-dark tabular-nums"
                        title={`Sent to /api/plan as mastery: ${formatFraction(fraction)}`}
                      >
                        {formatFraction(fraction)}
                      </span>
                    </div>
                  </div>

                  {/* Duration */}
                  <div className="lg:col-span-2 flex items-center justify-between lg:block">
                    <span className="text-[11px] font-medium text-slate-meta lg:hidden">Duration (min)</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        aria-label={`Duration in minutes for ${name || `topic ${idx + 1}`}`}
                        min={15}
                        max={1440}
                        step={1}
                        value={topic.minutes}
                        onChange={(e) => onUpdateTopic(topic.id, { minutes: e.target.value })}
                        className="w-20 rounded-lg border border-border-subtle bg-surface px-2 py-1 font-mono text-sm text-navy tabular-nums focus:border-teal"
                      />
                      <span className="text-[11px] text-slate-meta font-mono tabular-nums whitespace-nowrap">
                        {roundedBlock && roundedBlock !== durationNum
                          ? `↗${roundedBlock}m`
                          : 'min'}
                      </span>
                    </div>
                  </div>

                  {/* Prerequisites trigger */}
                  <div className="lg:col-span-2 flex items-center justify-between lg:justify-start gap-2">
                    <span className="text-[11px] font-medium text-slate-meta lg:hidden">Prerequisites</span>
                    <button
                      type="button"
                      onClick={() => setExpandedPrereqId(isPrereqOpen ? null : topic.id)}
                      aria-expanded={isPrereqOpen}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        unknownPrereqs.length > 0
                          ? 'border-amber-border bg-amber-soft text-amber-text'
                          : topic.requires.length > 0
                            ? 'border-teal-border bg-teal-soft text-teal-dark hover:bg-teal-border/50'
                            : 'border-border-subtle bg-surface text-navy-muted hover:bg-subtle'
                      }`}
                    >
                      <span className="truncate max-w-[120px]">
                        {topic.requires.length === 0
                          ? 'None'
                          : `${topic.requires.length} prereq${topic.requires.length === 1 ? '' : 's'}`}
                      </span>
                      {isPrereqOpen ? (
                        <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                      )}
                    </button>
                  </div>

                  {/* Remove */}
                  <div className="lg:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => onRemoveTopic(topic.id)}
                      aria-label={`Remove ${name || `topic ${idx + 1}`}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-xs text-slate-meta transition-colors hover:border-crimson-border hover:bg-crimson-soft/70 hover:text-crimson-text"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="lg:hidden">Remove</span>
                    </button>
                  </div>
                </div>

                {/* Inline Prerequisite Selector Drawer */}
                {isPrereqOpen && (
                  <div className="animate-fade-in mt-3 border-t border-border-subtle pt-3">
                    <p className="text-[11px] font-medium text-slate-meta mb-2">
                      Select prerequisites required before <strong className="text-navy">{name || 'this topic'}</strong>{' '}
                      becomes eligible (clears at ≥80% mastery or planned duration rounded up to 15 min):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {candidatePrereqs.length === 0 && unknownPrereqs.length === 0 ? (
                        <span className="text-xs text-slate-meta">Add another topic to link prerequisites.</span>
                      ) : (
                        <>
                          {candidatePrereqs.map((candidate) => {
                            const selected = topic.requires.includes(candidate);
                            return (
                              <button
                                key={candidate}
                                type="button"
                                onClick={() => togglePrerequisite(topic, candidate)}
                                className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                                  selected
                                    ? 'border-teal bg-teal text-canvas font-medium'
                                    : 'border-border-strong bg-surface text-navy-muted hover:bg-subtle'
                                }`}
                              >
                                {candidate}
                              </button>
                            );
                          })}
                          {unknownPrereqs.map((missing) => (
                            <button
                              key={missing}
                              type="button"
                              onClick={() => togglePrerequisite(topic, missing)}
                              title="Unknown prerequisite — click to remove"
                              className="rounded-full border border-amber-border bg-amber-soft px-2.5 py-1 text-xs font-medium text-amber-text"
                            >
                              {missing} (missing ×)
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Row validation errors */}
                {rowErrors.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs font-medium text-crimson-text">
                    {rowErrors.map((err, i) => (
                      <li key={i}>• {err}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
