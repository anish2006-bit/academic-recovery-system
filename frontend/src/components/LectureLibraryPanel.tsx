import {
  AlertTriangle,
  ExternalLink,
  FileAudio,
  FileText,
  Loader2,
  PlayCircle,
  Search,
  Upload,
  Youtube,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  ApiError,
  importYouTubeLecture,
  recommendLectures,
  uploadLectureRecording,
  uploadLectureTranscript,
} from '../lib/api';
import { buildYouTubeTimestampUrl, formatSeconds } from '../lib/downloads';
import { formatBytes } from '../lib/format';
import { CourseView, DocumentView, GraphResponse, SearchHit } from '../types/api';
import { ErrorAlert } from './ErrorAlert';

const MAX_RECORDING_BYTES = 100 * 1024 * 1024; // 100 MiB backend limit

interface LectureLibraryPanelProps {
  course: CourseView;
  graph: GraphResponse | null;
  onDocumentsChanged: () => Promise<void>;
}

export function LectureLibraryPanel({
  course,
  graph,
  onDocumentsChanged,
}: LectureLibraryPanelProps) {
  const [ingestMode, setIngestMode] = useState<'transcript' | 'youtube' | 'recording'>('transcript');
  const transcriptFileRef = useRef<HTMLInputElement | null>(null);
  const recordingFileRef = useRef<HTMLInputElement | null>(null);

  // Manual transcript state
  const [sourceName, setSourceName] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [transcriptText, setTranscriptText] = useState('');
  const [transcriptFileName, setTranscriptFileName] = useState<string | null>(null);

  // YouTube import state
  const [ytLanguage, setYtLanguage] = useState('en');
  const [offerManualFallback, setOfferManualFallback] = useState(false);

  // Recording upload state
  const [recordingFile, setRecordingFile] = useState<File | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [importError, setImportError] = useState<ApiError | string | null>(null);
  const [importSuccess, setImportSuccess] = useState<DocumentView | null>(null);

  // Timestamp recommendations state
  const topicNames = graph?.nodes.map((n) => n.name) ?? [];
  const [recTopic, setRecTopic] = useState(topicNames[0] ?? '');
  const [recK, setRecK] = useState('5');
  const [isRecommending, setIsRecommending] = useState(false);
  const [recError, setRecError] = useState<ApiError | string | null>(null);
  const [recommendations, setRecommendations] = useState<SearchHit[] | null>(null);

  const handleTranscriptFile = async (file: File | undefined) => {
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    try {
      const content = await file.text();
      setTranscriptText(content);
      setTranscriptFileName(file.name);
      if (!sourceName.trim()) {
        setSourceName(file.name.replace(/\.[^.]+$/, '').slice(0, 100));
      }
    } catch {
      setImportError('Could not read the selected transcript file as UTF-8 text.');
    }
  };

  const handleManualTranscriptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    setImportSuccess(null);
    setOfferManualFallback(false);

    const cleanSource = sourceName.trim();
    if (!cleanSource) {
      setImportError('Enter a lecture source label (1–100 characters).');
      return;
    }
    if (!transcriptText.trim()) {
      setImportError('Paste transcript text or choose a .txt, .srt, or .vtt file.');
      return;
    }

    setIsSubmitting(true);
    try {
      const doc = await uploadLectureTranscript(course.id, transcriptText, {
        source: cleanSource,
        url: youtubeUrl.trim() || null,
      });
      setImportSuccess(doc);
      setTranscriptText('');
      setTranscriptFileName(null);
      await onDocumentsChanged();
    } catch (err) {
      setImportError(err instanceof ApiError ? err : 'Transcript import failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleYouTubeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    setImportSuccess(null);
    setOfferManualFallback(false);

    const cleanSource = sourceName.trim();
    const cleanUrl = youtubeUrl.trim();
    if (!cleanSource || !cleanUrl) {
      setImportError('Provide both a source label and a YouTube video URL.');
      return;
    }

    setIsSubmitting(true);
    try {
      const doc = await importYouTubeLecture(course.id, {
        url: cleanUrl,
        source: cleanSource,
        language: ytLanguage.trim() || 'en',
      });
      setImportSuccess(doc);
      await onDocumentsChanged();
    } catch (err) {
      const parsed = err instanceof ApiError ? err : null;
      setImportError(parsed ?? 'YouTube caption import failed.');
      if (parsed && (parsed.status === 422 || parsed.status === 503)) {
        setOfferManualFallback(true);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRecordingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    setImportSuccess(null);

    const cleanSource = sourceName.trim();
    if (!cleanSource) {
      setImportError('Enter a lecture source label before uploading a recording.');
      return;
    }
    if (!recordingFile) {
      setImportError('Choose an audio or video recording file.');
      return;
    }
    if (recordingFile.size > MAX_RECORDING_BYTES) {
      setImportError(
        new ApiError({
          message: `Selected file (${formatBytes(recordingFile.size)}) exceeds the 100 MiB recording limit.`,
          status: 413,
          kind: 'payload',
          actionHint: 'Trim or compress the recording locally (max 100 MiB and 3 hours).',
        }),
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const bytes = await recordingFile.arrayBuffer();
      const doc = await uploadLectureRecording(course.id, bytes, cleanSource);
      setImportSuccess(doc);
      setRecordingFile(null);
      await onDocumentsChanged();
    } catch (err) {
      setImportError(err instanceof ApiError ? err : 'Recording upload failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRecommend = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = recTopic.trim();
    if (!query) return;
    setIsRecommending(true);
    setRecError(null);
    try {
      const hits = await recommendLectures(course.id, query, Number(recK) || 5);
      setRecommendations(hits);
    } catch (err) {
      setRecError(err instanceof ApiError ? err : 'Could not fetch lecture recommendations.');
    } finally {
      setIsRecommending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left: Ingestion */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-6 space-y-4">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-navy">
            Import Lecture Transcript or Recording
          </h2>
          <p className="text-xs text-slate-meta">
            Successful imports are indexed as course documents with segment timestamps.
          </p>
        </div>

        <div className="flex flex-wrap rounded-lg border border-border-subtle bg-canvas p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setIngestMode('transcript');
              setImportError(null);
              setOfferManualFallback(false);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
              ingestMode === 'transcript' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Manual Transcript
          </button>
          <button
            type="button"
            onClick={() => {
              setIngestMode('youtube');
              setImportError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
              ingestMode === 'youtube' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            <Youtube className="h-3.5 w-3.5" />
            YouTube Captions
          </button>
          <button
            type="button"
            onClick={() => {
              setIngestMode('recording');
              setImportError(null);
              setOfferManualFallback(false);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
              ingestMode === 'recording' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            <FileAudio className="h-3.5 w-3.5" />
            Audio / Video
          </button>
        </div>

        {importError && <ErrorAlert error={importError} onDismiss={() => setImportError(null)} />}

        {offerManualFallback && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-border bg-amber-soft/60 px-3.5 py-2.5 text-xs text-amber-text">
            <span>
              YouTube captions are unavailable without backend authorization. Import a local SRT,
              VTT, or timestamped text transcript instead.
            </span>
            <button
              type="button"
              onClick={() => {
                setIngestMode('transcript');
                setOfferManualFallback(false);
              }}
              className="rounded-lg border border-amber-border bg-surface px-2.5 py-1 font-semibold text-navy"
            >
              Switch to Manual Transcript
            </button>
          </div>
        )}

        {importSuccess && (
          <div className="rounded-xl border border-emerald-border bg-emerald-soft px-3.5 py-2.5 text-xs text-emerald-text space-y-0.5">
            <p className="font-semibold">
              {importSuccess.duplicate
                ? `Duplicate lecture reused as record #${importSuccess.id} (${importSuccess.source})`
                : `Imported "${importSuccess.source}" as record #${importSuccess.id}`}
            </p>
            <p className="font-mono text-[11px]">
              {importSuccess.pages} segment{importSuccess.pages === 1 ? '' : 's'} ·{' '}
              {importSuccess.chunks} chunk{importSuccess.chunks === 1 ? '' : 's'}
              {importSuccess.transcript ? ' · transcript' : ''}
            </p>
          </div>
        )}

        <div className="space-y-3 text-xs">
          <label className="block space-y-1 text-navy-muted">
            <span className="font-semibold">Lecture source label</span>
            <input
              type="text"
              maxLength={100}
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder="e.g. Lecture 1 — Lagrangian Mechanics"
              className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-sm text-navy focus:border-teal focus:bg-surface"
            />
          </label>

          {ingestMode === 'transcript' && (
            <form onSubmit={(e) => void handleManualTranscriptSubmit(e)} className="space-y-3">
              <label className="block space-y-1 text-navy-muted">
                <span className="font-semibold">Optional YouTube URL (for timestamp links)</span>
                <input
                  type="url"
                  maxLength={500}
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-navy focus:border-teal focus:bg-surface"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-border-strong bg-canvas px-3.5 py-3">
                <input
                  ref={transcriptFileRef}
                  type="file"
                  accept=".txt,.srt,.vtt,text/plain"
                  aria-label="Choose transcript file"
                  className="hidden"
                  onChange={(e) => {
                    void handleTranscriptFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <div className="text-[11px] text-slate-meta">
                  {transcriptFileName ? (
                    <span className="font-mono text-navy">{transcriptFileName} loaded</span>
                  ) : (
                    'Load .txt, .srt, or .vtt locally (UTF-8, 1–10,000 chronological segments)'
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => transcriptFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-2.5 py-1 text-xs font-medium text-navy hover:border-teal"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Load File
                </button>
              </div>

              <label className="block space-y-1 text-navy-muted">
                <span className="font-semibold">Transcript content</span>
                <textarea
                  rows={6}
                  value={transcriptText}
                  onChange={(e) => setTranscriptText(e.target.value)}
                  placeholder={'[00:00] Today we define force and momentum.\n[01:25] Work is the line integral of force along a path.'}
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 font-mono text-[11px] leading-relaxed text-navy focus:border-teal focus:bg-surface"
                />
              </label>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Import Manual Transcript
              </button>
            </form>
          )}

          {ingestMode === 'youtube' && (
            <form onSubmit={(e) => void handleYouTubeSubmit(e)} className="space-y-3">
              <div className="flex items-start gap-2 rounded-xl border border-amber-border bg-amber-soft/50 px-3 py-2 text-[11px] text-amber-text">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>
                  Requires backend <span className="font-mono">YOUTUBE_CAPTION_TOKEN</span> and{' '}
                  <span className="font-mono">YOUTUBE_ACCOUNT_ID</span>. Public playback alone does
                  not grant caption download access.
                </span>
              </div>

              <label className="block space-y-1 text-navy-muted">
                <span className="font-semibold">YouTube video URL</span>
                <input
                  type="url"
                  maxLength={500}
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-navy focus:border-teal focus:bg-surface"
                />
              </label>

              <label className="block space-y-1 text-navy-muted">
                <span className="font-semibold">Caption language code</span>
                <input
                  type="text"
                  maxLength={15}
                  value={ytLanguage}
                  onChange={(e) => setYtLanguage(e.target.value)}
                  placeholder="en"
                  className="w-32 rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 font-mono text-xs text-navy"
                />
              </label>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Fetch Authorized YouTube Captions
              </button>
            </form>
          )}

          {ingestMode === 'recording' && (
            <form onSubmit={(e) => void handleRecordingSubmit(e)} className="space-y-3">
              <div className="rounded-xl border border-amber-border bg-amber-soft/50 px-3 py-2.5 text-[11px] text-amber-text space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>Optional local Faster-Whisper transcription</span>
                </div>
                <p>
                  Not installed by default. Requires backend{' '}
                  <span className="font-mono">requirements-speech.txt</span> and a local{' '}
                  <span className="font-mono">WHISPER_MODEL_DIR</span> CTranslate2 model (
                  <span className="font-mono">model.bin</span>,{' '}
                  <span className="font-mono">tokenizer.json</span>,{' '}
                  <span className="font-mono">config.json</span>). Limit: 100 MiB and 3 hours.
                  Temporary media is deleted after processing; returns HTTP 503 if unconfigured or
                  429 when busy.
                </p>
              </div>

              <div className="rounded-xl border border-dashed border-border-strong bg-canvas p-4 text-center space-y-2">
                <input
                  ref={recordingFileRef}
                  type="file"
                  accept="audio/*,video/*"
                  aria-label="Choose audio or video recording"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setRecordingFile(f);
                      if (!sourceName.trim()) {
                        setSourceName(f.name.replace(/\.[^.]+$/, '').slice(0, 100));
                      }
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => recordingFileRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg bg-navy px-3.5 py-2 text-xs font-semibold text-canvas hover:bg-navy-soft"
                >
                  <FileAudio className="h-3.5 w-3.5" />
                  {recordingFile ? 'Change Recording' : 'Choose Audio / Video'}
                </button>
                <p className="text-[11px] text-slate-meta truncate">
                  {recordingFile
                    ? `${recordingFile.name} (${formatBytes(recordingFile.size)})`
                    : 'Raw upload (application/octet-stream) · max 100 MiB, 3h duration'}
                </p>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !recordingFile}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Upload &amp; Transcribe Recording
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Right: Timestamp Recommendations */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-6 space-y-4">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-navy">
            Lecture Timestamp Recommendations
          </h2>
          <p className="text-xs text-slate-meta">
            Find ranked lecture segments matching a topic. External YouTube links open only when
            clicked; no remote players load automatically.
          </p>
        </div>

        <form onSubmit={(e) => void handleRecommend(e)} className="flex flex-wrap gap-2 text-xs">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-meta" />
            <input
              type="text"
              list="lecture-topic-suggestions"
              maxLength={100}
              value={recTopic}
              onChange={(e) => setRecTopic(e.target.value)}
              placeholder="Topic, e.g. Force or Hamiltonian"
              aria-label="Topic for lecture timestamp recommendations"
              className="w-full rounded-xl border border-border-subtle bg-canvas py-2 pl-8 pr-3 text-sm text-navy focus:border-teal focus:bg-surface"
            />
            <datalist id="lecture-topic-suggestions">
              {topicNames.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <label className="inline-flex items-center gap-1 text-navy-muted">
            <span>k</span>
            <input
              type="number"
              min={1}
              max={20}
              value={recK}
              onChange={(e) => setRecK(e.target.value)}
              className="w-14 rounded-lg border border-border-subtle bg-canvas px-2 py-2 font-mono text-xs text-navy"
            />
          </label>
          <button
            type="submit"
            disabled={isRecommending || !recTopic.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 text-xs font-semibold text-canvas hover:bg-navy-soft disabled:opacity-50"
          >
            {isRecommending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Find Clips
          </button>
        </form>

        {recError && <ErrorAlert error={recError} onDismiss={() => setRecError(null)} />}

        {recommendations === null ? (
          <div className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-8 text-center text-xs text-slate-meta">
            Import a timestamped transcript and search a topic to view clickable lecture moments.
          </div>
        ) : recommendations.length === 0 ? (
          <p className="rounded-xl border border-border-subtle bg-canvas px-4 py-6 text-center text-xs text-slate-meta">
            No matching lecture segments found for &ldquo;{recTopic}&rdquo;.
          </p>
        ) : (
          <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1 thin-scroll">
            {recommendations.map((hit, idx) => {
              const ytLink = buildYouTubeTimestampUrl(hit.video_id, hit.start_seconds);
              const hasStart = hit.start_seconds !== null && hit.start_seconds !== undefined;
              const hasEnd = hit.end_seconds !== null && hit.end_seconds !== undefined;
              return (
                <article
                  key={`${hit.document_id}-${hit.page}-${hit.start}-${idx}`}
                  className="rounded-xl border border-border-subtle bg-canvas/70 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <PlayCircle className="h-3.5 w-3.5 text-teal shrink-0" />
                      <span className="font-semibold text-navy">{hit.source}</span>
                      <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-navy-muted">
                        seg {hit.page} · word {hit.start}
                      </span>
                    </div>
                    <span className="rounded-full bg-subtle px-2 py-0.5 font-mono text-[10px] text-navy-muted tabular-nums">
                      score {hit.score.toFixed(3)}
                    </span>
                  </div>

                  <p className="leading-relaxed text-navy-muted whitespace-pre-wrap">{hit.text}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                    <span className="font-mono text-teal-dark tabular-nums">
                      {hasStart
                        ? hasEnd
                          ? `${formatSeconds(hit.start_seconds)} – ${formatSeconds(hit.end_seconds)}`
                          : `Starts at ${formatSeconds(hit.start_seconds)}`
                        : 'No timestamp recorded'}
                    </span>
                    {ytLink && (
                      <a
                        href={ytLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-border bg-teal-soft px-2.5 py-1 font-semibold text-teal-dark hover:bg-teal hover:text-canvas transition-colors"
                      >
                        Open on YouTube at {formatSeconds(hit.start_seconds ?? 0)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
