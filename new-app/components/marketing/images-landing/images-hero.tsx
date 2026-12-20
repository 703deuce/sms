'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ArrowRight, Check, Layers, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '../../../lib/utils'
import { CHECKERBOARD_STYLE, HarborEyebrow } from '../shared/harbor-primitives'

const HERO_STYLES = [
  { id: '', label: 'Auto style' },
  { id: 'die-cut-stickers', label: 'Die-Cut Stickers' },
  { id: 'minimalist-vector-logo', label: 'Minimalist Vector Logo' },
  { id: 'transovo-3d-character', label: 'Transovo 3D Character' },
  { id: 'claymation-toy-figure', label: 'Claymation Toy Figure' },
  { id: 'anime-manga-hero', label: 'Anime Manga Hero' },
  { id: 'cyberpunk-neon-cinematic', label: 'Cyberpunk Neon Cinema' },
  { id: 'studio-executive-portrait', label: 'Studio Executive Portrait' },
] as const

const STARTER_PILLS = [
  {
    label: 'Die-cut corgi sticker (PNG)',
    prompt: 'A happy sitting corgi puppy wearing gold sunglasses, thick white die-cut sticker border',
    style: 'die-cut-stickers',
    transparent: true,
  },
  {
    label: 'Minimalist falcon logo (PNG)',
    prompt: 'Minimalist geometric falcon emblem in cobalt blue and deep navy',
    style: 'minimalist-vector-logo',
    transparent: true,
  },
  {
    label: 'Luxury perfume product shot',
    prompt: 'Faceted crystal perfume bottle filled with golden amber fragrance on a warm travertine stone plinth',
    style: 'editorial-product',
    transparent: false,
  },
  {
    label: 'Claymation panda chef',
    prompt: 'A friendly little chef panda holding a steaming bowl of ramen, handcrafted stop-motion clay figure',
    style: 'claymation-toy-figure',
    transparent: false,
  },
] as const

const HERO_TEASER_TILES = [
  {
    title: 'SOLIS Crystal Perfume',
    src: '/images/showcase/showcase-portrait-3x4.webp',
    transparent: false,
    tag: 'Editorial Photo',
  },
  {
    title: 'Cool Corgi Die-Cut Sticker',
    src: '/images/showcase/lora-die-cut-stickers.png',
    transparent: true,
    tag: 'Transparent PNG',
  },
  {
    title: 'Ramen Chef Panda',
    src: '/images/showcase/lora-claymation-toy-figure.webp',
    transparent: false,
    tag: 'Signature Style',
  },
  {
    title: 'Apex Falcon Emblem',
    src: '/images/studio/style-logo-vector.png',
    transparent: true,
    tag: 'Vector Logo PNG',
  },
] as const

export function ImagesLandingHero() {
  const router = useRouter()
  const [prompt, setPrompt] = useState('')
  const [styleId, setStyleId] = useState('')
  const [transparent, setTransparent] = useState(false)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = prompt.trim()
    const params = new URLSearchParams({ src: 'lp-hero' })
    if (clean) {
      params.set('prompt', clean)
      params.set('autorun', '1')
    }
    if (styleId) params.set('style', styleId)
    if (transparent) params.set('transparent', '1')
    router.push('/images?' + params.toString())
  }

  return (
    <section
      id="images-hero-sentinel"
      className="relative overflow-hidden border-b border-border/70 bg-background"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_75%_55%_at_50%_-10%,rgba(22,82,240,0.12),rgba(99,102,241,0.06)_48%,transparent_75%)]"
      />

      <div className="relative mx-auto max-w-6xl px-4 pt-10 pb-14 sm:px-8 sm:pt-14 sm:pb-16">
        <div className="mx-auto max-w-3xl text-center">
          <HarborEyebrow pulse>
            Free Forever · No Sign-Up Required · Private by Default
          </HarborEyebrow>

          <h1 className="mt-5 text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.03em] text-[#0b1f33] sm:text-5xl lg:text-[3.35rem]">
            Create studio-grade images, logos, and transparent PNGs — free.
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[#4b5f73] sm:text-lg">
            Type any idea or pick a Signature Style. Generate crisp editorial photos, die-cut stickers, and
            vector-clean logos with real transparent backgrounds — no credits, no watermarks, no download caps.
          </p>
        </div>

        {/* Interactive Try-a-Prompt Bar */}
        <form
          onSubmit={handleSubmit}
          className="mx-auto mt-7 max-w-3xl rounded-2xl border border-[#d6e2f0] bg-white p-3 shadow-[0_20px_50px_-18px_rgba(11,31,51,0.16)] transition-shadow focus-within:border-primary/50 focus-within:shadow-[0_24px_60px_-18px_rgba(22,82,240,0.2)] sm:p-4"
        >
          <label htmlFor="ai-images-hero-prompt" className="sr-only">
            Describe the image you want to create
          </label>
          <Input
            id="ai-images-hero-prompt"
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="A falcon logo on a clear background"
            className="min-h-[44px] h-11 w-full border-0 bg-transparent px-2 text-base text-[#0b1f33] shadow-none placeholder:text-slate-400 focus-visible:ring-0"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#eef3fa] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="ai-images-style-select">
                Choose a Signature Style
              </label>
              <Select
                value={styleId || '__auto__'}
                onValueChange={(val) => setStyleId(val === '__auto__' || !val ? '' : val)}
              >
                <SelectTrigger
                  id="ai-images-style-select"
                  aria-label="Choose a Signature Style"
                  size="default"
                  className="min-h-[44px] rounded-full border-[#dce6f4] bg-[#f8fbff] px-3.5 text-xs font-medium text-[#0b1f33] hover:border-primary/40 sm:min-h-0 sm:h-9"
                >
                  <SelectValue placeholder="Auto style">{HERO_STYLES.find((s) => s.id === styleId)?.label ?? 'Auto style'}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {HERO_STYLES.map((s) => (
                    <SelectItem key={s.id || 'auto'} value={s.id || '__auto__'}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTransparent((v) => !v)}
                aria-pressed={transparent}
                className={cn(
                  'min-h-[44px] rounded-full px-3.5 text-xs sm:min-h-0 sm:h-9',
                  transparent
                    ? 'border-primary bg-[#eef4ff] text-[#0f3fc4] hover:bg-[#e3edff] hover:text-[#0f3fc4]'
                    : 'border-[#dce6f4] bg-white text-[#4b5f73] hover:bg-muted hover:text-[#0b1f33]',
                )}
              >
                {transparent ? <Check className="size-3.5" aria-hidden /> : <Layers className="size-3.5" aria-hidden />}
                Transparent PNG
              </Button>
            </div>

            <Button
              type="submit"
              size="lg"
              className="min-h-[44px] w-full rounded-full px-5 shadow-xs hover:bg-[#0f3fc4] sm:min-h-0 sm:h-9 sm:w-auto"
            >
              <Sparkles className="size-4" aria-hidden />
              <span>Create Free</span>
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          </div>
        </form>

        {/* 4 One-Click Starter Pills */}
        <div className="mx-auto mt-4 grid max-w-3xl grid-cols-1 gap-2 sm:grid-cols-2">
          {STARTER_PILLS.map((pill) => {
            const params = new URLSearchParams({
              prompt: pill.prompt,
              style: pill.style,
              autorun: '1',
              src: 'lp-hero-chip',
            })
            if (pill.transparent) params.set('transparent', '1')
            return (
              <Link
                key={pill.label}
                href={'/images?' + params.toString()}
                className="group flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[#e2ebf5] bg-white/95 px-3.5 py-2 text-xs font-medium text-[#334155] shadow-2xs transition-all hover:border-primary/40 hover:bg-[#f8fbff] hover:text-[#0b1f33]"
              >
                <span className="truncate">{pill.label}</span>
                <ArrowRight
                  className="size-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden
                />
              </Link>
            )
          })}
        </div>

        {/* Above-the-Fold 4-Tile Visual Proof Strip */}
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {HERO_TEASER_TILES.map((tile) => (
            <Link
              key={tile.title}
              href={'/images?src=lp-hero-tile'}
              className="group relative overflow-hidden rounded-2xl border border-[#dce6f4] bg-white shadow-xs transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md"
              style={tile.transparent ? CHECKERBOARD_STYLE : undefined}
            >
              <div className="aspect-[4/3] w-full overflow-hidden">
                <img
                  src={tile.src}
                  alt={tile.title}
                  width={512}
                  height={384}
                  className={cn(
                    'size-full transition-transform duration-500 group-hover:scale-[1.03]',
                    tile.transparent ? 'object-contain p-3' : 'object-cover',
                  )}
                />
              </div>
              <div className="border-t border-[#e5edf7] bg-white/95 px-3 py-2">
                <p className="truncate text-xs font-semibold text-[#0b1f33]">{tile.title}</p>
                <p className="text-[11px] text-muted-foreground">{tile.tag}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
