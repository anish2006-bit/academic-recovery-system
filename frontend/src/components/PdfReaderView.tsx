import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { ApiError, extractPdfPages } from '../lib/api';
import { formatBytes, MAX_PDF_BYTES } from '../lib/format';
import { countQueryMatches, isPageEmpty, splitHighlightSegments } from '../lib/search';
import { EditableTopic, PdfPage } from '../types/api';
import { ErrorAlert } from './ErrorAlert';

interface PdfReaderViewProps {
  pages: PdfPage[];
  fileName: string | null;
  fileSizeBytes: number | null;
  existingTopics: EditableTopic[];
  onPagesLoaded: (pages: PdfPage[], fileName: string, sizeBytes: number) => void;
  onClearDocument: () => void;
  onAddTopicToPlanner: (topic: Omit<EditableTopic, 'id'>) => void;
  onGoToPlanner: () => void;
}

export function PdfReaderView({
  pages,
  fileName,
  fileSizeBytes,
  existingTopics,
  onPagesLoaded,
  onClearDocument,
  onAddTopicToPlanner,
  onGoToPlanner,
}: PdfReaderViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [useOcr, setUseOcr] = useState(true);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<ApiError | string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [pageFilter, setPageFilter] = useState<'all' | 'matches' | 'empty'>('all');

  // Manual topic entry form (kept strictly manual — no automatic topic invention)
  const [topicName, setTopicName] = useState('');
  const [topicWeight, setTopicWeight] = useState('15');
  const [topicMastery, setTopicMastery] = useState('30');
  const [topicMinutes, setTopicMinutes] = useState('45');
  const [topicRequires, setTopicRequires] = useState<string[]>([]);
  const [entryMessage, setEntryMessage] = useState<string | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);

    if (file.size > MAX_PDF_BYTES) {
      setError(
        new ApiError({
          message: `This file (${formatBytes(file.size)}) exceeds the 100 MB PDF limit.`,
          status: 413,
          kind: 'payload',
          actionHint: 'Select an unencrypted PDF under 100 MB and up to 500 pages.',
        }),
      );
      return;
    }

    setIsLoading(true);
    try {
      setProgress('Uploading PDF locally');
      const extracted = await extractPdfPages(file, { ocr: useOcr, onProgress: setProgress });
      onPagesLoaded(extracted, file.name, file.size);
      setSearchQuery('');
      setPageFilter('all');
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Failed to extract PDF pages.');
    } finally {
      setIsLoading(false);
    }
  };

  const emptyPages = useMemo(() => pages.filter(isPageEmpty), [pages]);

  const pageMatches = useMemo(() => {
    const map = new Map<number, number>();
    for (const p of pages) {
      map.set(p.page, countQueryMatches(p.text, searchQuery));
    }
    return map;
  }, [pages, searchQuery]);

  const totalMatches = useMemo(() => {
    let total = 0;
    for (const count of pageMatches.values()) total += count;
    return total;
  }, [pageMatches]);

  const filteredPages = useMemo(() => {
    return pages.filter((p) => {
      if (pageFilter === 'empty') return isPageEmpty(p);
      if (pageFilter === 'matches' && searchQuery.trim()) {
        return (pageMatches.get(p.page) ?? 0) > 0;
      }
      return true;
    });
  }, [pages, pageFilter, pageMatches, searchQuery]);

  const existingNames = existingTopics.map((t) => t.name.trim()).filter(Boolean);

  const handleAddManualTopic = (e: React.FormEvent) => {
    e.preventDefault();
    setEntryError(null);
    setEntryMessage(null);

    const name = topicName.trim();
    if (!name) {
      setEntryError('Enter a topic name.');
      return;
    }
    if (existingNames.some((n) => n.toLowerCase() === name.toLowerCase())) {
      setEntryError(`"${name}" already exists in your planner.`);
      return;
    }
    const weight = Number(topicWeight);
    if (!Number.isFinite(weight) || weight <= 0 || weight > 100) {
      setEntryError('Weight must be between 0.1 and 100.');
      return;
    }
    const mastery = Number(topicMastery);
    if (!Number.isFinite(mastery) || mastery < 0 || mastery > 100) {
      setEntryError('Mastery must be between 0% and 100%.');
      return;
    }
    const minutes = Number(topicMinutes);
    if (!Number.isInteger(minutes) || minutes < 15 || minutes > 1440) {
      setEntryError('Duration must be a whole number from 15 to 1440 minutes.');
      return;
    }

    onAddTopicToPlanner({
      name,
      weight: String(weight),
      masteryPercent: String(mastery),
      minutes: String(minutes),
      requires: topicRequires,
    });

    setTopicName('');
    setTopicRequires([]);
    setEntryMessage(`Added "${name}" to the Planner Workspace.`);
  };

  return (
    <div className="space-y-5">
      {/* Privacy & Scope Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-border bg-teal-soft/50 px-5 py-3.5 text-xs text-navy">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="h-4 w-4 text-teal-dark shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-navy">Local, in-memory PDF extraction only.</strong> Raw bytes
            are sent to your authenticated local <span className="font-mono">POST /api/pages</span> endpoint.
            Document contents are <strong>never persisted</strong> to browser storage, never uploaded
            externally, and cleared when you refresh or click Clear Document. Only use trusted PDFs locally.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT: Upload + Extracted Searchable Pages */}
        <div className="space-y-5 lg:col-span-8">
          {/* Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              void handleFile(file);
            }}
            className={`rounded-2xl border-2 border-dashed p-6 transition-all ${
              isDragging
                ? 'border-teal bg-teal-soft/60'
                : 'border-border-strong bg-surface hover:border-teal/70'
            }`}
          >
            <div className="flex flex-col items-center text-center space-y-3 sm:flex-row sm:text-left sm:justify-between">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-subtle text-teal-dark">
                  {isLoading ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <Upload className="h-6 w-6" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <h1 className="font-editorial text-xl font-semibold text-navy">
                    Course PDF Reader
                  </h1>
                  <p className="text-xs text-slate-meta">
                    Unencrypted PDF · Max 100 MB · Up to 500 pages · Automatic local Windows OCR
                  </p>
                  <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-navy-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useOcr}
                      onChange={(e) => setUseOcr(e.target.checked)}
                      className="accent-teal"
                    />
                    <span>Use local OCR for pages without selectable text</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  aria-label="Choose a local PDF file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void handleFile(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2 text-xs font-semibold text-canvas shadow-xs transition-colors hover:bg-navy-soft disabled:opacity-60"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  {pages.length > 0 ? 'Load Another PDF' : 'Choose PDF File'}
                </button>
                {pages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearDocument();
                      setSearchQuery('');
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3 py-2 text-xs font-medium text-navy-muted hover:border-crimson-border hover:bg-crimson-soft/60 hover:text-crimson-text"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {isLoading && (
            <p role="status" className="rounded-xl border border-teal-border bg-teal-soft/50 px-4 py-2.5 text-xs text-navy">
              {progress}... Check scanned equations and handwriting against the original.
            </p>
          )}
          {error && <ErrorAlert error={error} onDismiss={() => setError(null)} />}

          {/* Document summary & search */}
          {pages.length > 0 && (
            <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-navy truncate">{fileName}</h2>
                  <p className="font-mono text-[11px] text-slate-meta tabular-nums">
                    {pages.length} page{pages.length === 1 ? '' : 's'}
                    {fileSizeBytes !== null ? ` · ${formatBytes(fileSizeBytes)}` : ''}
                    {searchQuery.trim() ? ` · ${totalMatches} match${totalMatches === 1 ? '' : 'es'}` : ''}
                  </p>
                </div>

                {/* Filter pills */}
                <div className="inline-flex rounded-lg border border-border-subtle bg-canvas p-0.5 text-[11px] font-medium">
                  {(
                    [
                      ['all', `All (${pages.length})`],
                      ['matches', `Matches`],
                      ['empty', `Empty (${emptyPages.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPageFilter(key)}
                      className={`rounded-md px-2.5 py-1 transition-colors ${
                        pageFilter === key ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search box */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-meta" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (!e.target.value.trim() && pageFilter === 'matches') {
                      setPageFilter('all');
                    }
                  }}
                  placeholder="Search extracted page text (e.g. Lagrangian, eigenvalues, Week 3)…"
                  className="w-full rounded-xl border border-border-subtle bg-canvas py-2 pl-9 pr-3 text-sm text-navy placeholder:text-slate-meta/80 focus:border-teal focus:bg-surface"
                />
              </div>

              {/* Empty-page OCR warning banner */}
              {emptyPages.length > 0 && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-border bg-amber-soft/65 px-3.5 py-2.5 text-xs text-amber-text">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-relaxed">
                    <strong>OCR Warning:</strong> {emptyPages.length} page
                    {emptyPages.length === 1 ? '' : 's'} (
                    {emptyPages.map((p) => `p.${p.page}`).join(', ')}) returned no readable text.
                    Blank pages keep their page numbers. For scans, check local OCR and try the original PDF.
                  </p>
                </div>
              )}

              {/* Numbered Page Cards */}
              <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1 thin-scroll">
                {filteredPages.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-meta">
                    No pages match your current filter.
                  </p>
                ) : (
                  filteredPages.map((page) => {
                    const empty = isPageEmpty(page);
                    const matchCount = pageMatches.get(page.page) ?? 0;
                    const segments = splitHighlightSegments(page.text, searchQuery);

                    return (
                      <article
                        key={page.page}
                        className={`rounded-xl border p-4 space-y-2 ${
                          empty
                            ? 'border-amber-border/80 bg-amber-soft/30'
                            : 'border-border-subtle bg-canvas/55'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-navy px-2.5 py-0.5 font-mono text-xs font-semibold text-canvas tabular-nums">
                            Page {page.page}{page.ocr ? " (local OCR)" : ""}
                          </span>
                          <div className="flex items-center gap-2 text-[11px]">
                            {searchQuery.trim() && matchCount > 0 && (
                              <span className="rounded-full border border-teal-border bg-teal-soft px-2 py-0.5 font-mono font-semibold text-teal-dark tabular-nums">
                                {matchCount} match{matchCount === 1 ? '' : 'es'}
                              </span>
                            )}
                            {empty ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-border bg-amber-soft px-2 py-0.5 font-medium text-amber-text">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                No readable text
                              </span>
                            ) : (
                              <span className="font-mono text-slate-meta tabular-nums">
                                {page.text.trim().length} chars
                              </span>
                            )}
                          </div>
                        </div>

                        {page.warning && <p className="text-xs text-amber-text">{page.warning}</p>}
                        {empty ? (
                          <p className="text-xs italic text-amber-text leading-relaxed">
                            No selectable text was returned for page {page.page}. If this page has
                            scanned images or handwritten notes, enter topics manually using the panel
                            on the right.
                          </p>
                        ) : (
                          <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-navy">
                            {segments.map((seg, i) =>
                              seg.isMatch ? (
                                <mark
                                  key={i}
                                  className="rounded bg-[#FDE68A] px-0.5 font-medium text-navy"
                                >
                                  {seg.text}
                                </mark>
                              ) : (
                                <span key={i}>{seg.text}</span>
                              ),
                            )}
                          </pre>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {pages.length === 0 && !error && !isLoading && (
            <div className="rounded-2xl border border-border-subtle bg-surface px-6 py-12 text-center shadow-[var(--shadow-card)] space-y-2">
              <FileText className="mx-auto h-10 w-10 text-border-strong" aria-hidden="true" />
              <h3 className="font-editorial text-lg font-semibold text-navy">
                No PDF Loaded Yet
              </h3>
              <p className="mx-auto max-w-md text-xs text-slate-meta leading-relaxed">
                Drop a syllabus, problem sheet, or lecture note PDF above. Extracted text appears
                numbered by page with full-text search so you can manually enter topics without
                guessing or uploading files to the cloud.
              </p>
            </div>
          )}
        </div>

        {/* RIGHT: Sticky Manual Topic Entry */}
        <aside
          aria-label="Manual topic entry"
          className="lg:col-span-4 lg:sticky lg:top-32 rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4"
        >
          <div>
            <h2 className="font-editorial text-lg font-semibold text-navy">
              Manual Topic Entry
            </h2>
            <p className="mt-0.5 text-xs text-slate-meta leading-relaxed">
              Read your syllabus pages on the left and enter topics with your own weight, mastery,
              and duration estimates.
            </p>
          </div>

          <form onSubmit={handleAddManualTopic} className="space-y-3">
            <div>
              <label htmlFor="manual-topic-name" className="block text-[11px] font-semibold text-navy-muted mb-1">
                Topic Name
              </label>
              <input
                id="manual-topic-name"
                type="text"
                maxLength={100}
                placeholder="e.g. Canonical Transformations"
                value={topicName}
                onChange={(e) => setTopicName(e.target.value)}
                className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-sm text-navy focus:border-teal focus:bg-surface"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="manual-topic-weight" className="block text-[11px] font-semibold text-navy-muted mb-1">
                  Weight
                </label>
                <input
                  id="manual-topic-weight"
                  type="number"
                  min={0.1}
                  max={100}
                  step="any"
                  value={topicWeight}
                  onChange={(e) => setTopicWeight(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 font-mono text-sm text-navy tabular-nums focus:border-teal focus:bg-surface"
                />
              </div>

              <div>
                <label htmlFor="manual-topic-mastery" className="block text-[11px] font-semibold text-navy-muted mb-1">
                  Mastery %
                </label>
                <input
                  id="manual-topic-mastery"
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  value={topicMastery}
                  onChange={(e) => setTopicMastery(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 font-mono text-sm text-navy tabular-nums focus:border-teal focus:bg-surface"
                />
              </div>

              <div>
                <label htmlFor="manual-topic-minutes" className="block text-[11px] font-semibold text-navy-muted mb-1">
                  Minutes
                </label>
                <input
                  id="manual-topic-minutes"
                  type="number"
                  min={15}
                  max={1440}
                  step={1}
                  value={topicMinutes}
                  onChange={(e) => setTopicMinutes(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 font-mono text-sm text-navy tabular-nums focus:border-teal focus:bg-surface"
                />
              </div>
            </div>

            {existingNames.length > 0 && (
              <div>
                <span className="block text-[11px] font-semibold text-navy-muted mb-1.5">
                  Prerequisites (optional)
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto thin-scroll">
                  {existingNames.map((name) => {
                    const active = topicRequires.includes(name);
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() =>
                          setTopicRequires((prev) =>
                            prev.includes(name) ? prev.filter((r) => r !== name) : [...prev, name],
                          )
                        }
                        className={`rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                          active
                            ? 'border-teal bg-teal text-canvas font-medium'
                            : 'border-border-subtle bg-canvas text-navy-muted hover:bg-subtle'
                        }`}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {entryError && (
              <p className="text-xs font-medium text-crimson-text">{entryError}</p>
            )}

            {entryMessage && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-border bg-emerald-soft px-3 py-2 text-xs text-emerald-text">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  {entryMessage}
                </span>
                <button
                  type="button"
                  onClick={onGoToPlanner}
                  className="font-semibold underline underline-offset-2 shrink-0"
                >
                  Open Planner
                </button>
              </div>
            )}

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal px-4 py-2.5 text-sm font-semibold text-canvas shadow-sm transition-colors hover:bg-teal-dark"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Topic to Planner
            </button>
          </form>

          <div className="border-t border-border-subtle pt-3 flex items-center justify-between text-xs text-slate-meta">
            <span>Current planner topics: <strong className="font-mono text-navy">{existingTopics.length}</strong></span>
            <button
              type="button"
              onClick={onGoToPlanner}
              className="font-medium text-teal-dark hover:underline"
            >
              View Planner →
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
