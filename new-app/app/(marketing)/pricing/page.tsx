import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Check, Sparkles } from 'lucide-react'
import { MarketingNav } from '../../../components/marketing/nav'
import { hrefs, siteOrigin } from '../../../components/marketing/links'
import { FaqList, faqJsonLd, type FaqItem } from '../../../components/marketing/faq'
import { Badge } from '@/components/ui/badge'

const title = 'Pricing — Free Chat, Free Images & Transparent Builder Plans'
const description =
  'Transovo Free Chat and Images Studio are free forever with no credit card required. Upgrade only when you want autonomous Builder hosting or optional Specialty Style Packs.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: siteOrigin + '/pricing' },
  openGraph: { title, description, url: siteOrigin + '/pricing', type: 'website' },
}

const TIERS = [
  {
    name: 'Free Forever',
    badge: 'No sign-up required',
    price: '$0',
    cadence: 'forever',
    description: 'Unlimited search-backed AI chat with verified citations and full Images Studio access.',
    cta: { label: 'Open Free Chat', href: hrefs.chat },
    secondaryCta: { label: 'Open Images Studio', href: hrefs.images },
    highlighted: false,
    features: [
      'Unlimited Free Chat with live web search & verified [1] citations',
      'Upload PDFs, images, audio, video, CSV & code files for free',
      'Full Images Studio with 20 styles & true Transparent PNGs',
      'Shareable image permalinks & instant download',
    ],
  },
  {
    name: 'Transovo Builder',
    badge: 'Most popular',
    price: '$0',
    cadence: 'to start building',
    description: 'Design-first website and full-stack SaaS app builder with live preview, built-in Postgres, and 1-click publish.',
    cta: { label: 'Open Builder', href: hrefs.builderApp },
    highlighted: true,
    features: [
      'Generate complete responsive websites & SaaS apps from plain English',
      'Inline visual text editing, Design Inspector & full code access',
      'Built-in Postgres database, Auth, API Vault & Forms inbox',
      '1-click live publishing to *.sites.transovo.ai + clean standalone ZIP export',
    ],
  },
  {
    name: 'Specialty Style Packs',
    badge: 'Optional add-on',
    price: '$9',
    cadence: 'per pack (coming soon)',
    description: 'Curated commercial & brand illustration packs for teams that want specialized visual libraries.',
    cta: { label: 'Explore Images Studio', href: hrefs.aiImages },
    highlighted: false,
    features: [
      'All 20 core studio styles remain 100% free',
      'One-time unlock per specialty pack — no recurring image credits',
      'High-resolution transparent PNGs & brand-ready compositions',
      'Private by default with instant download',
    ],
  },
] as const

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Are Free Chat and Images Studio really free with no daily meters?',
    answer:
      'Yes. Free Chat and the 20 core styles in Images Studio have no daily message countdowns, no credit packs, and no paywall traps.',
  },
  {
    question: 'Do I need a credit card to try Transovo Builder?',
    answer:
      'No. You can build, preview, edit, and export your project right away without entering a credit card.',
  },
  {
    question: 'When will paid upgrades and custom billing open?',
    answer:
      'Core free products are open now. Paid Builder hosting upgrades and optional Specialty Style Packs will roll out with self-serve billing soon.',
  },
]

export default function PricingPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(FAQ_ITEMS)) }}
      />
      <MarketingNav current="pricing" />
      <main id="main" className="bg-[radial-gradient(ellipse_85%_35%_at_50%_0%,rgba(22,82,240,0.08)_0%,transparent_70%)]">
        <section className="mx-auto max-w-6xl px-5 pt-14 pb-16 sm:px-8 sm:pt-20">
          <div className="mx-auto max-w-2xl text-center">
            <Badge variant="secondary" className="rounded-full border border-[#dce6f7] bg-[#eef4ff] px-3 py-1 text-xs font-semibold text-[#0f3fc4]">
              <Sparkles className="mr-1 size-3.5" aria-hidden />
              Simple, honest pricing
            </Badge>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[#0b1f33] sm:text-5xl">
              Free means free. Upgrade only when you scale.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[#475569] sm:text-lg">
              Use Free Chat and Images Studio without meters or dark patterns. Launch websites and SaaS apps in Builder, and export your clean code anytime.
            </p>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            {TIERS.map((tier) => (
              <div
                data-pricing-card
                key={tier.name}
                className={
                  tier.highlighted
                    ? 'flex flex-col justify-between rounded-3xl border border-[#1652f0] ring-1 ring-[#1652f0] bg-gradient-to-b from-[#f3f7ff] to-white p-6 shadow-[0_24px_60px_-24px_rgba(22,82,240,0.22)] sm:p-7'
                    : 'flex flex-col justify-between rounded-3xl border border-[#dce5f0] bg-white p-6 shadow-xs sm:p-7'
                }
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold text-[#0b1f33]">{tier.name}</h2>
                    <Badge
                      variant="secondary"
                      className={
                        tier.highlighted
                          ? 'rounded-full bg-[#1652f0] px-2.5 py-0.5 text-[11px] font-semibold text-white'
                          : 'rounded-full bg-[#f1f5f9] px-2.5 py-0.5 text-[11px] font-medium text-[#334155]'
                      }
                    >
                      {tier.badge}
                    </Badge>
                  </div>

                  <div className="mt-5 flex items-baseline gap-2">
                    <span data-pricing-price className="text-4xl font-semibold tracking-tight text-[#0b1f33] tabular-nums">{tier.price}</span>
                    <span className="text-sm text-[#64748b]">{tier.cadence}</span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#475569]">{tier.description}</p>

                  <ul className="mt-6 space-y-3 border-t border-[#eef3fa] pt-5 text-sm text-[#334155]">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 size-4 shrink-0 text-[#1652f0]" aria-hidden />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 flex flex-col gap-2">
                  <Link
                    href={tier.cta.href}
                    className={
                      tier.highlighted
                        ? 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#1652f0] px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#0f3fc4]'
                        : 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#d6e0f0] bg-white px-5 text-sm font-medium text-[#0b1f33] transition-colors hover:bg-[#f4f8ff] hover:text-[#1652f0]'
                    }
                  >
                    {tier.cta.label}
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                  {'secondaryCta' in tier && tier.secondaryCta ? (
                    <Link
                      href={tier.secondaryCta.href}
                      className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-5 text-sm font-medium text-[#475569] transition-colors hover:bg-[#f4f7fb] hover:text-[#0b1f33]"
                    >
                      {tier.secondaryCta.label}
                    </Link>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-border bg-white/70 py-14 sm:py-16">
          <div className="mx-auto max-w-3xl px-5 sm:px-8">
            <h2 className="text-2xl font-semibold tracking-tight text-[#0b1f33]">Pricing questions</h2>
            <div className="mt-6">
              <FaqList items={FAQ_ITEMS} />
            </div>
          </div>
        </section>
      </main>
    </>
  )
}
