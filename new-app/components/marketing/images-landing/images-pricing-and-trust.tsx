'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowRight, Check, Lock, Sparkles, X } from 'lucide-react'
import { hrefs } from '../links'
import { Button } from '@/components/ui/button'

const TRUST_ROWS = [
  {
    feature: 'Base Image Generation',
    transovo: 'Free Forever ($0)',
    typical: 'Daily credit caps / $10–$30/mo',
  },
  {
    feature: 'Sign-Up Required to Start',
    transovo: 'None — create in 1 click',
    typical: 'Account + email wall',
  },
  {
    feature: 'Privacy by Default',
    transovo: 'Private — never posted to a public feed',
    typical: 'Public by default on free tiers',
  },
  {
    feature: 'True Transparent PNGs',
    transovo: 'Built-in, free',
    typical: 'Paid add-on or external tool',
  },
  {
    feature: 'Download Limits & Watermarks',
    transovo: 'Unlimited full-res, zero watermarks',
    typical: 'Capped or watermarked',
  },
] as const

const PACK_PREVIEWS = [
  { title: 'Luxury Packaging', src: '/images/studio/showcase-product-2.webp' },
  { title: 'Isometric SaaS', src: '/images/studio/style-isometric-diorama.webp' },
  { title: 'Editorial Food', src: '/images/studio/style-food-magazine.webp' },
  { title: 'Watercolor Story', src: '/images/studio/style-watercolor-editorial.webp' },
  { title: 'Luxury Wordmark', src: '/images/studio/style-luxury-wordmark.webp' },
  { title: 'Architectural Space', src: '/images/studio/style-arch.webp' },
] as const

export function ImagesPricingAndTrust() {
  const [packModalOpen, setPackModalOpen] = useState(false)

  return (
    <>
      {/* Trust Comparison Strip */}
      <section className="border-b border-border/70 bg-muted/45 py-16 lg:py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
              <Lock className="size-3.5" aria-hidden />
              FREE FOREVER · PRIVATE BY DEFAULT
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              How Transovo Images Studio compares
            </h2>
          </div>

          <div className="mt-8 overflow-hidden rounded-3xl border border-[#dce6f4] bg-white shadow-xs">
            <div className="hidden grid-cols-[1.2fr_1fr_1fr] border-b border-[#e5edf7] bg-[#f8fbff] px-6 py-4 text-sm font-semibold sm:grid">
              <span className="text-[#0b1f33]">Capability</span>
              <span className="text-[#0f3fc4]">Transovo Images Studio</span>
              <span className="text-[#4b5f73]">Credit-Gated Generators</span>
            </div>
            <div className="divide-y divide-[#eef3fa]">
              {TRUST_ROWS.map((row) => (
                <div
                  key={row.feature}
                  className="grid gap-2 px-5 py-4 text-sm sm:grid-cols-[1.2fr_1fr_1fr] sm:items-center sm:px-6"
                >
                  <p className="font-semibold text-[#0b1f33]">{row.feature}</p>
                  <p className="flex items-center gap-1.5 font-semibold text-emerald-700">
                    <Check className="size-4 shrink-0" aria-hidden />
                    <span>{row.transovo}</span>
                  </p>
                  <p className="text-slate-500">{row.typical}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Clean Placeholder Pricing */}
      <section id="pricing" className="border-b border-border/70 bg-background py-16 lg:py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">SIMPLE PRICING</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Free to create. Optional packs when you want more styles.
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {/* Free Studio Card */}
            <div className="flex flex-col justify-between rounded-3xl border-2 border-primary bg-white p-6 shadow-[0_20px_50px_-24px_rgba(22,82,240,0.25)] sm:p-8">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xl font-semibold text-[#0b1f33]">Images Studio Free</h3>
                  <span className="rounded-full bg-[#eef4ff] px-3 py-1 text-xs font-semibold text-[#0f3fc4]">
                    Always Free
                  </span>
                </div>
                <p className="mt-4 text-4xl font-semibold tracking-tight text-[#0b1f33]">
                  $0 <span className="text-sm font-normal text-muted-foreground">/ forever</span>
                </p>
                <ul className="mt-6 space-y-2.5 text-sm text-[#334155]">
                  {[
                    'Unlimited standard image generation with no credits',
                    'All 5 aspect ratios (1:1, 16:9, 9:16, 3:4, 4:3)',
                    'Native True Transparent PNGs & die-cut stickers',
                    'Instant Edit mode + 1× / 4× / 8× batch creation',
                    'Full-res watermark-free downloads, private by default',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                href="/images?src=lp-pricing-free"
                className="mt-7 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md"
              >
                Open Images Studio — Free
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>

            {/* Specialty Style Packs Placeholder Card */}
            <div className="flex flex-col justify-between rounded-3xl border border-[#dce6f4] bg-[#f8fbff] p-6 sm:p-8">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-xl font-semibold text-[#0b1f33]">
                    <Sparkles className="size-4 text-primary" aria-hidden />
                    Specialty Style Packs
                  </h3>
                  <span className="rounded-full border border-[#dce6f4] bg-white px-3 py-1 text-xs font-medium text-[#4b5f73]">
                    Placeholder
                  </span>
                </div>
                <p className="mt-4 text-4xl font-semibold tracking-tight text-[#0b1f33]">
                  $9 <span className="text-sm font-normal text-muted-foreground">/ pack (Placeholder)</span>
                </p>
                <p className="mt-3 text-sm leading-relaxed text-[#4b5f73]">
                  Optional commercial &amp; artist-curated style packs (Luxury Packaging, Isometric SaaS, Editorial
                  Fashion) layered on top of the free studio.
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#334155]">
                  {[
                    'One-time pack unlock — never pay per image',
                    'Consistent brand lighting & color direction',
                    'Base Studio stays 100% free forever',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7 flex flex-col gap-2 sm:flex-row">
                <Button variant="outline"
                  type="button"
                  onClick={() => setPackModalOpen(true)}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full border border-[#dce6f4] bg-white px-5 text-sm font-medium text-[#0b1f33] shadow-2xs transition-colors hover:bg-muted"
                >
                  Preview Style Pack
                </Button>
                <Link
                  href="/images?src=lp-pricing-styles"
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#0b1f33] px-5 text-sm font-medium text-white transition-colors hover:bg-[#17304d]"
                >
                  Try Free Styles
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            </div>
          </div>

          <div className="mt-8 rounded-2xl border border-[#e5edf7] bg-[#f8fbff] px-5 py-4 text-center text-sm text-[#4b5f73]">
            Want to drop your new visuals straight into a live website or SaaS app?{' '}
            <Link href={hrefs.builder} className="inline-flex min-h-[44px] items-center font-semibold text-primary hover:underline">
              Explore Transovo Builder →
            </Link>
          </div>
        </div>
      </section>

      {/* Final Harbor Navy CTA Band */}
      <section className="relative overflow-hidden bg-[#071a33] py-16 text-center text-white lg:py-20">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(22,82,240,0.3),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-3xl px-4 sm:px-8">
          <h2 className="text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
            Your next visual is one prompt away.
          </h2>
          <p className="mt-3 text-base text-slate-300">Zero sign-up. Zero credits. Private by default.</p>
          <div className="mt-7 flex justify-center">
            <Link
              href="/images?src=lp-final-cta"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-primary px-7 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md"
            >
              Open Images Studio — Free
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      {/* Specialty Style Pack Preview Modal (IMG-LP-011) */}
      {packModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Specialty Style Pack Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f33]/60 p-4 backdrop-blur-xs"
          onClick={() => setPackModalOpen(false)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#dce6f4] bg-white p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="rounded-full bg-[#eef4ff] px-2.5 py-1 text-[11px] font-semibold text-[#0f3fc4]">
                  Coming Soon · Placeholder ($9/pack)
                </span>
                <h3 className="mt-2 text-xl font-semibold text-[#0b1f33]">Commercial &amp; Brand Style Pack</h3>
              </div>
              <Button variant="ghost"
                type="button"
                onClick={() => setPackModalOpen(false)}
                aria-label="Close style pack preview"
                className="flex size-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dce6f4] text-[#4b5f73] hover:bg-muted hover:text-[#0b1f33]"
              >
                <X className="size-5" aria-hidden />
              </Button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {PACK_PREVIEWS.map((item) => (
                <div key={item.title} className="overflow-hidden rounded-xl border border-[#dce6f4] bg-muted">
                  <img
                    src={item.src}
                    alt={item.title}
                    width={320}
                    height={240}
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <p className="bg-white px-2.5 py-1.5 text-xs font-medium text-[#0b1f33]">{item.title}</p>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-col gap-2 border-t border-[#eef3fa] pt-4 sm:flex-row sm:justify-end">
              <Button variant="ghost"
                type="button"
                onClick={() => setPackModalOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dce6f4] px-5 text-sm font-medium text-[#334155] hover:bg-muted"
              >
                Close
              </Button>
              <Link
                href="/images?src=lp-pack-modal"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-medium text-white hover:bg-[#0f3fc4]"
              >
                Try Free Styles Now
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
