'use client'

import { Download, Expand, Pencil, RefreshCw, Sparkles, Trash2, X } from 'lucide-react'
import { getStyleById, type AspectRatioId, type ShowcaseItem } from '@/lib/image-styles'
import { creationCardBadgeLabel } from '@/lib/images-creation-badge'
import { getImageDownloadFilename, type StoredCreation } from '@/lib/image-gallery-db'
import {
  ASPECT_RATIO_CSS,
  CHECKERBOARD_STYLE,
  triggerDownload,
} from '@/components/images-studio/images-studio-types'
import { Button } from '@/components/ui/button'

export function GenerationSkeletonCard({
  aspectRatio,
  stageText,
  elapsedSec,
  index,
  total,
  onCancel,
}: {
  aspectRatio: AspectRatioId
  stageText: string
  elapsedSec: number
  index: number
  total: number
  onCancel: () => void
}) {
  return (
    <article
      data-testid="generation-skeleton-card"
      data-aspect={aspectRatio}
      style={{ aspectRatio: ASPECT_RATIO_CSS[aspectRatio] }}
      className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-[#1652f0]/25 bg-gradient-to-br from-[#eef4ff] via-[#f8fbff] to-[#e6f0ff] p-3 shadow-[0_12px_36px_-20px_rgba(22,82,240,0.35)] md:rounded-2xl"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_30%_25%,rgba(22,82,240,0.14),transparent_55%),radial-gradient(circle_at_80%_75%,rgba(56,189,248,0.16),transparent_55%)]"
      />

      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1652f0]/20 bg-white/85 px-2.5 py-0.5 text-[10px] font-semibold text-[#1652f0] backdrop-blur-sm">
          <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[#1652f0]" />
          <span>{total > 1 ? `Rendering ${index + 1}/${total}` : 'Creating'}</span>
        </span>
        <span className="rounded-full bg-white/80 px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums text-slate-600 backdrop-blur-sm">
          {elapsedSec}s
        </span>
      </div>

      <div className="relative z-10 space-y-2">
        <p className="line-clamp-2 text-xs font-medium leading-snug text-slate-800">
          {stageText || 'Composing scene…'}
        </p>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-medium text-slate-500">{aspectRatio}</span>
          {index === 0 && (
            <Button variant="outline"
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 rounded-full border border-slate-300/80 bg-white/90 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 transition hover:bg-white hover:text-slate-950 h-auto"
            >
              <X className="h-2.5 w-2.5" />
              Cancel
            </Button>
          )}
        </div>
      </div>
    </article>
  )
}

export function MasonryShowcaseCard({
  item,
  onOpen,
  onUsePrompt,
  onRemix,
  onEdit,
}: {
  item: ShowcaseItem
  onOpen: () => void
  onUsePrompt: () => void
  onRemix: () => void
  onEdit: () => void
}) {
  return (
    <article
      data-testid="masonry-showcase-card"
      data-aspect={item.aspectRatio}
      className="group relative mb-2.5 break-inside-avoid overflow-hidden rounded-xl border border-slate-200/80 bg-card shadow-[0_8px_28px_-18px_rgba(15,23,42,0.22)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_22px_50px_-24px_rgba(15,23,42,0.32)] md:mb-3 md:rounded-2xl lg:mb-3.5"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpen()
          }
        }}
        style={item.transparent ? CHECKERBOARD_STYLE : undefined}
        className="relative block w-full cursor-pointer overflow-hidden bg-muted/30"
      >
        <img
          src={item.imageUrl}
          alt={item.title}
          width={item.width}
          height={item.height}
          loading="lazy"
          className="block h-auto w-full transition-transform duration-500 ease-out group-hover:scale-[1.025]"
        />

        {/* Edge-to-edge unobstructed resting card: ONLY subtle PNG pill on transparent cutouts */}
        {item.transparent && (
          <div className="pointer-events-none absolute top-2 left-2">
            <span className="rounded-full border border-white/30 bg-[#1652f0]/85 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white shadow-xs backdrop-blur-md">
              PNG
            </span>
          </div>
        )}

        <div className="pointer-events-none absolute top-2.5 right-2.5 hidden items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 md:flex">
          <span className="rounded-full bg-slate-950/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
            {item.aspectRatio}
          </span>
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-950/65 text-white backdrop-blur-md">
            <Expand className="h-3 w-3" />
          </span>
        </div>

        {/* Desktop hover scrim with style pill, 2-line prompt & quick actions */}
        <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-slate-950/92 via-slate-950/60 to-transparent p-3 pt-12 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:hidden">
          <div className="mb-1.5 flex items-center gap-1.5">
            <span className="rounded-full border border-white/20 bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
              {item.styleLabel}
            </span>
          </div>
          <p className="mb-2.5 line-clamp-2 text-xs leading-snug text-white/95">{item.prompt}</p>
          <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Button variant="ghost"
              type="button"
              onClick={onUsePrompt}
              className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-900 shadow-xs transition hover:bg-white h-auto"
            >
              <Sparkles className="h-3 w-3 text-[#1652f0]" />
              Use prompt
            </Button>
            <Button variant="ghost"
              type="button"
              onClick={onRemix}
              className="inline-flex items-center gap-1 rounded-full bg-[#1652f0] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#1245cc] h-auto"
            >
              <RefreshCw className="h-3 w-3" />
              Remix
            </Button>
            <Button variant="outline"
              type="button"
              onClick={onEdit}
              title="Edit this image"
              aria-label="Edit this image"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
            >
              <Pencil className="h-3 w-3" />
            </Button>
            <Button variant="outline"
              type="button"
              onClick={() => triggerDownload(item.imageUrl, getImageDownloadFilename(item.id, item.imageUrl))}
              title="Download"
              aria-label="Download"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
            >
              <Download className="h-3 w-3" />
            </Button>
          </div>
        </div>
      </div>
    </article>
  )
}

export function MasonryCreationCard({
  item,
  onOpen,
  onUsePrompt,
  onRemix,
  onEdit,
  onDelete,
}: {
  item: StoredCreation
  onOpen: () => void
  onUsePrompt: () => void
  onRemix: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const style = getStyleById(item.styleId)
  return (
    <article
      data-testid="masonry-creation-card"
      className="group relative mb-2.5 break-inside-avoid overflow-hidden rounded-xl border border-slate-200/80 bg-card shadow-[0_8px_28px_-18px_rgba(15,23,42,0.22)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_22px_50px_-24px_rgba(15,23,42,0.32)] md:mb-3 md:rounded-2xl lg:mb-3.5"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpen()
          }
        }}
        style={item.transparent ? CHECKERBOARD_STYLE : undefined}
        className="relative block w-full cursor-pointer overflow-hidden bg-muted/30"
      >
        <img
          src={item.dataUrl}
          alt={item.prompt}
          width={item.width}
          height={item.height}
          className="block h-auto w-full transition-transform duration-500 ease-out group-hover:scale-[1.025]"
        />

        {item.transparent && (
          <div className="pointer-events-none absolute top-2 left-2">
            <span className="rounded-full border border-white/30 bg-[#1652f0]/85 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white shadow-xs backdrop-blur-md">
              PNG
            </span>
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-slate-950/92 via-slate-950/60 to-transparent p-3 pt-12 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:hidden">
          <div className="mb-1.5 flex items-center gap-1.5">
            <span className="rounded-full border border-white/20 bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
              {creationCardBadgeLabel(item)}
            </span>
          </div>
          <p className="mb-2.5 line-clamp-2 text-xs leading-snug text-white/95">{item.prompt}</p>
          <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Button variant="ghost"
              type="button"
              onClick={onUsePrompt}
              className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-900 shadow-xs transition hover:bg-white h-auto"
            >
              <Sparkles className="h-3 w-3 text-[#1652f0]" />
              Use prompt
            </Button>
            <Button variant="ghost"
              type="button"
              onClick={onRemix}
              className="inline-flex items-center gap-1 rounded-full bg-[#1652f0] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#1245cc] h-auto"
            >
              <RefreshCw className="h-3 w-3" />
              Remix
            </Button>
            <Button variant="outline"
              type="button"
              onClick={onEdit}
              title="Edit this image"
              aria-label="Edit this image"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
            >
              <Pencil className="h-3 w-3" />
            </Button>
            <Button variant="outline"
              type="button"
              onClick={() => triggerDownload(item.dataUrl, getImageDownloadFilename(item.id, item.dataUrl))}
              title="Download"
              aria-label="Download"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
            >
              <Download className="h-3 w-3" />
            </Button>
            <Button variant="outline"
              type="button"
              onClick={onDelete}
              title="Delete creation"
              aria-label="Delete creation"
              className="ml-auto inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-red-500/80"
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
        </div>
      </div>
    </article>
  )
}
