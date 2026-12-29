import { Calendar, Download, Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, downloadPlanCalendarIcs, fetchPlanAgenda } from '../lib/api';
import {
  getBrowserTimezoneLabel,
  getDefaultPlanStartIso,
  localInputToOffsetIso,
  offsetIsoToLocalInput,
  saveBlobDownload,
} from '../lib/downloads';
import { AgendaEvent, AgendaResponse, CourseView } from '../types/api';
import { ErrorAlert } from './ErrorAlert';

const PLAN_START_STORAGE_KEY = 'ar_plan_start_at_v1';

function readStoredPlanStarts(): Record<string, string> {
  try {
    const raw = window.localStorage?.getItem?.(PLAN_START_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeStoredPlanStart(planId: number, startIso: string): void {
  try {
    const map = readStoredPlanStarts();
    map[String(planId)] = startIso;
    window.localStorage?.setItem?.(PLAN_START_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function formatLocalDateHeading(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString([], {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatLocalTimeRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${startIso} – ${endIso}`;
  }
  const fmt = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${fmt(start)} – ${fmt(end)}`;
}

function isCancelledStatus(status: string): boolean {
  const s = status.toLowerCase();
  return s === 'cancelled' || s === 'canceled' || s === 'missed' || s === 'superseded';
}

function getEventBadgeStyle(kind: string, status: string): string {
  if (isCancelledStatus(status)) {
    return 'border-crimson-border bg-crimson-soft/70 text-crimson-text';
  }
  if (status.toLowerCase() === 'completed') {
    return 'border-emerald-border bg-emerald-soft text-emerald-text';
  }
  if (kind.toLowerCase() === 'exam') {
    return 'border-amber-border bg-amber-soft text-amber-text';
  }
  if (kind.toLowerCase() === 'revision') {
    return 'border-teal-border bg-teal-soft text-teal-dark';
  }
  return 'border-border-strong bg-subtle text-navy';
}

interface StudyCalendarPanelProps {
  planId: number;
  course: CourseView | null;
  revisionCount: number;
}

export function StudyCalendarPanel({
  planId,
  course,
  revisionCount,
}: StudyCalendarPanelProps) {
  const [startAtIso, setStartAtIso] = useState<string>(() => {
    const existing = readStoredPlanStarts()[String(planId)];
    if (existing) return existing;
    const initial = getDefaultPlanStartIso();
    writeStoredPlanStart(planId, initial);
    return initial;
  });
  const [localInput, setLocalInput] = useState<string>(() => offsetIsoToLocalInput(startAtIso));
  const [agenda, setAgenda] = useState<AgendaResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'cancelled'>('all');

  // Load or initialize the persisted original start_at whenever planId changes
  useEffect(() => {
    const stored = readStoredPlanStarts()[String(planId)];
    const resolved = stored || getDefaultPlanStartIso();
    if (!stored) writeStoredPlanStart(planId, resolved);
    setStartAtIso(resolved);
    setLocalInput(offsetIsoToLocalInput(resolved));
  }, [planId]);

  const loadAgenda = useCallback(async (targetPlanId: number, iso: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetchPlanAgenda(targetPlanId, iso);
      setAgenda(response);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Could not load calendar agenda.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Re-fetch agenda whenever planId, original start_at, or revisionCount (recovery) changes
  useEffect(() => {
    if (!startAtIso) return;
    void loadAgenda(planId, startAtIso);
  }, [planId, startAtIso, revisionCount, loadAgenda]);

  const handleApplyStart = () => {
    const converted = localInputToOffsetIso(localInput);
    if (!converted) {
      setError('Enter a valid start date and time.');
      return;
    }
    writeStoredPlanStart(planId, converted);
    setStartAtIso(converted);
  };

  const handleDownloadIcs = async () => {
    setIsDownloading(true);
    setError(null);
    try {
      const file = await downloadPlanCalendarIcs(planId, startAtIso);
      saveBlobDownload(file.blob, file.filename);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Could not download ICS calendar.');
    } finally {
      setIsDownloading(false);
    }
  };

  const groupedEvents = useMemo(() => {
    const events = agenda?.events ?? [];
    const filtered = events.filter((ev) => {
      if (statusFilter === 'active') return !isCancelledStatus(ev.status);
      if (statusFilter === 'cancelled') return isCancelledStatus(ev.status);
      return true;
    });

    const groups = new Map<string, AgendaEvent[]>();
    for (const ev of filtered) {
      const dayKey = formatLocalDateHeading(ev.start);
      const list = groups.get(dayKey) ?? [];
      list.push(ev);
      groups.set(dayKey, list);
    }
    return Array.from(groups.entries());
  }, [agenda, statusFilter]);

  const tzLabel = getBrowserTimezoneLabel();

  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-teal" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold text-navy">
              Study Calendar &amp; ICS Export (Plan #{planId})
            </h2>
            {agenda && (
              <span className="rounded-full border border-teal-border bg-teal-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-teal-dark">
                sequence {agenda.sequence}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-meta">
            UTC instants converted to <span className="font-mono">{tzLabel}</span>. Keep the
            original <span className="font-mono">start_at</span> fixed after recovery so event UIDs
            and cancellation sequences align in your calendar client.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void loadAgenda(planId, startAtIso)}
            className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-medium text-navy-muted hover:text-navy"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={isDownloading}
            onClick={() => void handleDownloadIcs()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-3 py-1.5 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
          >
            {isDownloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download .ics
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border-subtle bg-canvas/70 p-3 text-xs">
        <label className="space-y-1 text-navy-muted">
          <span className="block font-semibold">Original plan start (local time)</span>
          <input
            type="datetime-local"
            value={localInput}
            onChange={(e) => setLocalInput(e.target.value)}
            aria-label="Original plan start date and time"
            className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 font-mono text-xs text-navy"
          />
        </label>
        <button
          type="button"
          onClick={handleApplyStart}
          className="rounded-lg border border-border-strong bg-surface px-3 py-1.5 font-medium text-navy hover:bg-subtle"
        >
          Set start_at
        </button>
        <span className="font-mono text-[10px] text-slate-meta break-all">
          start_at={startAtIso}
        </span>
      </div>

      {!course?.exam_at && (
        <p className="text-[11px] text-slate-meta">
          No <span className="font-mono">exam_at</span> is set on this course yet. Set an exam date
          on the Dashboard to include an exam marker in the agenda and ICS file.
        </p>
      )}

      {error && <ErrorAlert error={error} onDismiss={() => setError(null)} />}

      {agenda && agenda.events.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex gap-1">
            {(['all', 'active', 'cancelled'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`rounded-md px-2.5 py-1 font-medium capitalize ${
                  statusFilter === key
                    ? 'bg-navy text-canvas'
                    : 'bg-canvas text-navy-muted hover:bg-subtle'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
          <span className="text-slate-meta">
            ICS files are snapshots; some clients require replacing an earlier import.
          </span>
        </div>
      )}

      {isLoading && !agenda ? (
        <div className="flex items-center gap-2 py-6 text-xs text-slate-meta">
          <Loader2 className="h-4 w-4 animate-spin text-teal" />
          Loading plan agenda…
        </div>
      ) : groupedEvents.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-6 text-center text-xs text-slate-meta">
          No calendar events match this filter.
        </p>
      ) : (
        <div className="space-y-4">
          {groupedEvents.map(([day, events]) => (
            <div key={day} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-meta">
                {day}
              </h3>
              <div className="space-y-1.5">
                {events.map((ev) => {
                  const cancelled = isCancelledStatus(ev.status);
                  return (
                    <div
                      key={ev.uid}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                        cancelled
                          ? 'border-border-subtle bg-subtle/60 text-slate-meta'
                          : 'border-border-subtle bg-canvas/60 text-navy'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`font-semibold ${cancelled ? 'line-through' : ''}`}>
                            {ev.title}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${getEventBadgeStyle(ev.kind, ev.status)}`}
                          >
                            {ev.kind} · {ev.status}
                          </span>
                        </div>
                        <p className="font-mono text-[10px] text-slate-meta break-all">
                          uid: {ev.uid}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums shrink-0">
                        {formatLocalTimeRange(ev.start, ev.end)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
