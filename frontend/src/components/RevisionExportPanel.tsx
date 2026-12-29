import { AlertTriangle, Download, FileCode, FileDown, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { ApiError, downloadRevisionExport } from '../lib/api';
import { sanitizeFilenameSegment, saveBlobDownload } from '../lib/downloads';
import { CourseView, GraphResponse, RevisionMode } from '../types/api';
import { ErrorAlert } from './ErrorAlert';
import { MathText } from './MathText';

interface RevisionExportPanelProps {
  course: CourseView;
  graph: GraphResponse | null;
}

export function RevisionExportPanel({ course, graph }: RevisionExportPanelProps) {
  const topicNames = graph?.nodes.map((n) => n.name) ?? [];
  const [topic, setTopic] = useState(topicNames[0] ?? '');
  const [mode, setMode] = useState<RevisionMode>('notes');
  const [generateFlag, setGenerateFlag] = useState(false);

  const [isLoadingTex, setIsLoadingTex] = useState(false);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [texPreview, setTexPreview] = useState<string | null>(null);
  const [texFilename, setTexFilename] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | string | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  // Client-only OCR / formula draft correction workspace
  const [draftText, setDraftText] = useState('');

  const handleLoadTex = async (downloadImmediately: boolean, preserveNotice = false) => {
    const cleanTopic = topic.trim();
    if (!cleanTopic) {
      setError('Enter or select a topic name first.');
      return;
    }
    setIsLoadingTex(true);
    setError(null);
    if (!preserveNotice) {
      setPdfNotice(null);
    }
    try {
      const result = await downloadRevisionExport(course.id, {
        topic: cleanTopic,
        mode,
        format: 'tex',
        generate: generateFlag,
      });
      const text = await result.blob.text();
      setTexPreview(text);
      setTexFilename(result.filename);
      if (downloadImmediately) {
        saveBlobDownload(result.blob, result.filename);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Could not fetch LaTeX revision export.');
    } finally {
      setIsLoadingTex(false);
    }
  };

  const handleDownloadPdf = async () => {
    const cleanTopic = topic.trim();
    if (!cleanTopic) {
      setError('Enter or select a topic name first.');
      return;
    }
    setIsLoadingPdf(true);
    setError(null);
    setPdfNotice(null);
    try {
      const result = await downloadRevisionExport(course.id, {
        topic: cleanTopic,
        mode,
        format: 'pdf',
        generate: generateFlag,
      });
      saveBlobDownload(result.blob, result.filename);
      setPdfNotice(`Downloaded ${result.filename} via local Tectonic.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setPdfNotice(
          'Local PDF compilation is not enabled on this computer. Loaded the LaTeX (.tex) source below so you can save or compile it locally.',
        );
        await handleLoadTex(false, true);
      } else {
        setError(err instanceof ApiError ? err : 'PDF export failed.');
      }
    } finally {
      setIsLoadingPdf(false);
    }
  };

  const handleDownloadDraft = () => {
    if (!draftText.trim()) return;
    const blob = new Blob([draftText], { type: 'application/x-tex;charset=utf-8' });
    saveBlobDownload(blob, `${sanitizeFilenameSegment(topic || 'formula-draft')}-reviewed.tex`);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left: Revision TeX / PDF Export */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-7 space-y-4">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-navy">
            Cited LaTeX Revision Notes &amp; Formula Sheets
          </h2>
          <p className="text-xs text-slate-meta">
            Exports structured <span className="font-mono">.tex</span> (and optional offline{' '}
            <span className="font-mono">.pdf</span> via Tectonic) with source page and lecture
            timestamp citations preserved.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          <label className="space-y-1 text-navy-muted">
            <span className="font-semibold">Topic</span>
            <input
              type="text"
              list="revision-topic-suggestions"
              maxLength={100}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Force"
              className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-sm text-navy focus:border-teal focus:bg-surface"
            />
            <datalist id="revision-topic-suggestions">
              {topicNames.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>

          <label className="space-y-1 text-navy-muted">
            <span className="font-semibold">Export mode</span>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as RevisionMode)}
              className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-2 text-xs font-medium text-navy"
            >
              <option value="notes">notes — Revision summary notes</option>
              <option value="formulas">formulas — Formula sheet</option>
              <option value="examples">examples — Worked examples</option>
            </select>
          </label>
        </div>

        <label className="flex items-start gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-[11px] text-navy-muted cursor-pointer">
          <input
            type="checkbox"
            checked={generateFlag}
            onChange={(e) => setGenerateFlag(e.target.checked)}
            className="mt-0.5 accent-teal"
          />
          <span>
            Allow optional local generation (<span className="font-mono">generate=true</span>).
            Leave unchecked for pure citation-preserving extraction.
          </span>
        </label>

        {error && <ErrorAlert error={error} onDismiss={() => setError(null)} />}

        {pdfNotice && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-border bg-amber-soft/60 px-3.5 py-2.5 text-xs text-amber-text">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{pdfNotice}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isLoadingTex || !topic.trim()}
            onClick={() => void handleLoadTex(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-canvas px-3.5 py-2 text-xs font-semibold text-navy hover:bg-subtle disabled:opacity-50"
          >
            {isLoadingTex ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileCode className="h-3.5 w-3.5" />
            )}
            Preview .tex
          </button>
          <button
            type="button"
            disabled={isLoadingTex || !topic.trim()}
            onClick={() => void handleLoadTex(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal px-3.5 py-2 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download .tex
          </button>
          <button
            type="button"
            disabled={isLoadingPdf || !topic.trim()}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3.5 py-2 text-xs font-semibold text-canvas hover:bg-navy-soft disabled:opacity-50"
          >
            {isLoadingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            Download .pdf (Tectonic)
          </button>
        </div>

        <p className="text-[11px] text-slate-meta">
          PDF export requires backend <span className="font-mono">ENABLE_LOCAL_PDF=1</span> and
          cached Tectonic assets; if unavailable (HTTP 503), the app falls back to{' '}
          <span className="font-mono">.tex</span>.
        </p>

        {texPreview !== null && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-meta font-mono">
              <span>{texFilename ?? 'revision.tex'}</span>
              <span>{texPreview.length} chars</span>
            </div>
            <pre className="max-h-[380px] overflow-auto rounded-xl border border-border-subtle bg-canvas p-3.5 font-mono text-[11px] leading-relaxed text-navy whitespace-pre-wrap thin-scroll">
              {texPreview}
            </pre>
          </div>
        )}
      </section>

      {/* Right: OCR Limitations & Manual Draft Review */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-5 space-y-4">
        <div className="rounded-xl border border-amber-border bg-amber-soft/55 p-3.5 text-xs text-amber-text space-y-1.5">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>OCR Equation Limitations (Measured)</span>
          </div>
          <p className="leading-relaxed">
            In the repository&rsquo;s synthetic printed Cambria Math test (
            <span className="font-mono">experiments/results/ocr_academic.json</span>), Windows OCR
            matched <strong>3/3 text lines</strong> exactly but <strong>0/3 equations</strong>:
            exponents (like <span className="font-mono">mc²</span>), integral signs, and symbols (
            <span className="font-mono">Δ</span>) were flattened or altered. Always check the
            original PDF page and treat extracted formulas as drafts.
          </p>
        </div>

        <div className="space-y-2 text-xs">
          <h3 className="font-editorial text-base font-semibold text-navy">
            Local Formula Review &amp; Correction Draft
          </h3>
          <p className="text-slate-meta leading-relaxed">
            Paste an extracted snippet or OCR formula below to correct LaTeX syntax and verify how
            it renders before downloading. Corrections remain local in your browser because the
            backend does not expose a stored-page edit route.
          </p>
          <textarea
            rows={4}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder={'Paste OCR draft or write verified LaTeX, e.g. $$E = mc^2$$ or $W = \\int_a^b F\\,dx$'}
            aria-label="Local formula review draft"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 font-mono text-[11px] leading-relaxed text-navy focus:border-teal focus:bg-surface"
          />

          {draftText.trim() && (
            <div className="rounded-xl border border-border-subtle bg-canvas/70 p-3 space-y-1.5">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-meta">
                Safe KaTeX preview (verify against source PDF)
              </span>
              <div className="text-sm text-navy whitespace-pre-wrap">
                <MathText text={draftText} />
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={!draftText.trim()}
            onClick={handleDownloadDraft}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-navy hover:bg-subtle disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download Reviewed Draft (.tex)
          </button>
        </div>
      </section>
    </div>
  );
}
