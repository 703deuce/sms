'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { hrefs } from '../links'
import { CHECKERBOARD_STYLE, HarborPointList } from '../shared/harbor-primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const BULLETS = [
  'True Transparent PNGs & logos ready for decks, sites, and merch',
  'Signature Styles plus instant plain-English image editing',
  'Free forever, no watermarks, private-by-default history',
] as const

const STARTER_PILLS = [
  {
    label: 'Die-cut sticker (PNG)',
    prompt: 'Cute corgi puppy wearing gold sunglasses, crisp white die-cut sticker border',
    style: 'die-cut-stickers',
    transparent: true,
  },
  {
    label: 'Minimalist logo (PNG)',
    prompt: 'Minimalist geometric falcon emblem in cobalt blue and deep navy',
    style: 'minimalist-vector-logo',
    transparent: true,
  },
  {
    label: 'Editorial product photo',
    prompt: 'Faceted crystal perfume bottle on warm travertine stone plinth in golden studio light',
    style: 'editorial-product',
    transparent: false,
  },
] as const

export function HomeImagesShowcase() {
  const router = useRouter()
  const [miniPrompt, setMiniPrompt] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const q = miniPrompt.trim()
    const params = new URLSearchParams({ src: 'home-images' })
    if (q) {
      params.set('prompt', q)
      params.set('autorun', '1')
    }
    router.push('/images?' + params.toString())
  }

  return (
    <section id="images" className="border-b border-border/70 bg-background py-16 lg:py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-8 lg:grid-cols-12">
        {/* Left Copy (5 cols) */}
        <div className="lg:col-span-5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
            <Sparkles className="size-3.5" aria-hidden />
            FREE IMAGES STUDIO
          </p>
          <h2 className="mt-3 text-3xl font-light tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
            Create studio visuals, logos, and transparent PNGs — <span className="font-medium">free.</span>
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#4b5f73]">
            Turn a plain-English prompt into art-directed photography, Signature Styles, or crisp die-cut stickers with
            real transparent backgrounds. No sign-up, no credits, private by default.
          </p>

          <HarborPointList items={BULLETS} className="mt-6" />

          {/* Interactive Mini-Prompt Hook */}
          <form onSubmit={handleSubmit} className="mt-6 flex gap-2">
            <label htmlFor="home-images-mini-prompt" className="sr-only">
              Try an image prompt
            </label>
            <Input
              id="home-images-mini-prompt"
              type="text"
              value={miniPrompt}
              onChange={(e) => setMiniPrompt(e.target.value)}
              placeholder="Clear glass app icon"
              className="min-h-[44px] min-w-0 flex-1 rounded-full border border-[#d6e2f0] bg-[#f8fbff] px-4 text-sm text-[#0b1f33] placeholder:text-slate-400 focus:border-primary focus:bg-white focus:outline-none"
            />
            <Button variant="ghost" size="sm"
              type="submit"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full bg-[#0b1f33] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#17304d]"
            >
              Create →
            </Button>
          </form>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {STARTER_PILLS.map((p) => {
              const params = new URLSearchParams({
                prompt: p.prompt,
                style: p.style,
                autorun: '1',
                src: 'home-images',
              })
              if (p.transparent) params.set('transparent', '1')
              return (
                <Link
                  key={p.label}
                  href={'/images?' + params.toString()}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-[#dce6f4] bg-white px-3 text-xs font-medium text-[#334155] transition-colors hover:border-primary/40 hover:bg-[#eef4ff] hover:text-[#0f3fc4] sm:min-h-[34px]"
                >
                  {p.label}
                </Link>
              )
            })}
          </div>

          <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <Link
              href="/images?src=home-images"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md"
            >
              Open Images Studio — Free
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link
              href={hrefs.aiImages}
              className="inline-flex min-h-[46px] items-center justify-center rounded-full border border-[#dce6f4] bg-white px-5 text-sm font-medium text-[#0b1f33] transition-colors hover:bg-muted"
            >
              Explore Images
            </Link>
          </div>
        </div>

        {/* Right 3-Tile Mixed-Aspect Showcase (7 cols) */}
        <div className="lg:col-span-7">
          <div className="grid grid-cols-12 gap-3 rounded-3xl border border-[#dce6f4] bg-[#f8fbff] p-3 shadow-[0_20px_50px_-22px_rgba(11,31,51,0.14)] sm:p-4">
            {/* Tall 3:4 Editorial */}
            <div className="group relative col-span-7 overflow-hidden rounded-2xl border border-[#dce6f4] bg-white">
              <img
                src="/images/showcase/showcase-portrait-3x4.webp"
                alt="SOLIS crystal perfume editorial product photography"
                width={540}
                height={720}
                loading="lazy"
                className="aspect-[3/4] size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <Link
                href="/images?prompt=SOLIS+crystal+perfume+bottle+on+warm+travertine+plinth&style=editorial-product&src=home-images"
                className="absolute right-3 bottom-3 inline-flex min-h-[44px] items-center gap-1 rounded-full bg-white/95 px-3.5 text-xs font-semibold text-[#0b1f33] shadow-md backdrop-blur-xs transition-transform hover:scale-[1.02] sm:min-h-[36px]"
              >
                Remix in Studio →
              </Link>
            </div>

            {/* Right Stack: Transparent PNG + Signature Style */}
            <div className="col-span-5 flex flex-col gap-3">
              <div
                className="group relative flex flex-1 items-center justify-center overflow-hidden rounded-2xl border border-[#dce6f4] p-3"
                style={CHECKERBOARD_STYLE}
              >
                <span className="absolute top-2.5 left-2.5 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#0f3fc4] shadow-2xs">
                  Transparent PNG
                </span>
                <img
                  src="/images/showcase/lora-die-cut-stickers.png"
                  alt="Die-cut corgi transparent PNG cutout"
                  width={320}
                  height={320}
                  loading="lazy"
                  className="max-h-[150px] w-auto object-contain transition-transform duration-500 group-hover:scale-[1.05]"
                />
                <Link
                  href="/images?prompt=Die-cut+corgi+puppy+sticker+wearing+sunglasses&style=die-cut-stickers&transparent=1&src=home-images"
                  aria-label="Remix Transparent PNG in Studio"
                  className="absolute right-2.5 bottom-2.5 inline-flex min-h-[44px] items-center rounded-full border border-[#dce6f4] bg-white/95 px-3 text-xs font-medium text-[#0b1f33] shadow-sm backdrop-blur transition-colors hover:bg-[#eef4ff] hover:text-[#0f3fc4] sm:min-h-[34px]"
                >
                  Remix →
                </Link>
              </div>

              <div className="group relative flex-1 overflow-hidden rounded-2xl border border-[#dce6f4] bg-white">
                <img
                  src="/images/showcase/lora-claymation-toy-figure.webp"
                  alt="Ramen Chef Panda Signature Style"
                  width={320}
                  height={320}
                  loading="lazy"
                  className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
                <Link
                  href="/images?prompt=Friendly+little+chef+panda+holding+ramen&style=claymation-toy-figure&src=home-images"
                  className="absolute right-2.5 bottom-2.5 inline-flex min-h-[44px] items-center rounded-full bg-white/95 px-3 text-[11px] font-semibold text-[#0b1f33] shadow-sm sm:min-h-[34px]"
                >
                  Remix →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
