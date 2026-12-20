import type { Metadata } from 'next'
import { MarketingNav } from '../../../components/marketing/nav'
import { hrefs, siteOrigin } from '../../../components/marketing/links'
import { FaqList, faqJsonLd, type FaqItem } from '../../../components/marketing/faq'
import { ImagesLandingHero } from '../../../components/marketing/images-landing/images-hero'
import { ImagesMasonryGallery } from '../../../components/marketing/images-landing/images-masonry-gallery'
import { ImagesDifferentiators } from '../../../components/marketing/images-landing/images-differentiators'
import { ImagesPricingAndTrust } from '../../../components/marketing/images-landing/images-pricing-and-trust'
import { StickyMobileCta } from '../../../components/marketing/shared/harbor-primitives'

const title = 'Free AI Image Generator, Logos & Transparent PNGs — No Sign-Up | Transovo AI'
const description =
  'Create studio-grade images, vector-clean logos, die-cut stickers, and true transparent PNGs for free with zero sign-up, zero watermarks, and private-by-default history.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: siteOrigin + '/ai-images' },
  openGraph: {
    title,
    description,
    url: siteOrigin + '/ai-images',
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
    question: 'Is Transovo Images Studio really free with no credits?',
    answer:
      'Yes. Standard image generation, transparent PNGs, Instant Edit mode, and 1× / 4× / 8× batch creation are 100% free with no account wall or watermarks.',
  },
  {
    question: 'Are the transparent PNGs true alpha cutouts?',
    answer:
      'Yes. Logos and die-cut stickers are generated with clean native alpha transparency so you can drop them directly onto dark websites, slide decks, or merch with zero halo.',
  },
  {
    question: 'Are my generated images private?',
    answer:
      'Yes. Everything you create in Images Studio is private by default and never posted to a public community feed.',
  },
  {
    question: 'Can I upload an existing photo and edit it in plain English?',
    answer:
      'Yes. Upload any PNG, JPEG, or WebP in Instant Edit mode and describe the change you want — from lighting and backdrops to restyling.',
  },
  {
    question: 'What are Specialty Style Packs?',
    answer:
      'Specialty Style Packs are optional curated visual packs for commercial and brand aesthetics. All core image generation and built-in Signature Styles stay free forever.',
  },
]

export default function AiImagesLandingPage() {
  return (
    <>
      <MarketingNav current="ai-images" />
      <main id="main">
        <ImagesLandingHero />
        <ImagesMasonryGallery />
        <ImagesDifferentiators />
        <ImagesPricingAndTrust />

        <section className="border-b border-border/70 bg-background py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">FREQUENTLY ASKED</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
                Questions about Images Studio
              </h2>
            </div>
            <FaqList items={FAQ_ITEMS} className="mt-10" />
          </div>
        </section>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(FAQ_ITEMS)) }}
        />
      </main>
      <StickyMobileCta
        heroSentinelId="images-hero-sentinel"
        label="Open Images Studio — Free"
        href={hrefs.images}
      />
    </>
  )
}
