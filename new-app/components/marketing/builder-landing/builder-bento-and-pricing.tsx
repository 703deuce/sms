import Link from 'next/link'
import { ArrowRight, Check, Globe, LayoutPanelLeft, MousePointerClick, Sparkles } from 'lucide-react'
import { hrefs } from '../links'

export function BuilderBentoAndPricing() {
  return (
    <>
      {/* 2x2 Harbor Bento Grid (LND-BLD-004) */}
      <section className="border-b border-border/70 bg-background py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">WHY TRANSOVO BUILDER</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Built for craft — not endless debug loops.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {/* Card 1 */}
            <div className="rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs sm:p-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Sparkles className="size-4" aria-hidden />
                <span>DESIGN-FIRST PASS 1</span>
              </div>
              <h3 className="mt-3 text-xl font-semibold text-[#0b1f33]">Zero credit-burn debug loops.</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Most AI builders burn your credits wiring half-broken databases before you even like the homepage.
                Transovo nails the design, layout, and every link first — fast.
              </p>
              <div className="mt-5 space-y-2 rounded-2xl border border-[#e5edf7] bg-[#f8fbff] p-4 text-xs font-medium text-[#0b1f33]">
                {[
                  'Layout & Harbor palette locked',
                  'Every navigation link verified',
                  'Mobile 390px responsiveness checked',
                ].map((c) => (
                  <div key={c} className="flex items-center gap-2">
                    <Check className="size-4 text-emerald-600" aria-hidden />
                    <span>{c}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 2: Left-Sidebar SaaS Shell (visible on mobile & desktop!) */}
            <div className="rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs sm:p-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <LayoutPanelLeft className="size-4" aria-hidden />
                <span>REAL LEFT-SIDEBAR SAAS SHELLS</span>
              </div>
              <h3 className="mt-3 text-xl font-semibold text-[#0b1f33]">Web apps that look like real software.</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                SaaS dashboards and web apps automatically ship with a persistent left sidebar, clean navigation, and
                real workspace hierarchy — never stretched marketing pages.
              </p>
              <div className="mt-5 flex overflow-hidden rounded-2xl border border-[#e5edf7] bg-[#f8fbff]">
                <div className="w-24 shrink-0 border-r border-[#e5edf7] bg-white p-3 space-y-1.5">
                  <div className="rounded bg-[#eef4ff] px-2 py-1 text-[10px] font-semibold text-[#0f3fc4]">Overview</div>
                  <div className="px-2 py-0.5 text-[10px] text-slate-500">Customers</div>
                  <div className="px-2 py-0.5 text-[10px] text-slate-500">Billing</div>
                  <div className="px-2 py-0.5 text-[10px] text-slate-500">Settings</div>
                </div>
                <div className="flex-1 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-[#e5edf7] bg-white p-2 text-xs font-bold text-[#0b1f33]">
                      $48.9k
                    </div>
                    <div className="rounded-lg border border-[#e5edf7] bg-white p-2 text-xs font-bold text-emerald-700">
                      +18.4%
                    </div>
                  </div>
                  <div className="mt-2 h-8 rounded-lg border border-[#e5edf7] bg-white" />
                </div>
              </div>
            </div>

            {/* Card 3 */}
            <div className="rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs sm:p-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <MousePointerClick className="size-4" aria-hidden />
                <span>POINT, CLICK &amp; EDIT LIVE</span>
              </div>
              <h3 className="mt-3 text-xl font-semibold text-[#0b1f33]">
                Change copy, spacing, or order without re-prompting.
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Click any element directly in the preview to tweak headlines, reorder sections, or refine styling in
                seconds.
              </p>
              <div className="mt-5 rounded-2xl border border-[#e5edf7] bg-[#f8fbff] p-4">
                <div className="inline-flex items-center gap-2 rounded-lg border-2 border-primary bg-white px-3 py-1.5 text-xs font-semibold text-[#0b1f33] shadow-xs">
                  <span>Start free trial →</span>
                  <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] text-white">Selected</span>
                </div>
              </div>
            </div>

            {/* Card 4 */}
            <div className="rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs sm:p-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Globe className="size-4" aria-hidden />
                <span>INSTANT LIVE PREVIEWS</span>
              </div>
              <h3 className="mt-3 text-xl font-semibold text-[#0b1f33]">Shareable *.sites.transovo.ai URLs in seconds.</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Test Desktop, Tablet, and Mobile viewports side by side and send a live link to your team or client
                immediately.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e5edf7] bg-[#f8fbff] px-4 py-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#0b1f33]">
                  <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
                  northwind.sites.transovo.ai
                </span>
                <span className="text-muted-foreground">Desktop · Tablet · Mobile</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2-Step Workflow Band (LND-BLD-005) */}
      <section className="border-b border-border/70 bg-muted/45 py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">THE TWO-STAGE WORKFLOW</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Approve the design first. Wire the real backend in one click.
            </h2>
          </div>

          <div className="mt-10 grid items-stretch gap-5 lg:grid-cols-[1fr_auto_1fr]">
            <div className="rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs sm:p-8">
              <span className="inline-flex rounded-full bg-[#eef4ff] px-3 py-1 text-xs font-semibold text-[#0f3fc4]">
                Step 1 · Builder
              </span>
              <h3 className="mt-3 text-xl font-semibold text-[#0b1f33]">Design &amp; iterate in Builder</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Prompt, plan (optional), click-to-edit visually, verify desktop &amp; mobile responsiveness, and share a
                live <code className="font-mono text-xs text-[#0b1f33]">*.sites.transovo.ai</code> link.
              </p>
            </div>

            <div className="flex items-center justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-white shadow-sm">
                Built-In Full Stack
                <ArrowRight className="size-3.5" aria-hidden />
              </span>
            </div>

            <div className="rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs sm:p-8">
              <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                Step 2 · Built-In DB, APIs &amp; Agent
              </span>
              <h3 className="mt-3 text-xl font-semibold text-[#0b1f33]">Built-in Postgres, Auth & API Vault</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Scale from landing page to full-stack SaaS right inside Builder — with managed Postgres, user auth, encrypted API Vault, and
                built-in databases, forms, APIs, user login, and background automations.
              </p>
            </div>
          </div>

          <div className="mt-8 text-center">
            <Link
              href={hrefs.builderApp}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-primary px-7 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md"
            >
              Try Builder now (no login needed)
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      {/* Transparent Placeholder Pricing (LND-BLD-006 — zero "Pro" copy!) */}
      <section id="pricing" className="border-b border-border/70 bg-background py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="inline-flex rounded-full border border-[#dce6f4] bg-[#f8fbff] px-3.5 py-1 text-xs font-medium text-[#4b5f73]">
              Preview pricing · Final plans announced at launch
            </span>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Zero token-anxiety pricing.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 lg:grid-cols-3">
            {/* Starter */}
            <div className="flex flex-col justify-between rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs sm:p-7">
              <div>
                <h3 className="text-lg font-semibold text-[#0b1f33]">Starter — Free</h3>
                <p className="mt-3 text-3xl font-semibold text-[#0b1f33]">
                  $0 <span className="text-sm font-normal text-muted-foreground">/ mo</span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#334155]">
                  {[
                    'Design-First websites & left-sidebar SaaS shells',
                    'Live *.sites.transovo.ai preview URLs',
                    'Desktop & Mobile viewport testing',
                    'Visual click-to-edit — no login required during preview',
                  ].map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={hrefs.builderApp}
                className="mt-7 inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border border-[#dce6f4] bg-[#f8fbff] px-5 text-sm font-medium text-[#0b1f33] hover:bg-muted"
              >
                Start building free
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>

            {/* Builder Plus (Placeholder) */}
            <div className="flex flex-col justify-between rounded-3xl border-2 border-primary bg-white p-6 shadow-[0_20px_50px_-24px_rgba(22,82,240,0.25)] sm:p-7">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#0b1f33]">Builder Plus</h3>
                  <span className="rounded-full bg-[#eef4ff] px-2.5 py-0.5 text-xs font-semibold text-[#0f3fc4]">
                    Placeholder
                  </span>
                </div>
                <p className="mt-3 text-3xl font-semibold text-[#0b1f33]">
                  $25 <span className="text-sm font-normal text-muted-foreground">/ mo (Placeholder)</span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#334155]">
                  {[
                    'Unlimited design iterations without token-burn penalties',
                    'Custom domains with automatic TLS',
                    'Built-in Postgres database, Auth & encrypted API Vault',
                    'Priority live previews & clean code export',
                  ].map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={hrefs.builderApp}
                className="mt-7 inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-sm font-medium text-white shadow-sm hover:bg-[#0f3fc4]"
              >
                Try Builder now
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>

            {/* Team (Placeholder) */}
            <div className="flex flex-col justify-between rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs sm:p-7">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#0b1f33]">Team</h3>
                  <span className="rounded-full border border-[#dce6f4] bg-[#f8fbff] px-2.5 py-0.5 text-xs font-medium text-[#4b5f73]">
                    Placeholder
                  </span>
                </div>
                <p className="mt-3 text-3xl font-semibold text-[#0b1f33]">
                  $69 <span className="text-sm font-normal text-muted-foreground">/ seat (Placeholder)</span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#334155]">
                  {[
                    'Shared team projects, templates & brand kits',
                    'Dedicated Agent computers for full-stack shipping',
                    'GitHub repo sync & standalone ZIP exports',
                    'Priority support for multi-site teams',
                  ].map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={hrefs.builderApp}
                className="mt-7 inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border border-[#dce6f4] bg-[#f8fbff] px-5 text-sm font-medium text-[#0b1f33] hover:bg-muted"
              >
                Try Builder now
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
