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
            How the Deterministic Planner Works
          </h1>
        </div>

        <p className="text-sm leading-relaxed text-navy-muted">
          Academic Recovery plans <strong>one remaining study window at a time</strong>, excluding
          breaks, strictly in <strong>15-minute blocks</strong>. Every calculation runs
          deterministically on your local FastAPI backend (<span className="font-mono text-xs">POST /api/plan</span>)
          — there are no hidden AI calls or random scores.
        </p>

        <div className="rounded-xl border border-border-subtle bg-canvas p-4 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-teal-dark">
            Greedy Marginal Gain Heuristic
          </h2>
          <p className="font-mono text-xs sm:text-sm text-navy bg-surface border border-border-subtle rounded-lg px-3.5 py-2.5 overflow-x-auto">
            score = weight × (1 − mastery) × exp(−spent / minutes) × (1 − exp(−15 / minutes))
          </p>
          <p className="text-xs leading-relaxed text-navy-muted">
            At each 15-minute step, the planner filters to eligible topics (not yet cleared, with
            all prerequisites cleared) and picks the topic with the highest estimated marginal gain.
          </p>
        </div>

        <div className="space-y-2.5">
          <h2 className="text-sm font-semibold text-navy">Prerequisite Clearance Rules</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-navy-muted leading-relaxed">
            <li>
              A topic clears immediately if its input mastery is <strong>80% or higher</strong>{' '}
              (<span className="font-mono text-xs">mastery &gt;= 0.8</span>).
            </li>
            <li>
              Otherwise, it clears once its scheduled time reaches its planned duration{' '}
              <strong>rounded up to the nearest 15-minute block</strong>.
            </li>
            <li>
              Topics that have not reached their planned duration remain in{' '}
              <strong>deferred</strong> — including <em>partly covered</em> topics.
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-amber-border/80 bg-amber-soft/50 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-amber-text font-semibold text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Important Limitations</span>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-xs text-amber-text leading-relaxed">
            <li>This greedy heuristic can miss globally valuable prerequisite chains.</li>
            <li>There is no guarantee of mathematical optimality or exam performance.</li>
            <li>Scheduled time is not proof of learning; update your mastery estimates honestly.</li>
            <li>Automatic tracking, authentication, OCR, and database persistence are not yet built.</li>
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
              <span>All requests route exclusively via Vite&apos;s <span className="font-mono">/api</span> proxy to <span className="font-mono">http://127.0.0.1:8000</span>.</span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-teal mt-0.5" />
              <span>Uploaded PDF bytes and extracted text stay in memory only and are never saved to localStorage, cookies, or external servers.</span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-teal mt-0.5" />
              <span>Fonts are bundled locally (<span className="font-mono">@fontsource</span>) with zero external CDN requests.</span>
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] space-y-3">
          <h2 className="font-editorial text-lg font-semibold text-navy">
            Open-Source Dependencies &amp; Licenses
          </h2>
          <p className="text-xs text-slate-meta">
            No paid APIs, SaaS SDKs, or proprietary services are used.
          </p>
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
