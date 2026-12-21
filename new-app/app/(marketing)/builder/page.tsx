import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { MarketingNav } from '../../../components/marketing/nav'
import { hrefs, siteOrigin } from '../../../components/marketing/links'
import { FaqList, faqJsonLd, type FaqItem } from '../../../components/marketing/faq'
import { BuilderLandingHero } from '../../../components/marketing/builder-landing/builder-hero'
import { BuilderProofAndPlayground } from '../../../components/marketing/builder-landing/builder-proof-and-playground'
import { BuilderBentoAndPricing } from '../../../components/marketing/builder-landing/builder-bento-and-pricing'
import { StickyMobileCta } from '../../../components/marketing/shared/harbor-primitives'

const title = 'Transovo Builder — Design-First AI Website & SaaS App Builder'
const description =
  'Design and ship responsive websites and real left-sidebar SaaS web apps from a prompt on live *.sites.transovo.ai URLs — zero credit-burn loops, 1-click backend handoff.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: siteOrigin + '/builder' },
  openGraph: {
    title,
    description,
    url: siteOrigin + '/builder',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
  },
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What can I build with Transovo Builder?',
    answer:
      'Marketing websites, clickable left-sidebar SaaS web apps, booking sites, online stores, and interactive 3D showcases — all 100% mobile-responsive out of the box.',
  },
  {
    question: 'Why does Transovo focus on design first before wiring databases?',
    answer:
      'It eliminates credit-burning debug loops. You approve real visual craft, responsive layouts, and verified links in minutes, then wire built-in databases, APIs, and login when the UI is locked.',
  },
  {
    question: 'How do built-in Postgres, Auth, API Vault, and publishing work?',
    answer:
      'When your design is ready, Builder hands your full project context and files to Transovo Agent inside its isolated computer to wire real forms, databases, APIs, and automations.',
  },
  {
    question: 'Where are my previews hosted?',
    answer:
      'Every build gets an instant shareable URL on *.sites.transovo.ai, with optional custom domain pointing and automatic TLS.',
  },
  {
    question: 'Can I edit text and layouts visually without re-prompting?',
    answer:
      'Yes — click elements directly in the live preview to update text, reorder sections, adjust spacing, or refine styles in plain English.',
  },
  {
    question: 'Do I need to create an account to try it?',
    answer:
      'Not right now — click Start building and test the live workspace immediately with zero login wall.',
  },
]

const SOFTWARE_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Transovo Builder',
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'Web',
  url: siteOrigin + '/builder',
  description,
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
}

export default function BuilderLandingPage() {
  return (
    <>
      <MarketingNav current="builder" />
      <main id="main">
        <BuilderLandingHero />
        <BuilderProofAndPlayground />
        <BuilderBentoAndPricing />

        <section className="border-b border-border/70 bg-background py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">FREQUENTLY ASKED</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
                Questions about Transovo Builder
              </h2>
            </div>
            <FaqList items={FAQ_ITEMS} className="mt-10" />
          </div>
        </section>

        <section className="bg-background px-4 py-14 sm:px-8 lg:py-20">
          <div className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl bg-[#071a33] px-6 py-14 text-center text-white shadow-xl sm:px-12">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_60%_at_50%_0%,rgba(22,82,240,0.35),transparent_70%)]"
            />
            <div className="relative">
              <h2 className="text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
                Ready to see your idea live in 2 minutes?
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-base text-slate-300">
                Describe a website or SaaS web app and get a responsive live preview on *.sites.transovo.ai — zero
                sign-up needed.
              </p>
              <div className="mt-7 flex justify-center">
                <Link
                  href={hrefs.builderApp}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-primary px-7 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md"
                >
                  Launch Transovo Builder
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            </div>
          </div>
        </section>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(FAQ_ITEMS)) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(SOFTWARE_JSON_LD) }}
        />
      </main>
      <StickyMobileCta
        heroSentinelId="builder-hero-sentinel"
        label="Launch Transovo Builder — Free"
        href={hrefs.builderApp}
      />
    </>
  )
}
