'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowRight, Grid2X2, Layers, Sparkles, Wand2 } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { CHECKERBOARD_STYLE } from '../shared/harbor-primitives'
import { Button } from '@/components/ui/button'

const SIGNATURE_STYLE_CARDS = [
  {
    id: 'transovo-3d-character',
    name: 'Transovo 3D Character',
    desc: 'Tactile stylized 3D renders',
    thumb: '/images/showcase/thumb-transovo-3d-character.webp',
  },
  {
    id: 'anime-manga-hero',
    name: 'Anime Manga Hero',
    desc: 'Theatrical cel-shaded key art',
    thumb: '/images/showcase/thumb-anime-manga-hero.webp',
  },
  {
    id: 'die-cut-stickers',
    name: 'Die-Cut Stickers',
    desc: 'Glossy vinyl cutout PNGs',
    thumb: '/images/showcase/thumb-die-cut-stickers.webp',
  },
  {
    id: 'claymation-toy-figure',
    name: 'Claymation Toy',
    desc: 'Hand-sculpted stop-motion charm',
    thumb: '/images/showcase/thumb-claymation-toy-figure.webp',
  },
  {
    id: 'cyberpunk-neon-cinematic',
    name: 'Cyberpunk Neon',
    desc: 'Rain-slicked nocturnal cinema',
    thumb: '/images/showcase/thumb-cyberpunk-neon-cinematic.webp',
  },
  {
    id: 'vintage-comic-popart',
    name: 'Vintage Comic',
    desc: 'Halftone ink & retro plates',
    thumb: '/images/showcase/thumb-vintage-comic-popart.webp',
  },
  {
    id: 'studio-executive-portrait',
    name: 'Studio Portrait',
    desc: 'Editorial campaign lighting',
    thumb: '/images/showcase/thumb-studio-executive-portrait.webp',
  },
] as const

const BATCH_THUMBS = [
  '/images/studio/showcase-product-1.webp',
  '/images/studio/showcase-product-2.webp',
  '/images/studio/style-food-magazine.webp',
  '/images/studio/style-isometric-diorama.webp',
] as const

export function ImagesDifferentiators() {
  const [surface, setSurface] = useState<'checker' | 'light' | 'dark'>('checker')
  const [cutout, setCutout] = useState<'corgi' | 'falcon'>('corgi')
  const [editSplit, setEditSplit] = useState(52)

  return (
    <div id="features">
      {/* Band A: True Transparent PNGs with Live Surface Switcher */}
      <section className="border-b border-border/70 bg-background py-16 lg:py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
              <Layers className="size-3.5" aria-hidden />
              REAL ALPHA TRANSPARENCY
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Logos and stickers ready to drop anywhere.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#4b5f73]">
              Generate native transparent PNGs with crisp, halo-free edges — ready for slide decks, websites, merch,
              and product packaging without touching an external background remover.
            </p>
            <div className="mt-6">
              <Link
                href="/images?transparent=1&src=lp-alpha"
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md"
              >
                Create a Transparent PNG
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-3xl border border-[#dce6f4] bg-white shadow-[0_20px_50px_-20px_rgba(11,31,51,0.14)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5edf7] bg-[#f8fbff] px-4 py-3">
                <div className="flex items-center gap-1.5" role="group" aria-label="Choose transparent PNG sample">
                  <Button variant="ghost" size="sm"
                    type="button"
                    onClick={() => setCutout('corgi')}
                    aria-pressed={cutout === 'corgi'}
                    className={cn(
                      'inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-medium transition-colors sm:min-h-[34px]',
                      cutout === 'corgi'
                        ? 'bg-[#0b1f33] text-white'
                        : 'text-[#4b5f73] hover:bg-muted hover:text-[#0b1f33]',
                    )}
                  >
                    Corgi Sticker
                  </Button>
                  <Button variant="ghost" size="sm"
                    type="button"
                    onClick={() => setCutout('falcon')}
                    aria-pressed={cutout === 'falcon'}
                    className={cn(
                      'inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-medium transition-colors sm:min-h-[34px]',
                      cutout === 'falcon'
                        ? 'bg-[#0b1f33] text-white'
                        : 'text-[#4b5f73] hover:bg-muted hover:text-[#0b1f33]',
                    )}
                  >
                    Falcon Logo
                  </Button>
                </div>

                <div className="flex items-center gap-1" role="group" aria-label="Preview background surface">
                  {(
                    [
                      { id: 'checker', label: 'Checkerboard' },
                      { id: 'light', label: 'Light' },
                      { id: 'dark', label: 'Dark' },
                    ] as const
                  ).map((mode) => (
                    <Button variant="default" size="sm"
                      key={mode.id}
                      type="button"
                      onClick={() => setSurface(mode.id)}
                      aria-pressed={surface === mode.id}
                      className={cn(
                        'inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-medium transition-all sm:min-h-[34px]',
                        surface === mode.id
                          ? 'bg-primary text-white shadow-xs'
                          : 'border border-[#dce6f4] bg-white text-[#334155] hover:bg-muted',
                      )}
                    >
                      {mode.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div
                className={cn(
                  'flex h-[280px] items-center justify-center p-6 transition-colors duration-300 sm:h-[340px]',
                  surface === 'light' && 'bg-white',
                  surface === 'dark' && 'bg-[#071a33]',
                )}
                style={surface === 'checker' ? CHECKERBOARD_STYLE : undefined}
              >
                <img
                  src={
                    cutout === 'corgi'
                      ? '/images/showcase/lora-die-cut-stickers.png'
                      : '/images/studio/style-logo-vector.png'
                  }
                  alt={cutout === 'corgi' ? 'Die-cut corgi transparent PNG' : 'Minimalist falcon transparent PNG'}
                  width={320}
                  height={320}
                  className="max-h-full w-auto object-contain drop-shadow-[0_14px_24px_rgba(11,31,51,0.18)]"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band B: Signature Styles Showcase */}
      <section id="styles" className="border-b border-border/70 bg-muted/45 py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
                <Sparkles className="size-3.5" aria-hidden />
                SIGNATURE STYLES
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
                Art direction built in — not prompt gymnastics.
              </h2>
            </div>
            <span className="inline-flex items-center self-start rounded-full border border-[#c7dcff] bg-[#eef4ff] px-3.5 py-1.5 text-xs font-semibold text-[#0f3fc4] md:self-auto">
              7 Signature Styles + 12 Editorial &amp; Design Presets
            </span>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
            {SIGNATURE_STYLE_CARDS.map((s) => (
              <Link
                key={s.id}
                href={'/images?style=' + encodeURIComponent(s.id) + '&src=lp-style'}
                className="group overflow-hidden rounded-2xl border border-[#dce6f4] bg-white shadow-2xs transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
              >
                <div className="aspect-[4/3] overflow-hidden bg-muted">
                  <img
                    src={s.thumb}
                    alt={s.name}
                    width={400}
                    height={300}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                </div>
                <div className="p-3.5">
                  <p className="text-sm font-semibold text-[#0b1f33] group-hover:text-primary">{s.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{s.desc}</p>
                </div>
              </Link>
            ))}

            <Link
              href="/images?src=lp-style-all"
              className="group flex flex-col justify-between rounded-2xl border border-dashed border-[#b8cef2] bg-[#f8fbff] p-5 transition-all hover:border-primary hover:bg-[#eef4ff]/60"
            >
              <div>
                <span className="inline-flex rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-primary shadow-2xs">
                  +12 more styles
                </span>
                <p className="mt-3 text-base font-semibold text-[#0b1f33]">Explore all styles in Studio</p>
                <p className="mt-1 text-xs leading-relaxed text-[#4b5f73]">
                  Editorial photography, architectural renders, luxury wordmarks, watercolor, and glass app icons.
                </p>
              </div>
              <span className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-primary">
                Open Studio
                <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* Band C: Interactive Instant Edit Slider + Batch Variations */}
      <section className="border-b border-border/70 bg-background py-16 lg:py-24">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 sm:px-8 lg:grid-cols-2">
          {/* Instant Edit Before/After Slider */}
          <div className="flex flex-col justify-between rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs sm:p-7">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Wand2 className="size-4" aria-hidden />
                <span>INSTANT EDIT MODE</span>
              </div>
              <h3 className="mt-2.5 text-2xl font-semibold text-[#0b1f33]">Upload &amp; edit in plain English.</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Drag the slider to compare: <em>&ldquo;Change background to sunlit marble studio.&rdquo;</em>
              </p>

              <div className="relative mt-5 aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#dce6f4] bg-muted select-none">
                <img
                  src="/images/studio/showcase-edit-after.webp"
                  alt="Edited sunlit marble studio photo"
                  width={640}
                  height={400}
                  className="size-full object-cover"
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: 'inset(0 ' + (100 - editSplit) + '% 0 0)' }}
                >
                  <img
                    src="/images/studio/showcase-product-1.webp"
                    alt="Original product photo before edit"
                    width={640}
                    height={400}
                    className="size-full object-cover"
                  />
                </div>
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.4)]"
                  style={{ left: editSplit + '%' }}
                />
                <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-[#0b1f33]/80 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
                  Original
                </span>
                <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-primary/90 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
                  Edited
                </span>
              </div>

              <div className="mt-3 flex items-center gap-3">
                <label htmlFor="images-edit-compare-slider" className="text-xs font-medium text-muted-foreground">
                  Compare
                </label>
                <input
                  id="images-edit-compare-slider"
                  type="range"
                  min={10}
                  max={90}
                  value={editSplit}
                  onChange={(e) => setEditSplit(Number(e.target.value))}
                  aria-label="Before and after image edit comparison slider"
                  className="min-h-[44px] w-full cursor-pointer accent-primary"
                />
              </div>
            </div>

            <Link
              href="/images?mode=edit&src=lp-edit"
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Try Edit Mode in Studio
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>

          {/* 1x / 4x / 8x Batch Variations */}
          <div className="flex flex-col justify-between rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs sm:p-7">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Grid2X2 className="size-4" aria-hidden />
                <span>BATCH CREATE (1× / 4× / 8×)</span>
              </div>
              <h3 className="mt-2.5 text-2xl font-semibold text-[#0b1f33]">
                Explore 1×, 4×, or 8× variations at once.
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Fan out multiple compositions from a single prompt with zero credit anxiety — keep the winner, download
                at full resolution, and stay private by default.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                {BATCH_THUMBS.map((src, idx) => (
                  <div
                    key={src}
                    className="overflow-hidden rounded-xl border border-[#dce6f4] bg-muted aspect-[4/3]"
                  >
                    <img
                      src={src}
                      alt={'Batch variation ' + (idx + 1)}
                      width={360}
                      height={270}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  </div>
                ))}
              </div>
            </div>

            <Link
              href="/images?src=lp-batch"
              className="mt-6 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Generate a 4× batch free
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
