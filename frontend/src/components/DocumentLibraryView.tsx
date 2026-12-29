import {
  AlertTriangle,
  BookOpen,
  Check,
  CopyCheck,
  FileText,
  Loader2,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  aiSearchCourseDocuments,
  ApiError,
  deleteCourseDocument,
  fetchDocumentPages,
  patchCourseDocument,
  uploadCourseDocument,
} from '../lib/api';
import { formatBytes, MAX_PDF_BYTES } from '../lib/format';
import { splitHighlightSegments } from '../lib/search';
import {
  AiAvailability,
  CourseView,
  DocumentKind,
  DocumentView,
  EditableTopic,
  GraphResponse,
  PdfPage,
  PlanChangeResponse,
  SearchHit,
  SearchMode,
  StoredPage,
} from '../types/api';
import { CourseAnalysisPanel } from './CourseAnalysisPanel';
import { ErrorAlert } from './ErrorAlert';
import { LectureLibraryPanel } from './LectureLibraryPanel';
import { PdfReaderView } from './PdfReaderView';
import { RevisionExportPanel } from './RevisionExportPanel';

interface DocumentLibraryViewProps {
  course: CourseView | null;
  studentId?: string;
  documents: DocumentView[];
  graph: GraphResponse | null;
  aiStatus: AiAvailability | null;
  onDocumentsChanged: () => Promise<void>;
  onRefreshWorkspace?: () => Promise<void>;
  onPlanGenerated?: (change: PlanChangeResponse) => Promise<void>;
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
  studentId = '',
  documents,
  graph,
  aiStatus,
  onDocumentsChanged,
  onRefreshWorkspace,
  onPlanGenerated,
  pages,
  fileName,
  fileSizeBytes,
  existingTopics,
  onPagesLoaded,
  onClearDocument,
  onAddTopicToPlanner,
  onGoToPlanner,
}: DocumentLibraryViewProps) {
  const [mode, setMode] = useState<'library' | 'analysis' | 'lectures' | 'revision' | 'reader'>('library');
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Upload options
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [kind, setKind] = useState<DocumentKind>('notes');
  const [yearRaw, setYearRaw] = useState('');
  const [chunkSizeRaw, setChunkSizeRaw] = useState('200');
  const [overlapRaw, setOverlapRaw] = useState('30');
  const [useOcr, setUseOcr] = useState(true);
  const [progress, setProgress] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<DocumentView | null>(null);
  const [uploadError, setUploadError] = useState<ApiError | string | null>(null);

  // Edit / delete / stored pages viewer
  const [editingDocId, setEditingDocId] = useState<number | null>(null);
  const [editKind, setEditKind] = useState<DocumentKind>('notes');
  const [editYear, setEditYear] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [viewingDoc, setViewingDoc] = useState<DocumentView | null>(null);
  const [storedPages, setStoredPages] = useState<StoredPage[]>([]);
  const [loadingPages, setLoadingPages] = useState(false);
  const [expandedPage, setExpandedPage] = useState<number | null>(null);

  // Search (POST /ai/search supports bm25, dense, hybrid, filters & rerank)
  const [kindFilter, setKindFilter] = useState<'all' | DocumentKind>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<SearchMode>(
    aiStatus?.dense ? 'hybrid' : 'bm25',
  );
  const [searchKind, setSearchKind] = useState<'all' | DocumentKind>('all');
  const [searchYear, setSearchYear] = useState('');
  const [searchSource, setSearchSource] = useState('');
  const [rerank, setRerank] = useState(false);
  const [topK, setTopK] = useState('5');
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
          message: `Selected file (${formatBytes(selectedFile.size)}) exceeds the 100 MB limit.`,
          status: 413,
          kind: 'payload',
          actionHint: 'Use an unencrypted PDF of 100 MB or less and up to 500 pages.',
        }),
      );
      return;
    }

    const trimmedSource = sourceName.trim() || selectedFile.name.slice(0, 100);
    const parsedYear = yearRaw.trim() ? Number(yearRaw.trim()) : null;
    if (
      parsedYear !== null &&
      (!Number.isInteger(parsedYear) || parsedYear < 1000 || parsedYear > 9999)
    ) {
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
      setProgress('Uploading PDF locally');
      const doc = await uploadCourseDocument(course.id, selectedFile, {
        onProgress: setProgress,
        source: trimmedSource,
        kind,
        year: parsedYear,
        size,
        overlap,
        ocr: useOcr,
      });
      setUploadNotice(doc);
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

  const handleSaveDocEdit = async (docId: number) => {
    if (!course) return;
    setUploadError(null);
    const yearVal = editYear.trim() ? Number(editYear.trim()) : null;
    if (
      yearVal !== null &&
      (!Number.isInteger(yearVal) || yearVal < 1000 || yearVal > 9999)
    ) {
      setUploadError('Year must be 1000–9999 or blank.');
      return;
    }
    try {
      await patchCourseDocument(course.id, docId, { kind: editKind, year: yearVal });
      setEditingDocId(null);
      await onDocumentsChanged();
    } catch (err) {
      setUploadError(err instanceof ApiError ? err : 'Could not update document.');
    }
  };

  const handleDeleteDoc = async (docId: number) => {
    if (!course) return;
    setUploadError(null);
    try {
      await deleteCourseDocument(course.id, docId);
      setConfirmDeleteId(null);
      if (viewingDoc?.id === docId) {
        setViewingDoc(null);
        setStoredPages([]);
      }
      await onDocumentsChanged();
    } catch (err) {
      setUploadError(err instanceof ApiError ? err : 'Could not delete document.');
    }
  };

  const handleOpenPages = async (doc: DocumentView) => {
    if (!course) return;
    setViewingDoc(doc);
    setStoredPages([]);
    setExpandedPage(null);
    setLoadingPages(true);
    setUploadError(null);
    try {
      const result = await fetchDocumentPages(course.id, doc.id);
      setStoredPages(result);
    } catch (err) {
      setUploadError(err instanceof ApiError ? err : 'Could not load extracted pages.');
    } finally {
      setLoadingPages(false);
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
      const hits = await aiSearchCourseDocuments(course.id, {
        text: q,
        mode: searchMode,
        k: Math.min(50, Math.max(1, Number(topK) || 5)),
        kind: searchKind === 'all' ? null : searchKind,
        year: searchYear.trim() ? Number(searchYear.trim()) : null,
        source: searchSource.trim() || null,
        rerank,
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-editorial text-2xl font-semibold text-navy">Document Library</h1>
          <p className="text-xs text-slate-meta">
            Manage indexed PDFs, browse extracted pages/chunks, and run{' '}
            {aiStatus?.dense ? 'MiniLM semantic/hybrid' : 'BM25'} search.
          </p>
        </div>

        <div className="flex flex-wrap rounded-lg border border-border-subtle bg-surface p-0.5 text-xs font-medium">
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
            onClick={() => setMode('analysis')}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              mode === 'analysis' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            Course Analysis
          </button>
          <button
            type="button"
            onClick={() => setMode('lectures')}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              mode === 'lectures' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            Lectures
          </button>
          <button
            type="button"
            onClick={() => setMode('revision')}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              mode === 'revision' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            Revision Exports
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
          Create or select a course in the bar above to upload documents, import lectures, or export
          revision notes.
        </div>
      ) : mode === 'analysis' ? (
        <CourseAnalysisPanel
          course={course}
          studentId={studentId}
          documents={documents}
          aiStatus={aiStatus}
          onRefreshWorkspace={onRefreshWorkspace}
          onPlanGenerated={onPlanGenerated}
          onOpenDocumentPages={(docId) => {
            const target = documents.find((d) => d.id === docId);
            if (!target) return;
            setMode('library');
            void handleOpenPages(target);
          }}
          onOpenReader={() => setMode('reader')}
          onOpenRevision={() => setMode('revision')}
        />
      ) : mode === 'lectures' ? (
        <LectureLibraryPanel
          course={course}
          graph={graph}
          onDocumentsChanged={onDocumentsChanged}
        />
      ) : mode === 'revision' ? (
        <RevisionExportPanel course={course} graph={graph} />
      ) : (
        <div className="space-y-5">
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
                    : 'Digital or scanned PDF · max 100 MB, 500 pages'}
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

                <label className="flex items-start gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-[11px] text-navy-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useOcr}
                    onChange={(e) => setUseOcr(e.target.checked)}
                    className="mt-0.5 accent-teal"
                  />
                  <span>
                    Automatically run local Windows OCR where text is unavailable.
                    Re-upload to retry unindexed pages. Check equations against the source.
                  </span>
                </label>
              </div>

              {isUploading && (
                <p role="status" className="rounded-lg border border-teal-border bg-teal-soft/50 px-3 py-2 text-[11px] text-navy">
                  {progress}... Large scans may take several minutes.
                </p>
              )}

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
                          ? `Already in library — reused "${uploadNotice.source}"`
                          : `Added "${uploadNotice.source}" to your course`}
                      </p>
                      {uploadNotice.warnings?.map((warning) => (
                        <p role="alert" key={warning}>{warning}</p>
                      ))}
                      <p className="font-mono text-[11px]">
                        {uploadNotice.ocr_pages?.length
                          ? 'Local OCR recovered text on ' + uploadNotice.ocr_pages.length + ' pages. '
                          : ''}
                        {uploadNotice.pages} pages · {uploadNotice.chunks} chunks ·{' '}
                        {KIND_LABELS[uploadNotice.kind]}
                        {uploadNotice.empty_pages.length > 0
                          ? ` · No text indexed on pages: ${uploadNotice.empty_pages.join(', ')}`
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
            </form>

            {/* Right column: MiniLM Search + Indexed Documents */}
            <div className="space-y-5 lg:col-span-7">
              <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-editorial text-lg font-semibold text-navy">
                    Semantic &amp; Keyword Search
                  </h2>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      aiStatus?.dense
                        ? 'bg-emerald-soft text-emerald-text border border-emerald-border'
                        : 'bg-subtle text-slate-meta'
                    }`}
                  >
                    {aiStatus?.dense ? 'Smart + keyword search ready' : 'Keyword search only'}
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
                        placeholder="Search course chunks…"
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

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-[11px]">
                    <select
                      aria-label="Search mode"
                      value={searchMode}
                      onChange={(e) => setSearchMode(e.target.value as SearchMode)}
                      className="rounded-lg border border-border-subtle bg-canvas px-2 py-1 text-navy"
                    >
                      <option value="bm25">Keyword (exact)</option>
                      <option value="dense">Meaning-based</option>
                      <option value="hybrid">Hybrid (recommended)</option>
                    </select>

                    <select
                      aria-label="Filter by document kind"
                      value={searchKind}
                      onChange={(e) => setSearchKind(e.target.value as 'all' | DocumentKind)}
                      className="rounded-lg border border-border-subtle bg-canvas px-2 py-1 text-navy"
                    >
                      <option value="all">All kinds</option>
                      <option value="notes">Notes</option>
                      <option value="assignment">Assignment</option>
                      <option value="exam">Exam</option>
                      <option value="syllabus">Syllabus</option>
                    </select>

                    <input
                      type="number"
                      aria-label="Filter by year"
                      placeholder="Year"
                      value={searchYear}
                      onChange={(e) => setSearchYear(e.target.value)}
                      className="rounded-lg border border-border-subtle bg-canvas px-2 py-1 font-mono text-navy"
                    />

                    <input
                      type="text"
                      aria-label="Exact source filter"
                      placeholder="Exact source"
                      value={searchSource}
                      onChange={(e) => setSearchSource(e.target.value)}
                      className="rounded-lg border border-border-subtle bg-canvas px-2 py-1 text-navy"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-navy-muted">
                    <label className="inline-flex items-center gap-1.5">
                      <span>Top k</span>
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
                        checked={rerank}
                        onChange={(e) => setRerank(e.target.checked)}
                        className="accent-teal"
                      />
                      <span>
                        Rerank {aiStatus?.reranker ? '(ready)' : '(not configured)'}
                      </span>
                    </label>
                  </div>
                </form>

                {searchError && <ErrorAlert error={searchError} onDismiss={() => setSearchError(null)} />}

                {searchHits !== null && (
                  <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1 thin-scroll">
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
                                (doc #{hit.document_id}, p.{hit.page}, word {hit.start})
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

              {/* Indexed documents list with Edit / Delete / View Pages */}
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
                    {filteredDocs.map((doc) => {
                      const isEditing = editingDocId === doc.id;
                      const isDeleting = confirmDeleteId === doc.id;
                      return (
                        <div
                          key={doc.id}
                          className="rounded-xl border border-border-subtle bg-canvas/60 px-3.5 py-2.5 space-y-2"
                        >
                          {isEditing ? (
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-semibold text-navy">{doc.source}</span>
                              <select
                                aria-label="Edit document kind"
                                value={editKind}
                                onChange={(e) => setEditKind(e.target.value as DocumentKind)}
                                className="rounded border border-border-strong bg-surface px-2 py-1 text-xs"
                              >
                                <option value="notes">Notes</option>
                                <option value="assignment">Assignment</option>
                                <option value="exam">Exam</option>
                                <option value="syllabus">Syllabus</option>
                              </select>
                              <input
                                type="number"
                                aria-label="Edit document year"
                                placeholder="Year"
                                value={editYear}
                                onChange={(e) => setEditYear(e.target.value)}
                                className="w-20 rounded border border-border-strong bg-surface px-2 py-1 font-mono text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => void handleSaveDocEdit(doc.id)}
                                className="rounded bg-teal px-2 py-1 text-canvas font-semibold inline-flex items-center gap-1"
                              >
                                <Check className="h-3 w-3" /> Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDocId(null)}
                                className="rounded bg-subtle px-2 py-1 text-navy-muted"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[11px] text-slate-meta">
                                    #{doc.id}
                                  </span>
                                  <span className="text-sm font-semibold text-navy truncate">
                                    {doc.source}
                                  </span>
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${KIND_STYLES[doc.kind]}`}
                                  >
                                    {KIND_LABELS[doc.kind]}
                                  </span>
                                  {doc.transcript && (
                                    <span className="rounded-full border border-teal-border bg-teal-soft px-2 py-0.5 text-[10px] font-semibold text-teal-dark">
                                      Transcript
                                    </span>
                                  )}
                                  {doc.year && (
                                    <span className="font-mono text-[11px] text-navy-muted">
                                      {doc.year}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-meta font-mono tabular-nums">
                                  <span>{doc.pages} pages</span>
                                  <span>· {doc.chunks} chunks</span>
                                  {doc.empty_pages.length > 0 && (
                                    <span className="inline-flex items-center gap-1 font-sans text-amber-text">
                                      <AlertTriangle className="h-3 w-3" />
                                      No text indexed on pages: {doc.empty_pages.join(', ')}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleOpenPages(doc)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] font-medium text-navy hover:border-teal"
                                >
                                  <BookOpen className="h-3 w-3" />
                                  Pages
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Edit ${doc.source}`}
                                  onClick={() => {
                                    setEditingDocId(doc.id);
                                    setEditKind(doc.kind);
                                    setEditYear(doc.year !== null ? String(doc.year) : '');
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded p-1 text-slate-meta hover:bg-subtle hover:text-navy"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${doc.source}`}
                                  onClick={() => {
                                    setConfirmDeleteId(doc.id);
                                    setEditingDocId(null);
                                  }}
                                  className="rounded p-1 text-slate-meta hover:bg-crimson-soft hover:text-crimson-text"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          )}

                          {isDeleting && (
                            <div className="flex items-center gap-2 border-t border-border-subtle pt-2 text-[11px]">
                              <span className="text-crimson-text font-medium">
                                Remove document #{doc.id}?
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleDeleteDoc(doc.id)}
                                className="rounded bg-crimson-text px-2 py-0.5 font-semibold text-canvas"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded border border-border-strong bg-surface px-2 py-0.5 text-navy"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* Extracted pages & chunks inspector */}
          {viewingDoc && (
            <section className="rounded-2xl border border-teal-border bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-lg font-semibold text-navy">
                    Extracted Text &amp; Chunks: {viewingDoc.source} (#{viewingDoc.id})
                  </h2>
                  <p className="text-xs text-slate-meta">
                    Read-only extracted text and searchable passages preserved from your uploaded
                    PDF.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('revision')}
                    className="rounded-lg border border-teal-border bg-teal-soft px-2.5 py-1 text-xs font-medium text-teal-dark hover:bg-teal hover:text-canvas"
                  >
                    Formula Scratchpad
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewingDoc(null);
                      setStoredPages([]);
                    }}
                    className="rounded-lg border border-border-subtle px-2.5 py-1 text-xs text-navy-muted hover:text-navy"
                  >
                    Close
                  </button>
                </div>
              </div>

              {loadingPages ? (
                <div className="flex items-center gap-2 py-6 text-xs text-slate-meta">
                  <Loader2 className="h-4 w-4 animate-spin text-teal" />
                  Loading stored pages…
                </div>
              ) : (
                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1 thin-scroll">
                  {storedPages.map((p) => {
                    const isEmpty = !p.text.trim();
                    const isChunksOpen = expandedPage === p.page;
                    return (
                      <article
                        key={p.page}
                        className={`rounded-xl border p-4 space-y-2 ${
                          isEmpty
                            ? 'border-amber-border bg-amber-soft/30'
                            : 'border-border-subtle bg-canvas/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded bg-navy px-2 py-0.5 font-mono text-[11px] font-semibold text-canvas">
                            Page {p.page}
                          </span>
                          <div className="flex items-center gap-2 text-[11px]">
                            {isEmpty && (
                              <span className="text-amber-text font-medium">
                                Blank page · OCR needed
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedPage(isChunksOpen ? null : p.page)}
                              className="rounded border border-border-subtle bg-surface px-2 py-0.5 font-mono text-navy-muted hover:text-navy"
                            >
                              {isChunksOpen ? 'Hide' : 'Show'} {p.chunks.length} chunk
                              {p.chunks.length === 1 ? '' : 's'}
                            </button>
                          </div>
                        </div>

                        {!isEmpty && (
                          <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-navy">
                            {p.text}
                          </pre>
                        )}

                        {isChunksOpen && (
                          <div className="space-y-1.5 border-t border-border-subtle pt-2">
                            {p.chunks.map((chunk, ci) => (
                              <div
                                key={`${chunk.start}-${ci}`}
                                className="rounded-lg border border-border-subtle bg-surface p-2.5 text-[11px]"
                              >
                                <span className="font-mono text-teal-dark font-semibold">
                                  word offset {chunk.start}
                                </span>
                                <p className="mt-1 text-navy-muted whitespace-pre-wrap">
                                  {chunk.text}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
