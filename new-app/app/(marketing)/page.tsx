import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Check } from 'lucide-react'
import { MarketingNav } from '../../components/marketing/nav'
import { hrefs, siteOrigin } from '../../components/marketing/links'
import { FaqList, faqJsonLd, type FaqItem } from '../../components/marketing/faq'
import { HomeHeroComposer } from '../../components/marketing/home/home-hero-composer'
import { WhyTransovo } from '../../components/marketing/home/why-transovo'
import { HomeImagesShowcase } from '../../components/marketing/home/images-showcase'
import { HomeBuilderShowcase } from '../../components/marketing/home/builder-showcase'

const title = 'Transovo AI — Free AI Chat, Images & Website Builder'
const description =
  'Start with free search-backed AI chat and verified citations, create studio images and true transparent PNGs for free, and build responsive websites and SaaS web apps with no sign-up.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: siteOrigin },
  openGraph: {
    title,
    description,
    url: siteOrigin,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
  },
}

const COMPARISON_ROWS = [
  {
    label: 'Free forever',
    chat: 'Yes — $0, unlimited',
    images: 'Yes — $0 generation',
    builder: 'Free to design & preview',
  },
  {
    label: 'No sign-up',
    chat: 'Start asking immediately',
    images: 'Create in 1 click',
    builder: 'Preview with no account',
  },
  {
    label: 'What you get',
    chat: 'Live search, [1] source passages, uploads & math',
    images: 'Editorial photos, Signature Styles & transparent PNGs',
    builder: 'Responsive sites, left-sidebar SaaS shells & live URLs',
  },
  {
    label: 'Best for',
    chat: 'Daily research, fact-checking & file analysis',
    images: 'Logos, stickers, product shots & marketing art',
    builder: 'Launching websites, booking flows & SaaS apps',
  },
] as const

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What is Transovo AI?',
    answer:
      'Transovo AI brings three high-craft tools together with zero sign-up friction: Free Chat for live search-backed answers with verified source passages, Images Studio for free visuals and true transparent PNGs, and Builder for designing responsive websites and SaaS web apps.',
  },
  {
    question: 'Do I need an account to start?',
    answer:
      'No. You can ask questions in Free Chat, generate images in Images Studio, and preview designs in Builder right away with no login wall or credit card.',
  },
  {
    question: 'Are Images really free?',
    answer:
      'Yes. Standard image generation, true transparent PNGs, Instant Edit mode, and 1× / 4× / 8× batches are free forever with no watermarks. Optional Specialty Style Packs are the only image-side paid add-on.',
  },
  {
    question: 'What does Transovo Builder make?',
    answer:
      'Builder creates responsive marketing websites, true left-sidebar SaaS web apps, booking sites, online stores, and interactive 3D showcases hosted on live *.sites.transovo.ai preview URLs.',
  },
]

const ORG_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Transovo AI',
  url: siteOrigin,
}

const WEBSITE_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Transovo AI',
  url: siteOrigin,
}

export default function HomePage() {
  return (
    <>
      <MarketingNav current="home" />
      <main id="main">
        {/* Band 1: Free Chat primary hero with live composer & product switcher */}
        <HomeHeroComposer />

        {/* Band 2: Zero-Drift Proof / Why Transovo (all 3 products) */}
        <WhyTransovo />

        {/* Band 3: Images showcase */}
        <HomeImagesShowcase />

        {/* Band 4: Builder showcase */}
        <HomeBuilderShowcase />

        {/* Band 5: Unified comparison + placeholder pricing (single dark Harbor band) */}
        <section id="pricing" className="relative overflow-hidden bg-[#071a33] py-16 text-white lg:py-24">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_65%_50%_at_50%_0%,rgba(22,82,240,0.3),transparent_70%)]"
          />
          <div className="relative mx-auto max-w-6xl px-4 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wider text-sky-300 uppercase">
                ONE PLATFORM · TRANSPARENT PRICING
              </p>
              <h2 className="mt-2 text-3xl font-light tracking-[-0.025em] text-white sm:text-4xl">
                Start free across all three. <span className="font-medium">No dark patterns.</span>
              </h2>
            </div>

            {/* Desktop Comparison Table */}
            <div className="mt-8 hidden overflow-hidden rounded-3xl border border-white/15 bg-white/[0.04] backdrop-blur-sm md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-white/15 bg-white/[0.05]">
                    <th className="px-6 py-4 font-semibold text-slate-300">Compare</th>
                    <th className="px-5 py-4 font-semibold text-white">Free Chat</th>
                    <th className="px-5 py-4 font-semibold text-white">Images Studio</th>
                    <th className="px-5 py-4 font-semibold text-white">Builder</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.label}>
                      <td className="px-6 py-4 font-medium text-sky-200">{row.label}</td>
                      <td className="px-5 py-4 text-slate-200">{row.chat}</td>
                      <td className="px-5 py-4 text-slate-200">{row.images}</td>
                      <td className="px-5 py-4 text-slate-200">{row.builder}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Comparison Cards (0px overflow) */}
            <div className="mt-6 space-y-3 md:hidden">
              {COMPARISON_ROWS.map((row) => (
                <div key={row.label} className="rounded-2xl border border-white/15 bg-white/[0.05] p-4">
                  <p className="text-xs font-semibold tracking-wider text-sky-300 uppercase">{row.label}</p>
                  <dl className="mt-2.5 space-y-2 text-xs">
                    <div>
                      <dt className="font-semibold text-white">Free Chat</dt>
                      <dd className="text-slate-300">{row.chat}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-white">Images Studio</dt>
                      <dd className="text-slate-300">{row.images}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-white">Builder</dt>
                      <dd className="text-slate-300">{row.builder}</dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>

            {/* 3 Unified Pricing Cards (HOME-11-008 / §3.4) */}
            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {/* Free Chat */}
              <div className="flex flex-col justify-between rounded-3xl border border-white/15 bg-white/[0.06] p-6 sm:p-7">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold text-white">Free Chat</h3>
                    <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                      Free forever
                    </span>
                  </div>
                  <p className="mt-3 text-3xl font-semibold text-white">
                    $0 <span className="text-sm font-normal text-slate-300">Free forever</span>
                  </p>
                  <ul className="mt-5 space-y-2 text-sm text-slate-200">
                    {['No sign-up or message caps', 'Verified [1] source passages', 'Free file uploads & exact math'].map(
                      (f) => (
                        <li key={f} className="flex items-start gap-2">
                          <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" aria-hidden />
                          <span>{f}</span>
                        </li>
                      ),
                    )}
                  </ul>
                </div>
                <Link
                  href="/chat?src=home-pricing"
                  className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-sm font-medium text-white hover:bg-[#0f3fc4]"
                >
                  Try Free Chat
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>

              {/* Images Studio */}
              <div className="flex flex-col justify-between rounded-3xl border border-white/15 bg-white/[0.06] p-6 sm:p-7">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold text-white">Images Studio</h3>
                    <span className="rounded-full border border-sky-300/30 bg-sky-400/15 px-2.5 py-0.5 text-xs font-medium text-sky-200">
                      Placeholder
                    </span>
                  </div>
                  <p className="mt-3 text-3xl font-semibold text-white">
                    $0 <span className="text-sm font-normal text-slate-300">Free forever generation</span>
                  </p>
                  <p className="mt-1.5 text-xs text-sky-200">
                    Optional Specialty Style Packs: $9/pack (Placeholder)
                  </p>
                  <ul className="mt-4 space-y-2 text-sm text-slate-200">
                    {[
                      'True Transparent PNGs & logos free',
                      'Instant Edit mode & 1×/4×/8× batches',
                      'Private by default, zero watermarks',
                    ].map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-sky-300" aria-hidden />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href="/images?src=home-pricing"
                  className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-5 text-sm font-medium text-white hover:bg-white/20"
                >
                  Open Images Studio — Free
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>

              {/* Builder */}
              <div className="flex flex-col justify-between rounded-3xl border border-white/15 bg-white/[0.06] p-6 sm:p-7">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold text-white">Builder</h3>
                    <span className="rounded-full border border-sky-300/30 bg-sky-400/15 px-2.5 py-0.5 text-xs font-medium text-sky-200">
                      Placeholder pricing
                    </span>
                  </div>
                  <p className="mt-3 text-3xl font-semibold text-white">
                    Free <span className="text-sm font-normal text-slate-300">to design (Placeholder)</span>
                  </p>
                  <ul className="mt-5 space-y-2 text-sm text-slate-200">
                    {[
                      'Responsive websites & left-sidebar SaaS shells',
                      'Instant *.sites.transovo.ai live previews',
                      'Final paid packaging announced at launch',
                    ].map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-sky-300" aria-hidden />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href="/app/agent-lab/builder?src=home-pricing"
                  className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-5 text-sm font-medium text-white hover:bg-white/20"
                >
                  Start building free
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="border-b border-border/70 bg-background py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">FREQUENTLY ASKED</p>
              <h2 className="mt-2 text-3xl font-light tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
                Common questions
              </h2>
            </div>
            <FaqList items={FAQ_ITEMS} className="mt-10" />
          </div>
        </section>

        {/* Final CTA */}
        <section className="bg-[#f8fbff] py-16 text-center lg:py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-8">
            <h2 className="text-3xl font-light tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Start with a question. <span className="font-medium">Then make something.</span>
            </h2>
            <p className="mt-3 text-base text-[#4b5f73]">
              Jump into Free Chat, Images Studio, or Builder right now — zero sign-up required.
            </p>
            <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Link
                href={hrefs.chat}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md"
              >
                Try Free Chat
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link
                href={hrefs.images}
                className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-[#dce6f4] bg-white px-5 text-sm font-medium text-[#0b1f33] transition-colors hover:bg-muted"
              >
                Open Images Studio — Free
              </Link>
              <Link
                href={hrefs.builderApp}
                className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-[#dce6f4] bg-white px-5 text-sm font-medium text-[#0b1f33] transition-colors hover:bg-muted"
              >
                Start building free →
              </Link>
            </div>
          </div>
        </section>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ORG_JSON_LD) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(WEBSITE_JSON_LD) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(FAQ_ITEMS)) }}
        />
      </main>
    </>
  )
}
