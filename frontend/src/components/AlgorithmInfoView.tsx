import { AlertTriangle, Bell, Calculator, Lock, ShieldCheck } from 'lucide-react';
import { AiAvailability } from '../types/api';

interface AlgorithmInfoViewProps {
  aiStatus: AiAvailability | null;
}

export function AlgorithmInfoView({ aiStatus }: AlgorithmInfoViewProps) {
  const dependencies = [
    {
      name: 'MiniLM ONNX embeddings',
      status: aiStatus ? (aiStatus.dense ? 'Ready' : 'Off') : 'Sign in to probe',
      notes: 'Local semantic/hybrid search via .venv/advanced/minilm or MINILM_DIR.',
    },
    {
      name: 'Cross-encoder reranker',
      status: aiStatus ? (aiStatus.reranker ? 'Ready' : 'Off') : 'Sign in to probe',
      notes: 'Optional reranking flag in search; falls back cleanly when disabled.',
    },
    {
      name: 'Private generation (Ollama)',
      status: aiStatus
        ? aiStatus.private_generation
          ? `Provider: ${aiStatus.provider}`
          : 'Disabled (extractive)'
        : 'Sign in to probe',
      notes: 'Optional local 127.0.0.1:11434 runtime; never sends course files to cloud.',
    },
    {
      name: 'Gemini public-only tutor',
      status: 'Server-gated',
      notes:
        'POST /api/ai/public-tutor only; requires ALLOW_CLOUD=1, GEMINI_FREE_TIER_CONFIRMED=1, key, and per-request unchecked consent.',
    },
    {
      name: 'Windows OCR (ocr=true)',
      status: 'Automatic by default',
      notes:
        'Pages without readable text and selected mixed pages. Synthetic benchmark matched 3/3 text lines and 0/3 equations accurately.',
    },
    {
      name: 'YouTube caption import',
      status: 'Server-gated',
      notes: 'Requires YOUTUBE_CAPTION_TOKEN and YOUTUBE_ACCOUNT_ID; manual .txt/.srt/.vtt works offline.',
    },
    {
      name: 'Faster-Whisper recordings',
      status: 'Optional (503 if unset)',
      notes: 'Requires requirements-speech.txt and local WHISPER_MODEL_DIR CTranslate2 weights (max 100 MiB, 3h).',
    },
    {
      name: 'Tectonic PDF revision export',
      status: 'Optional (503 if unset)',
      notes: 'Requires ENABLE_LOCAL_PDF=1 and cached Tectonic assets; falls back to .tex source.',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="space-y-5 lg:col-span-7">
        <section className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-soft text-teal-dark">
              <Calculator className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="font-editorial text-2xl font-semibold text-navy">
              Algorithms, Automation &amp; Limitations
            </h1>
          </div>

          <div className="space-y-2 text-sm text-navy-muted leading-relaxed">
            <h2 className="font-semibold text-navy">Scheduling Methods</h2>
            <p>
              The public stateless <span className="font-mono text-xs">/api/plan</span> endpoint
              interleaves 15-minute blocks using a greedy marginal exponential-gain rule. The course
              optimizer (<span className="font-mono text-xs">/api/courses/&#123;c&#125;/optimize</span>)
              schedules contiguous prerequisite-aware sessions with deadlines, breaks, revision
              reserve, and disruption penalties across <span className="font-mono text-xs">equal</span>,{' '}
              <span className="font-mono text-xs">priority</span>,{' '}
              <span className="font-mono text-xs">marginal</span>, and beam-pruned{' '}
              <span className="font-mono text-xs">dp</span> (512 states/stage). The Algorithms tab
              also calls stateless <span className="font-mono text-xs">/api/ai/solve</span> for
              exact / CP-SAT runs.
            </p>
            <p>
              A prerequisite clears at <strong>80% mastery</strong> or after its planned duration
              rounded up to 15 minutes. Utility uses exponential saturation and offers no global
              optimality or exam-performance guarantee.
            </p>
          </div>

          <div className="space-y-2 text-sm text-navy-muted leading-relaxed">
            <h2 className="font-semibold text-navy">Retrieval, PYQ Parsing &amp; Mastery Models</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Search &amp; lectures:</strong> Combines offline BM25 with optional local
                MiniLM ONNX dense/hybrid (RRF) search across chunked PDFs and timestamped lecture
                transcripts.
              </li>
              <li>
                <strong>PYQ analytics:</strong> Uses safe predefined patterns (
                <span className="font-mono text-xs">standard</span>,{' '}
                <span className="font-mono text-xs">parenthesized</span>,{' '}
                <span className="font-mono text-xs">numbered</span>), explicit integer marks, and
                supplied exam years. Counts reflect historical samples only.
              </li>
              <li>
                <strong>Mastery tracking:</strong> Combines uncalibrated BKT with Beta posterior
                mean/SD estimates (<span className="font-mono text-xs">bkt_calibrated: false</span>
                ) and single-choice diagnostic questions with rubric feedback.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-amber-border/80 bg-amber-soft/50 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-amber-text font-semibold text-sm">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Known Limitations</span>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-xs text-amber-text leading-relaxed">
              <li>
                Only the first pending session can be marked completed or missed during recovery.
              </li>
              <li>
                OCR equation layout is unreliable (synthetic benchmark: 3/3 text exact, 0/3
                equations accurate). Stored PDF page text cannot be patched in place via the API;
                verify formulas against source pages.
              </li>
              <li>
                Legacy pre-cutover courses remain unowned until assigned locally via{' '}
                <span className="font-mono">python -m backend.assign_course</span>.
              </li>
              <li>
                Missing backend details are tracked in{' '}
                <span className="font-mono">frontend/BACKEND_REQUESTS.md</span>. Scheduled study
                time does not guarantee mastery.
              </li>
            </ul>
          </div>
        </section>

        <section className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-soft text-teal-dark">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-editorial text-xl font-semibold text-navy">
                Local Automation &amp; n8n Reminders
              </h2>
              <p className="text-xs text-slate-meta">
                From <span className="font-mono">backend/n8n/README.md</span> — four local
                workflows, all starting inactive
              </p>
            </div>
          </div>

          <ol className="list-decimal space-y-2 pl-5 text-xs text-navy-muted leading-relaxed">
            <li>
              Import each JSON file from <span className="font-mono">backend/n8n/</span> separately
              into a self-hosted n8n instance on the backend machine.
            </li>
            <li>
              In the <strong>Read agenda</strong> node, verify the loopback port (
              <span className="font-mono">127.0.0.1:8002</span>), replace plan{' '}
              <span className="font-mono">1</span>, and paste the plan&rsquo;s original offset-aware{' '}
              <span className="font-mono">start_at</span> instant. Keep it fixed after recovery.
            </li>
            <li>
              Configure a local <strong>Header Auth</strong> credential named{' '}
              <span className="font-mono">Authorization</span> with value{' '}
              <span className="font-mono">Bearer &lt;token&gt;</span>. Renew after 8-hour expiry
              (HTTP 401). Never paste tokens into node parameters or exported JSON.
            </li>
            <li>
              Check the workflow timezone (<span className="font-mono">Asia/Kolkata</span> by
              default), run manually, and inspect <strong>Local report</strong> before activating.
            </li>
          </ol>

          <div className="rounded-xl border border-border-subtle bg-canvas p-3.5 text-xs text-navy-muted space-y-1.5 leading-relaxed">
            <p>
              <strong>Schedule cadence:</strong> Checks every 5 minutes for upcoming study/revision
              sessions (10 min ahead), exams (1 hour ahead), and missed/unconfirmed study sessions
              (just after scheduled end). Daily progress runs at <strong>21:00</strong> local time,
              counting current non-superseded statuses per plan.
            </p>
            <p>
              <strong>Privacy &amp; caveats:</strong> Outputs stay as local execution results with
              no mail, remote webhooks, or plan mutations configured. Connect your own local
              notification node if you want desktop alerts. Execution history can contain topic
              names, so limit retention and keep n8n private.
            </p>
          </div>
        </section>
      </div>

      <div className="space-y-5 lg:col-span-5">
        <section className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] space-y-3">
          <h2 className="font-editorial text-lg font-semibold text-navy">
            Optional Dependencies Status
          </h2>
          <p className="text-xs text-slate-meta">
            Core planning, retrieval (BM25), transcripts, revision <span className="font-mono">.tex</span>,
            and calendar <span className="font-mono">.ics</span> work without optional downloads.
          </p>
          <div className="divide-y divide-border-subtle text-xs">
            {dependencies.map((dep) => (
              <div key={dep.name} className="py-2.5 space-y-0.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-navy">{dep.name}</span>
                  <span className="rounded-full bg-subtle px-2 py-0.5 font-mono text-[10px] text-navy-muted">
                    {dep.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-meta leading-relaxed">{dep.notes}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] space-y-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-teal" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold text-navy">Privacy &amp; Local Scope</h2>
          </div>
          <ul className="space-y-2 text-xs text-navy-muted leading-relaxed">
            <li className="flex items-start gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-teal mt-0.5" />
              <span>
                Vite proxies <span className="font-mono">/api</span> exclusively to local{' '}
                <span className="font-mono">http://127.0.0.1:8002</span>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-teal mt-0.5" />
              <span>
                Bearer session tokens remain in browser memory only and are cleared on logout or
                401. Non-sensitive <span className="font-mono">start_at</span> instants are stored
                locally per plan ID.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-teal mt-0.5" />
              <span>
                Course prompts never go to Gemini. Cloud calls happen only from the isolated Public
                Exercise form after explicit per-request consent.
              </span>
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
              ['KaTeX', 'MIT'],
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
