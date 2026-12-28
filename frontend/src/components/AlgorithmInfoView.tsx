import { AlertTriangle, Calculator, Lock, ShieldCheck } from 'lucide-react';

export function AlgorithmInfoView() {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <section className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] lg:col-span-7 space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-soft text-teal-dark">
            <Calculator className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-editorial text-2xl font-semibold text-navy">
            Algorithms, Models &amp; Known Limitations
          </h1>
        </div>

        <div className="space-y-2 text-sm text-navy-muted leading-relaxed">
          <h2 className="font-semibold text-navy">Scheduling Methods</h2>
          <p>
            The original stateless <span className="font-mono text-xs">/api/plan</span> endpoint
            interleaves 15-minute blocks using a greedy marginal exponential-gain rule. The course
            optimizer (<span className="font-mono text-xs">/api/courses/&#123;c&#125;/optimize</span>)
            schedules one contiguous session per topic in topological order with deadlines, breaks,
            revision reserve, and disruption penalties across four modes: <span className="font-mono text-xs">equal</span>,{' '}
            <span className="font-mono text-xs">priority</span>, <span className="font-mono text-xs">marginal</span>,
            and beam-pruned <span className="font-mono text-xs">dp</span> (512 states/stage).
          </p>
          <p>
            A prerequisite clears at <strong>80% mastery</strong> or after its planned duration
            rounded up to 15 minutes. Utility uses exponential saturation with rate per minute and
            offers no global optimality or exam-performance guarantee.
          </p>
        </div>

        <div className="space-y-2 text-sm text-navy-muted leading-relaxed">
          <h2 className="font-semibold text-navy">Retrieval, PYQ Parsing &amp; Mastery Models</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Search:</strong> Defaults to offline BM25 over word-chunked PDF pages. Dense
              and hybrid modes use local MiniLM ONNX when available under{' '}
              <span className="font-mono text-xs">.venv/advanced/minilm</span> or{' '}
              <span className="font-mono text-xs">MINILM_DIR</span>.
            </li>
            <li>
              <strong>PYQ analytics:</strong> Uses numbered lines per page, explicit integer marks,
              and supplied exam years. Topic matching selects the highest positive cosine similarity
              against topic names. Counts reflect historical samples only.
            </li>
            <li>
              <strong>Mastery tracking:</strong> Combines BKT and Beta posterior mean/SD estimates.
              Both models are uncalibrated, and stored BKT overrides submitted mastery by topic name
              during optimization.
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-amber-border/80 bg-amber-soft/50 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-amber-text font-semibold text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Operational Limitations</span>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-xs text-amber-text leading-relaxed">
            <li>Only the first pending session can be reported as completed or missed during recovery.</li>
            <li>No authentication, OCR, automatic question grading, or course deletion endpoints exist yet.</li>
            <li>Missing backend contracts are documented in <span className="font-mono">frontend/BACKEND_REQUESTS.md</span>.</li>
            <li>Scheduled study time is not proof of learning; update estimates honestly.</li>
          </ul>
        </div>
      </section>

      <div className="space-y-5 lg:col-span-5">
        <section className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] space-y-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-teal" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold text-navy">Privacy &amp; Local Scope</h2>
          </div>
          <ul className="space-y-2 text-xs text-navy-muted leading-relaxed">
            <li className="flex items-start gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-teal mt-0.5" />
              <span>Vite proxies <span className="font-mono">/api</span> exclusively to local <span className="font-mono">http://127.0.0.1:8002</span>.</span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-teal mt-0.5" />
              <span>The updated backend persists extracted text, graphs, attempts, and plans locally in SQLite (<span className="font-mono">recovery.sqlite3</span>). Use trusted PDFs only.</span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-teal mt-0.5" />
              <span>The stateless Local Page Reader keeps PDF text in memory only and never writes document contents to browser storage.</span>
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] space-y-3">
          <h2 className="font-editorial text-lg font-semibold text-navy">
            Open-Source Frontend Licenses
          </h2>
          <div className="divide-y divide-border-subtle text-xs">
            {[
              ['React & React DOM', 'MIT'],
              ['Vite & Vitest', 'MIT'],
              ['TypeScript', 'Apache-2.0'],
              ['Tailwind CSS', 'MIT'],
              ['Lucide Icons', 'ISC'],
              ['Inter / Source Serif 4 / JetBrains Mono', 'SIL OFL 1.1'],
            ].map(([name, license]) => (
              <div key={name} className="flex items-center justify-between py-2">
                <span className="font-medium text-navy">{name}</span>
                <span className="rounded-full bg-subtle px-2 py-0.5 font-mono text-[11px] text-navy-muted">
                  {license}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
