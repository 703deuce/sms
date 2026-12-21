'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { CHECKERBOARD_STYLE } from '../shared/harbor-primitives'
import { Button } from '@/components/ui/button'

type GalleryFilter = 'all' | 'png' | 'styles' | 'editorial' | 'stickers'

interface GalleryTile {
  id: string
  title: string
  imageUrl: string
  aspectClass: string
  prompt: string
  styleId: string
  transparent?: boolean
  groups: GalleryFilter[]
}

const FILTERS: { id: GalleryFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'png', label: 'Transparent PNGs & Logos' },
  { id: 'styles', label: 'Signature Styles' },
  { id: 'editorial', label: 'Editorial & Photo' },
  { id: 'stickers', label: 'Stickers & 3D' },
]

const GALLERY_TILES: GalleryTile[] = [
  {
    id: 'perfume',
    title: 'SOLIS Crystal Perfume',
    imageUrl: '/images/showcase/showcase-portrait-3x4.webp',
    aspectClass: 'aspect-[3/4]',
    prompt: 'SOLIS faceted crystal perfume bottle filled with golden amber fragrance on a warm travertine plinth',
    styleId: 'editorial-product',
    groups: ['all', 'editorial'],
  },
  {
    id: 'corgi',
    title: 'Cool Corgi Die-Cut Sticker',
    imageUrl: '/images/showcase/lora-die-cut-stickers.png',
    aspectClass: 'aspect-square',
    prompt: 'A happy sitting corgi puppy wearing gold sunglasses, thick white die-cut sticker border',
    styleId: 'die-cut-stickers',
    transparent: true,
    groups: ['all', 'png', 'styles', 'stickers'],
  },
  {
    id: 'pavilion',
    title: 'Cliffside Coastal Pavilion',
    imageUrl: '/images/showcase/showcase-landscape-4x3.webp',
    aspectClass: 'aspect-[4/3]',
    prompt: 'Serene modernist coastal pavilion overlooking a calm blue sea at golden sunrise',
    styleId: 'architectural-digest',
    groups: ['all', 'editorial'],
  },
  {
    id: 'astro',
    title: 'Star Lantern Astronaut',
    imageUrl: '/images/showcase/lora-transovo-3d-character.webp',
    aspectClass: 'aspect-square',
    prompt: 'A confident young astronaut holding a glowing star lantern, warm cinematic studio lighting',
    styleId: 'transovo-3d-character',
    groups: ['all', 'styles', 'stickers'],
  },
  {
    id: 'falcon',
    title: 'Apex Falcon Brand Mark',
    imageUrl: '/images/studio/style-logo-vector.png',
    aspectClass: 'aspect-square',
    prompt: 'Minimalist geometric falcon emblem for Apex Cloud, cobalt blue and deep navy',
    styleId: 'minimalist-vector-logo',
    transparent: true,
    groups: ['all', 'png'],
  },
  {
    id: 'portrait',
    title: 'Editorial Creative Director',
    imageUrl: '/images/showcase/lora-studio-executive-portrait.webp',
    aspectClass: 'aspect-[3/4]',
    prompt: 'A charismatic creative director in a tailored dark jacket, soft editorial studio lighting',
    styleId: 'studio-executive-portrait',
    groups: ['all', 'styles', 'editorial'],
  },
  {
    id: 'panda',
    title: 'Ramen Chef Panda',
    imageUrl: '/images/showcase/lora-claymation-toy-figure.webp',
    aspectClass: 'aspect-square',
    prompt: 'A friendly little chef panda holding a steaming bowl of ramen, handcrafted stop-motion clay figure',
    styleId: 'claymation-toy-figure',
    groups: ['all', 'styles', 'stickers'],
  },
  {
    id: 'glass-icon',
    title: 'Sapphire Compass App Icon',
    imageUrl: '/images/studio/showcase-glass-icon.png',
    aspectClass: 'aspect-square',
    prompt: 'Frosted cobalt glass compass app icon with soft glowing rim',
    styleId: 'app-icon-glass',
    transparent: true,
    groups: ['all', 'png', 'stickers'],
  },
  {
    id: 'wide',
    title: 'Nordic Cinema Horizon',
    imageUrl: '/images/showcase/showcase-wide-16x9.webp',
    aspectClass: 'aspect-[16/9]',
    prompt: 'Widescreen editorial landscape at golden hour with dramatic sky reflections',
    styleId: 'architectural-digest',
    groups: ['all', 'editorial'],
  },
  {
    id: 'anime',
    title: 'Golden Hour Rooftop Blade',
    imageUrl: '/images/showcase/lora-anime-manga-hero.webp',
    aspectClass: 'aspect-square',
    prompt: 'A determined young hero with a glowing blade standing on a windy rooftop at golden hour',
    styleId: 'anime-manga-hero',
    groups: ['all', 'styles'],
  },
  {
    id: 'comic',
    title: 'Retro Jetpack Hero',
    imageUrl: '/images/showcase/lora-vintage-comic-popart.webp',
    aspectClass: 'aspect-square',
    prompt: 'A retro pop-art comic jetpack hero soaring over a city skyline',
    styleId: 'vintage-comic-popart',
    groups: ['all', 'styles'],
  },
  {
    id: 'cyber',
    title: 'Neo-Tokyo Courier',
    imageUrl: '/images/showcase/lora-cyberpunk-neon-cinematic.webp',
    aspectClass: 'aspect-[4/3]',
    prompt: 'A stylish cybernetic courier in a glowing visor jacket on a rain-slicked Tokyo street at night',
    styleId: 'cyberpunk-neon-cinematic',
    groups: ['all', 'styles', 'editorial'],
  },
]

export function ImagesMasonryGallery() {
  const [filter, setFilter] = useState<GalleryFilter>('all')
  const visible = GALLERY_TILES.filter((item) => item.groups.includes(filter))

  return (
    <section id="gallery" className="border-b border-border/70 bg-muted/45 py-16 lg:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-8">
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">CURATED STUDIO OUTPUTS</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Made in Transovo Images Studio
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter gallery by category">
            {FILTERS.map((f) => (
              <Button variant="default" size="sm"
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-3.5 text-xs font-medium transition-all sm:min-h-[38px]',
                  filter === f.id
                    ? 'bg-primary text-white shadow-xs'
                    : 'border border-[#dce6f4] bg-white text-[#334155] hover:bg-[#eef4ff]',
                )}
              >
                {f.label}
              </Button>
            ))}
          </div>
        </div>

        {/* True Mixed-Aspect Masonry: 2 columns on mobile, 4 on desktop */}
        <div className="mt-8 columns-2 gap-2.5 sm:gap-3.5 lg:columns-4">
          {visible.map((tile) => {
            const params = new URLSearchParams({
              prompt: tile.prompt,
              style: tile.styleId,
              src: 'lp-gallery',
            })
            if (tile.transparent) params.set('transparent', '1')
            const remixHref = '/images?' + params.toString()

            return (
              <div
                key={tile.id}
                className="group relative mb-2.5 break-inside-avoid overflow-hidden rounded-2xl border border-[#dce6f4] bg-white shadow-2xs transition-shadow hover:shadow-md sm:mb-3.5"
                style={tile.transparent ? CHECKERBOARD_STYLE : undefined}
              >
                <div className={cn('w-full overflow-hidden', tile.aspectClass)}>
                  <img
                    src={tile.imageUrl}
                    alt={tile.title}
                    width={640}
                    height={640}
                    loading="lazy"
                    className={cn(
                      'size-full transition-transform duration-500 group-hover:scale-[1.03]',
                      tile.transparent ? 'object-contain p-3.5' : 'object-cover',
                    )}
                  />
                </div>

                {/* Clean hover/focus overlay — zero permanent dark badges stamped on artwork */}
                <div className="pointer-events-auto absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0b1f33]/90 via-[#0b1f33]/55 to-transparent p-3 pt-10 opacity-100 transition-opacity duration-200 md:pointer-events-none md:opacity-0 md:group-hover:pointer-events-auto md:group-hover:opacity-100 md:group-focus-within:pointer-events-auto md:group-focus-within:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100">
                  <p className="line-clamp-2 text-xs leading-snug text-white/95">{tile.title}</p>
                  <Link
                    href={remixHref}
                    className="mt-2 inline-flex min-h-[44px] items-center gap-1 rounded-full bg-white px-3.5 text-xs font-semibold text-[#0b1f33] shadow-sm transition-colors hover:bg-[#eef4ff] sm:min-h-[34px]"
                  >
                    Remix this
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
