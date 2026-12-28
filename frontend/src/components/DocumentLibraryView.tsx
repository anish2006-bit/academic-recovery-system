import {
  AlertTriangle,
  CopyCheck,
  FileText,
  Loader2,
  Search,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { ApiError, searchCourseDocuments, uploadCourseDocument } from '../lib/api';
import { formatBytes, MAX_PDF_BYTES } from '../lib/format';
import { splitHighlightSegments } from '../lib/search';
import {
  CourseView,
  DocumentKind,
  DocumentView,
  EditableTopic,
  PdfPage,
  SearchHit,
} from '../types/api';
import { ErrorAlert } from './ErrorAlert';
import { PdfReaderView } from './PdfReaderView';

interface DocumentLibraryViewProps {
  course: CourseView | null;
  documents: DocumentView[];
  onDocumentsChanged: () => Promise<void>;
  // Preserved stateless /api/pages reader props
  pages: PdfPage[];
  fileName: string | null;
  fileSizeBytes: number | null;
  existingTopics: EditableTopic[];
  onPagesLoaded: (pages: PdfPage[], fileName: string, sizeBytes: number) => void;
  onClearDocument: () => void;
  onAddTopicToPlanner: (topic: Omit<EditableTopic, 'id'>) => void;
  onGoToPlanner: () => void;
}

const KIND_LABELS: Record<DocumentKind, string> = {
  notes: 'Lecture Notes',
  assignment: 'Assignment',
  exam: 'Previous-Year Paper',
  syllabus: 'Syllabus',
};

const KIND_STYLES: Record<DocumentKind, string> = {
  notes: 'border-teal-border bg-teal-soft text-teal-dark',
  assignment: 'border-border-strong bg-subtle text-navy',
  exam: 'border-amber-border bg-amber-soft text-amber-text',
  syllabus: 'border-emerald-border bg-emerald-soft text-emerald-text',
};

export function DocumentLibraryView({
  course,
  documents,
  onDocumentsChanged,
  pages,
  fileName,
  fileSizeBytes,
  existingTopics,
  onPagesLoaded,
  onClearDocument,
  onAddTopicToPlanner,
  onGoToPlanner,
}: DocumentLibraryViewProps) {
  const [mode, setMode] = useState<'library' | 'reader'>('library');
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Upload options
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [kind, setKind] = useState<DocumentKind>('notes');
  const [yearRaw, setYearRaw] = useState('');
  const [chunkSizeRaw, setChunkSizeRaw] = useState('200');
  const [overlapRaw, setOverlapRaw] = useState('30');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{ duplicate: boolean; doc: DocumentView } | null>(
    null,
  );
  const [uploadError, setUploadError] = useState<ApiError | string | null>(null);

  // Filter & search
  const [kindFilter, setKindFilter] = useState<'all' | DocumentKind>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [topK, setTopK] = useState('5');
  const [hybrid, setHybrid] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchHits, setSearchHits] = useState<SearchHit[] | null>(null);
  const [searchError, setSearchError] = useState<ApiError | string | null>(null);

  const handleFilePicked = (file: File | undefined) => {
    if (!file) return;
    setSelectedFile(file);
    if (!sourceName.trim()) {
      setSourceName(file.name.slice(0, 100));
    }
    setUploadNotice(null);
    setUploadError(null);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course) return;
    if (!selectedFile) {
      setUploadError('Choose a PDF file to upload.');
      return;
    }
    if (selectedFile.size > MAX_PDF_BYTES) {
      setUploadError(
        new ApiError({
          message: `Selected file (${formatBytes(selectedFile.size)}) exceeds the 10 MB limit.`,
          status: 413,
          kind: 'payload',
          actionHint: 'Use an unencrypted PDF of 10 MB or less and up to 200 pages.',
        }),
      );
      return;
    }

    const trimmedSource = sourceName.trim() || selectedFile.name.slice(0, 100);
    const parsedYear = yearRaw.trim() ? Number(yearRaw.trim()) : null;
    if (parsedYear !== null && (!Number.isInteger(parsedYear) || parsedYear < 1000 || parsedYear > 9999)) {
      setUploadError('Year must be a 4-digit integer (1000–9999) or left blank.');
      return;
    }
    const size = Number(chunkSizeRaw);
    const overlap = Number(overlapRaw);
    if (!Number.isInteger(size) || size < 1 || size > 1000) {
      setUploadError('Chunk size must be a whole number from 1 to 1000 words.');
      return;
    }
    if (!Number.isInteger(overlap) || overlap < 0 || overlap >= size) {
      setUploadError('Chunk overlap must be at least 0 and smaller than chunk size.');
      return;
    }

    setIsUploading(true);
    setUploadError(null);
    setUploadNotice(null);

    try {
      const existingIds = new Set(documents.map((d) => d.id));
      const buffer = await selectedFile.arrayBuffer();
      const doc = await uploadCourseDocument(course.id, buffer, {
        source: trimmedSource,
        kind,
        year: parsedYear,
        size,
        overlap,
      });
      const isDuplicate = existingIds.has(doc.id);
      setUploadNotice({ duplicate: isDuplicate, doc });
      await onDocumentsChanged();
      setSelectedFile(null);
      setSourceName('');
      setYearRaw('');
    } catch (err) {
      setUploadError(err instanceof ApiError ? err : 'Upload failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course) return;
    const q = searchQuery.trim();
    if (!q) return;
    setIsSearching(true);
    setSearchError(null);
    try {
      const hits = await searchCourseDocuments(course.id, q, {
        k: Math.min(50, Math.max(1, Number(topK) || 5)),
        hybrid,
      });
      setSearchHits(hits);
    } catch (err) {
      setSearchError(err instanceof ApiError ? err : 'Search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const filteredDocs =
    kindFilter === 'all' ? documents : documents.filter((d) => d.kind === kindFilter);

  return (
    <div className="space-y-5">
      {/* Mode toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-editorial text-2xl font-semibold text-navy">Document Library</h1>
          <p className="text-xs text-slate-meta">
            Ingest and search trusted PDFs locally for {course ? course.name : 'your course'}, or
            use the stateless in-memory page reader.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-border-subtle bg-surface p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setMode('library')}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              mode === 'library' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            Course Library ({documents.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('reader')}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              mode === 'reader' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            Local Page Reader
          </button>
        </div>
      </div>

      {mode === 'reader' ? (
        <PdfReaderView
          pages={pages}
          fileName={fileName}
          fileSizeBytes={fileSizeBytes}
          existingTopics={existingTopics}
          onPagesLoaded={onPagesLoaded}
          onClearDocument={onClearDocument}
          onAddTopicToPlanner={onAddTopicToPlanner}
          onGoToPlanner={onGoToPlanner}
        />
      ) : !course ? (
        <div className="rounded-2xl border border-dashed border-border-strong bg-surface p-10 text-center text-sm text-navy-muted">
          Create or select a course in the bar above to upload documents and search course chunks.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Upload form */}
          <form
            onSubmit={(e) => void handleUpload(e)}
            className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-teal" />
              <h2 className="font-editorial text-lg font-semibold text-navy">Upload PDF</h2>
            </div>

            <div className="rounded-xl border border-dashed border-border-strong bg-canvas p-4 text-center space-y-2">
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf,.pdf"
                aria-label="Select PDF for course library"
                className="hidden"
                onChange={(e) => {
                  handleFilePicked(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-navy px-3.5 py-2 text-xs font-semibold text-canvas hover:bg-navy-soft"
              >
                <FileText className="h-3.5 w-3.5" />
                {selectedFile ? 'Change PDF' : 'Choose PDF File'}
              </button>
              <p className="text-[11px] text-slate-meta truncate">
                {selectedFile
                  ? `${selectedFile.name} (${formatBytes(selectedFile.size)})`
                  : 'Unencrypted, selectable text · max 10 MB, 200 pages'}
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="doc-source" className="block text-[11px] font-semibold text-navy-muted mb-1">
                  Source label
                </label>
                <input
                  id="doc-source"
                  type="text"
                  maxLength={100}
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  placeholder="e.g. midterm-2024.pdf"
                  className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-sm text-navy focus:border-teal focus:bg-surface"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="doc-kind" className="block text-[11px] font-semibold text-navy-muted mb-1">
                    Classification
                  </label>
                  <select
                    id="doc-kind"
                    value={kind}
                    onChange={(e) => setKind(e.target.value as DocumentKind)}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-medium text-navy focus:border-teal focus:bg-surface"
                  >
                    <option value="notes">Lecture notes</option>
                    <option value="assignment">Assignment</option>
                    <option value="exam">Previous-year paper</option>
                    <option value="syllabus">Syllabus</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="doc-year" className="block text-[11px] font-semibold text-navy-muted mb-1">
                    Exam year (optional)
                  </label>
                  <input
                    id="doc-year"
                    type="number"
                    min={1000}
                    max={9999}
                    value={yearRaw}
                    onChange={(e) => setYearRaw(e.target.value)}
                    placeholder="2024"
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-xs text-navy tabular-nums focus:border-teal focus:bg-surface"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="chunk-size" className="block text-[11px] font-semibold text-navy-muted mb-1">
                    Chunk size (words)
                  </label>
                  <input
                    id="chunk-size"
                    type="number"
                    min={1}
                    max={1000}
                    value={chunkSizeRaw}
                    onChange={(e) => setChunkSizeRaw(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-xs text-navy tabular-nums focus:border-teal focus:bg-surface"
                  />
                </div>
                <div>
                  <label htmlFor="chunk-overlap" className="block text-[11px] font-semibold text-navy-muted mb-1">
                    Overlap (words)
                  </label>
                  <input
                    id="chunk-overlap"
                    type="number"
                    min={0}
                    value={overlapRaw}
                    onChange={(e) => setOverlapRaw(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-xs text-navy tabular-nums focus:border-teal focus:bg-surface"
                  />
                </div>
              </div>
            </div>

            {uploadError && <ErrorAlert error={uploadError} onDismiss={() => setUploadError(null)} />}

            {uploadNotice && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                  uploadNotice.duplicate
                    ? 'border-amber-border bg-amber-soft/70 text-amber-text'
                    : 'border-emerald-border bg-emerald-soft text-emerald-text'
                }`}
              >
                <div className="flex items-start gap-2">
                  <CopyCheck className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">
                      {uploadNotice.duplicate
                        ? `Duplicate PDF detected — reused record #${uploadNotice.doc.id} (${uploadNotice.doc.source})`
                        : `Uploaded "${uploadNotice.doc.source}" as record #${uploadNotice.doc.id}`}
                    </p>
                    <p className="font-mono text-[11px]">
                      {uploadNotice.doc.pages} pages · {uploadNotice.doc.chunks} chunks ·{' '}
                      {KIND_LABELS[uploadNotice.doc.kind]}
                      {uploadNotice.doc.empty_pages.length > 0
                        ? ` · Empty pages (no OCR): ${uploadNotice.doc.empty_pages.join(', ')}`
                        : ''}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isUploading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-sm font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
            >
              {isUploading && <Loader2 className="h-4 w-4 animate-spin" />}
              {isUploading ? 'Ingesting PDF…' : 'Ingest Document'}
            </button>

            <p className="text-[11px] text-slate-meta leading-relaxed">
              Extracted text and chunks persist locally in SQLite on port 8001. Blank-only PDFs are
              rejected with HTTP 422. Use trusted PDFs only.
            </p>
          </form>

          {/* Right column: Document list + search */}
          <div className="space-y-5 lg:col-span-7">
            {/* Search panel */}
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-editorial text-lg font-semibold text-navy">
                  Search Course Documents
                </h2>
                <span className="font-mono text-[11px] text-slate-meta">
                  {hybrid ? 'Hybrid (RRF)' : 'Offline BM25'}
                </span>
              </div>

              <form onSubmit={(e) => void handleSearch(e)} className="space-y-2.5">
                <div className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-meta" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search lecture notes, assignments, papers…"
                      className="w-full rounded-xl border border-border-subtle bg-canvas py-2 pl-9 pr-3 text-sm text-navy focus:border-teal focus:bg-surface"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSearching || !searchQuery.trim()}
                    className="rounded-xl bg-navy px-4 py-2 text-xs font-semibold text-canvas hover:bg-navy-soft disabled:opacity-50"
                  >
                    {isSearching ? 'Searching…' : 'Search'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-navy-muted">
                  <label className="inline-flex items-center gap-1.5">
                    <span>Top results</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={topK}
                      onChange={(e) => setTopK(e.target.value)}
                      className="w-14 rounded-md border border-border-subtle bg-canvas px-1.5 py-0.5 font-mono text-xs text-navy"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hybrid}
                      onChange={(e) => setHybrid(e.target.checked)}
                      className="accent-teal"
                    />
                    <span>Hybrid embeddings (requires local model)</span>
                  </label>
                </div>
              </form>

              {searchError && <ErrorAlert error={searchError} onDismiss={() => setSearchError(null)} />}

              {searchHits !== null && (
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1 thin-scroll">
                  {searchHits.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-meta">
                      No matching chunks found for &ldquo;{searchQuery}&rdquo;.
                    </p>
                  ) : (
                    searchHits.map((hit, idx) => (
                      <article
                        key={`${hit.document_id}-${hit.page}-${hit.start}-${idx}`}
                        className="rounded-xl border border-border-subtle bg-canvas/70 p-3.5 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-navy">
                            {hit.source}{' '}
                            <span className="font-mono text-teal-dark">
                              (doc #{hit.document_id}, p.{hit.page})
                            </span>
                          </span>
                          <span className="rounded-full bg-subtle px-2 py-0.5 font-mono text-navy-muted tabular-nums">
                            score {hit.score.toFixed(3)}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-navy-muted whitespace-pre-wrap">
                          {splitHighlightSegments(hit.text, searchQuery).map((seg, i) =>
                            seg.isMatch ? (
                              <mark key={i} className="rounded bg-[#FDE68A] px-0.5 text-navy">
                                {seg.text}
                              </mark>
                            ) : (
                              <span key={i}>{seg.text}</span>
                            ),
                          )}
                        </p>
                      </article>
                    ))
                  )}
                </div>
              )}
            </section>

            {/* Uploaded documents list */}
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial text-lg font-semibold text-navy">
                  Indexed Documents ({filteredDocs.length})
                </h2>

                <div className="flex flex-wrap gap-1 text-[11px]">
                  {(['all', 'notes', 'assignment', 'exam', 'syllabus'] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setKindFilter(key)}
                      className={`rounded-md px-2 py-1 font-medium transition-colors ${
                        kindFilter === key
                          ? 'bg-navy text-canvas'
                          : 'bg-canvas text-navy-muted hover:bg-subtle'
                      }`}
                    >
                      {key === 'all' ? 'All' : KIND_LABELS[key]}
                    </button>
                  ))}
                </div>
              </div>

              {filteredDocs.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-8 text-center text-xs text-slate-meta">
                  No documents indexed in this category yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {filteredDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/60 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-meta">#{doc.id}</span>
                          <span className="text-sm font-semibold text-navy truncate">{doc.source}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${KIND_STYLES[doc.kind]}`}
                          >
                            {KIND_LABELS[doc.kind]}
                          </span>
                          {doc.year && (
                            <span className="font-mono text-[11px] text-navy-muted">{doc.year}</span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-meta font-mono tabular-nums">
                          <span>{doc.pages} pages</span>
                          <span>· {doc.chunks} chunks</span>
                          {doc.empty_pages.length > 0 && (
                            <span className="inline-flex items-center gap-1 font-sans text-amber-text">
                              <AlertTriangle className="h-3 w-3" />
                              Empty pages (OCR needed): {doc.empty_pages.join(', ')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
