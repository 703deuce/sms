import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { MarketingNav } from '../../../components/marketing/nav'
import { hrefs, siteOrigin } from '../../../components/marketing/links'
import { FaqList, faqJsonLd, type FaqItem } from '../../../components/marketing/faq'
import { ChatLandingHero } from '../../../components/marketing/chat-landing/hero-composer'
import { ChatFeatureBentoAndCompare } from '../../../components/marketing/chat-landing/feature-bento-and-compare'
import { CitationProofDemo } from '../../../components/marketing/shared/citation-proof-demo'
import { StickyMobileCta } from '../../../components/marketing/shared/harbor-primitives'

const title = 'Free AI Chat with Verified Live Citations — No Sign-Up | Transovo AI'
const description =
  'Ask anything and verify every claim with highlighted source passages, YouTube transcript citations, file uploads, and exact math. 100% free and unlimited on Transovo AI.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: siteOrigin + '/free-chat' },
  openGraph: {
    title,
    description,
    url: siteOrigin + '/free-chat',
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
    question: 'Is Transovo Free Chat really unlimited with no sign-up?',
    answer:
      'Yes. Open /chat and start asking right away with zero account wall, zero credit card, and zero daily message countdowns.',
  },
  {
    question: 'How do Transovo’s [1] citations prevent hallucinations?',
    answer:
      'Every cited claim links directly to the exact source passage that supports it, highlighted in context so you can verify facts in one click instead of hunting through a generic webpage.',
  },
  {
    question: 'Can I upload PDFs, images, audio, and video for free?',
    answer:
      'Yes. Drop PNG, JPG, PDF, MP4, WAV, MP3, CSV, or TXT files straight into the composer without signing in.',
  },
  {
    question: 'What is the difference between Standard and Deep research modes?',
    answer:
      'Standard mode fans out across live sources in parallel for fast, crisp answers. Deep mode runs multi-round research and synthesis when you want a thorough cited brief.',
  },
  {
    question: 'How does Transovo make money if Chat is free?',
    answer:
      'Free Chat is our open front door. People who want an autonomous AI with its own computer to execute multi-step workflows upgrade to Transovo Agent, and creators can optionally unlock Specialty Style Packs in Images Studio.',
  },
  {
    question: 'When should I use Free Chat vs. Images or Builder?',
    answer:
      'Use Free Chat for research, answers, file analysis, and exact math. Switch to Images Studio for transparent PNGs, logos, and visuals, or open Builder to design and ship websites and SaaS web apps.',
  },
]

export default function FreeChatLandingPage() {
  return (
    <>
      <MarketingNav current="free-chat" />
      <main id="main">
        <ChatLandingHero />

        <section className="border-b border-border/70 bg-background py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">
                PROOF, NOT HALLUCINATIONS
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
                Every [1] links to the exact sentence it came from.
              </h2>
              <p className="mt-3 text-base text-[#4b5f73]">
                Click any citation pill below or switch to the YouTube transcript tab to see how Transovo verifies
                claims inline.
              </p>
            </div>

            <div className="mt-8">
              <CitationProofDemo />
            </div>
          </div>
        </section>

        <ChatFeatureBentoAndCompare />

        <section className="border-b border-border/70 bg-background py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">FREQUENTLY ASKED</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
                Questions about Free Chat
              </h2>
            </div>
            <FaqList items={FAQ_ITEMS} className="mt-10" />
          </div>
        </section>

        <section className="bg-[#f8fbff] py-16 text-center lg:py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-8">
            <h2 className="text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Ready in 2 seconds. Zero sign-up.
            </h2>
            <p className="mt-3 text-base text-[#4b5f73]">
              Ask your first question with live search, verified citations, and file uploads — free forever.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={hrefs.chat}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-primary px-7 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md"
              >
                Open Free Chat
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
        </section>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(FAQ_ITEMS)) }}
        />
      </main>
      <StickyMobileCta heroSentinelId="chat-hero-sentinel" label="Open Free Chat — Free" href={hrefs.chat} />
    </>
  )
}
