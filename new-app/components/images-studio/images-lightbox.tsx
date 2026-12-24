'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { toast } from 'sonner'
import { getImageDownloadFilename } from '@/lib/image-gallery-db'
import { shrinkDataUrlForShare } from '@/lib/images-share-client'
import { cn } from '@/lib/utils'
import {
  CHECKERBOARD_STYLE,
  copyImageToClipboard,
  triggerDownload,
  type LightboxItem,
} from '@/components/images-studio/images-studio-types'
import { Button } from '@/components/ui/button'

export function ImagesLightbox({
  items,
  index,
  onIndexChange,
  onClose,
  onUsePrompt,
  onRemix,
  onEdit,
  onReuseSeed,
  onDelete,
}: {
  items: LightboxItem[]
  index: number
  onIndexChange: (nextIndex: number) => void
  onClose: () => void
  onUsePrompt: (item: LightboxItem) => void
  onRemix: (item: LightboxItem) => void
  onEdit: (item: LightboxItem) => void
  onReuseSeed: (item: LightboxItem) => void
  onDelete: (id: string) => void
}) {
  const item = items[index]
  const [backdrop, setBackdrop] = useState<'checker' | 'light' | 'dark'>('checker')
  const [zoomed, setZoomed] = useState(false)
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [copiedImage, setCopiedImage] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false)

  const hasMultiple = items.length > 1
  const goPrev = () => onIndexChange((index - 1 + items.length) % items.length)
  const goNext = () => onIndexChange((index + 1) % items.length)

  useEffect(() => {
    setZoomed(false)
    setCopiedPrompt(false)
    setCopiedImage(false)
    setMobileMoreOpen(false)
    setBackdrop(item?.transparent ? 'checker' : 'light')
  }, [item?.id, item?.transparent])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (hasMultiple && e.key === 'ArrowLeft') {
        e.preventDefault()
        onIndexChange((index - 1 + items.length) % items.length)
      } else if (hasMultiple && e.key === 'ArrowRight') {
        e.preventDefault()
        onIndexChange((index + 1) % items.length)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hasMultiple, index, items.length, onClose, onIndexChange])

  if (!item) return null

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(item.prompt)
      setCopiedPrompt(true)
      toast.success('Prompt copied')
      window.setTimeout(() => setCopiedPrompt(false), 1800)
    } catch {
      toast.error('Could not copy prompt')
    }
  }

  const handleCopyImage = async () => {
    const ok = await copyImageToClipboard(item.imageUrl)
    if (ok) {
      setCopiedImage(true)
      toast.success('Image copied to clipboard')
      window.setTimeout(() => setCopiedImage(false), 1800)
    } else {
      toast.error('Your browser blocked image copy — use Download instead.')
    }
  }

  const handleShareLink = async () => {
    if (sharing) return
    setSharing(true)
    try {
      // IMG-UX-011: create a public permalink (POST /api/images/share -> /images/s/<id>) and copy its
      // canonical URL. Only when that request fails or answers non-2xx do we fall back to the remix URL
      // (/images?prompt=&style=&ratio=), which pre-fills the studio composer.
      let shareUrl: string | null = null
      try {
        const imageUrl =
          item.imageUrl.startsWith('data:') ? await shrinkDataUrlForShare(item.imageUrl) : item.imageUrl
        const res = await fetch('/api/images/share', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: item.id,
            imageUrl,
            prompt: item.prompt,
            styleId: item.styleId ?? undefined,
            styleLabel: item.styleLabel,
            width: item.width,
            height: item.height,
            aspectRatio: item.aspectRatio,
            transparent: Boolean(item.transparent),
          }),
        })
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as { url?: string; path?: string; id?: string }
          if (typeof data.url === 'string' && data.url) shareUrl = data.url
          else if (typeof data.path === 'string' && data.path) shareUrl = `${window.location.origin}${data.path}`
          else if (typeof data.id === 'string' && data.id) shareUrl = `${window.location.origin}/images/s/${encodeURIComponent(data.id)}`
        }
      } catch {
        /* Fall back to the remix URL below */
      }

      if (!shareUrl) {
        const params = new URLSearchParams()
        params.set('prompt', item.prompt)
        if (item.styleId) params.set('style', item.styleId)
        params.set('ratio', item.aspectRatio)
        if (item.transparent) params.set('transparent', '1')
        shareUrl = `${window.location.origin}/images?${params.toString()}`
      }

      await navigator.clipboard.writeText(shareUrl)
      toast.success('Share link copied')
    } catch {
      toast.error('Could not copy share link')
    } finally {
      setSharing(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Artwork preview"
      data-testid="images-lightbox"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-2 backdrop-blur-md sm:p-5"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-card shadow-2xl sm:rounded-3xl md:grid md:grid-cols-[minmax(0,1.45fr)_350px]"
        onClick={(e) => e.stopPropagation()}
      >
        <Button variant="outline"
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          data-testid="lightbox-close-btn"
          className="absolute top-2.5 right-2.5 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/80 bg-white/95 text-slate-800 shadow-sm backdrop-blur-md transition hover:bg-white md:h-9 md:w-9"
        >
          <X className="h-4 w-4" />
        </Button>

        {/* Artwork Stage: constrained on mobile so sticky action bar is ALWAYS above the fold */}
        <div
          className={cn(
            'relative flex shrink-0 items-center justify-center overflow-auto p-3 sm:p-5 md:min-h-[440px] md:shrink',
            'max-h-[46dvh] md:max-h-[88dvh]',
            backdrop === 'dark' && 'bg-slate-950',
            backdrop === 'light' && 'bg-slate-50',
          )}
          style={backdrop === 'checker' ? CHECKERBOARD_STYLE : undefined}
        >
          {hasMultiple && (
            <>
              <Button variant="outline"
                type="button"
                onClick={goPrev}
                aria-label="Previous artwork"
                data-testid="lightbox-prev-btn"
                className="absolute top-1/2 left-2.5 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200/80 bg-white/90 text-slate-800 shadow-md backdrop-blur-md transition hover:bg-white md:h-9 md:w-9"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="outline"
                type="button"
                onClick={goNext}
                aria-label="Next artwork"
                data-testid="lightbox-next-btn"
                className="absolute top-1/2 right-2.5 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200/80 bg-white/90 text-slate-800 shadow-md backdrop-blur-md transition hover:bg-white md:h-9 md:w-9"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </>
          )}

          <img
            src={item.imageUrl}
            alt={item.prompt}
            onClick={() => setZoomed((z) => !z)}
            data-testid="lightbox-image"
            data-zoomed={zoomed ? 'true' : 'false'}
            className={cn(
              'rounded-xl object-contain shadow-lg transition-transform duration-200',
              zoomed
                ? 'max-h-none max-w-none cursor-zoom-out scale-100'
                : 'max-h-[40dvh] w-auto max-w-full cursor-zoom-in md:max-h-[76dvh]',
            )}
          />

          {/* Desktop zoom toggle pill */}
          <Button variant="outline"
            type="button"
            onClick={() => setZoomed((z) => !z)}
            aria-label={zoomed ? 'Fit to frame' : 'Zoom 100%'}
            className="absolute top-3 left-3 z-20 hidden items-center gap-1 rounded-full border border-slate-200/80 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-xs backdrop-blur-md transition hover:bg-white md:inline-flex h-auto"
          >
            {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
            <span>{zoomed ? 'Fit' : '100%'}</span>
          </Button>

          {/* 3-way alpha background switcher for transparent PNGs */}
          {item.transparent && (
            <div
              data-testid="lightbox-alpha-switcher"
              className="absolute bottom-2.5 left-2.5 z-20 inline-flex items-center gap-0.5 rounded-full border border-slate-200/80 bg-white/95 p-0.5 text-[11px] font-medium shadow-sm backdrop-blur-md"
            >
              {(
                [
                  { id: 'checker', label: 'Checkerboard' },
                  { id: 'light', label: 'Light' },
                  { id: 'dark', label: 'Dark' },
                ] as const
              ).map((bg) => (
                <Button variant="ghost"
                  key={bg.id}
                  type="button"
                  onClick={() => setBackdrop(bg.id)}
                  aria-pressed={backdrop === bg.id}
                  className={cn(
                    'h-auto rounded-full px-2.5 py-1 text-[11px] font-medium transition max-md:min-h-11 max-md:min-w-11',
                    backdrop === bg.id
                      ? 'bg-slate-900 text-white hover:bg-slate-900 hover:text-white'
                      : 'bg-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-950',
                  )}
                >
                  {bg.label}
                </Button>
              ))}
            </div>
          )}

          {hasMultiple && (
            <div className="pointer-events-none absolute right-2.5 bottom-2.5 z-10 rounded-full bg-slate-950/65 px-2 py-0.5 text-[10px] font-medium tabular-nums text-white backdrop-blur-md">
              {index + 1} / {items.length}
            </div>
          )}
        </div>

        {/* Right / Middle Metadata & Desktop Actions */}
        <div className="flex min-h-0 flex-1 flex-col justify-between gap-4 overflow-y-auto border-t border-slate-200/80 p-4 sm:p-5 md:border-t-0 md:border-l">
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center gap-1.5 pr-8 md:pr-8">
              <span className="rounded-full bg-[#1652f0]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#1652f0]">
                {item.styleLabel}
              </span>
              {item.lora && (
                <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  Signature
                </span>
              )}
              {item.transparent && (
                <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  Cutout PNG
                </span>
              )}
              {item.isEdit && (
                <span className="rounded-full border border-[#1652f0]/25 bg-[#1652f0]/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#1652f0]">
                  Edited
                </span>
              )}
            </div>

            {item.title && (
              <h4 className="text-base font-semibold tracking-[-0.02em] text-foreground">
                {item.title}
              </h4>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                  Prompt
                </span>
                <Button variant="outline"
                  type="button"
                  onClick={() => void handleCopyPrompt()}
                  data-testid="lightbox-copy-prompt-btn"
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:border-[#1652f0]/40 hover:text-[#1652f0] max-md:min-h-11 max-md:px-3"
                >
                  {copiedPrompt ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      <span>Copied ✓</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-foreground sm:text-sm">{item.prompt}</p>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-xs">
              <div>
                <div className="text-[10px] text-muted-foreground">Aspect Ratio</div>
                <div className="font-semibold text-foreground">{item.aspectRatio}</div>
              </div>
              <div>
                <div className="text-[10px] text-muted-foreground">Resolution</div>
                <div className="font-semibold text-foreground">
                  {item.width} × {item.height}
                </div>
              </div>
              {typeof item.seed === 'number' && (
                <div>
                  <div className="text-[10px] text-muted-foreground">Seed</div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] text-foreground">{item.seed}</span>
                    <Button variant="outline"
                      type="button"
                      onClick={() => onReuseSeed(item)}
                      className="rounded-full border border-slate-200 bg-white px-1.5 py-0.2 text-[10px] font-medium text-[#1652f0] transition hover:border-[#1652f0]/40 h-auto"
                    >
                      Reuse
                    </Button>
                  </div>
                </div>
              )}
              {typeof item.elapsedMs === 'number' && item.elapsedMs > 0 && (
                <div>
                  <div className="text-[10px] text-muted-foreground">Render Time</div>
                  <div className="font-semibold tabular-nums text-foreground">
                    {(item.elapsedMs / 1000).toFixed(1)}s
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Desktop Action Grid */}
          <div className="hidden space-y-2.5 md:block">
            <div className="grid grid-cols-2 gap-2">
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => onRemix(item)}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#1652f0] px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1245cc]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Remix
              </Button>
              <Button variant="outline" size="sm"
                type="button"
                onClick={() => onUsePrompt(item)}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 transition hover:bg-slate-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#1652f0]" />
                Use prompt
              </Button>
              <Button variant="outline" size="sm"
                type="button"
                onClick={() => onEdit(item)}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 transition hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button variant="outline" size="sm"
                type="button"
                onClick={() =>
                  triggerDownload(item.imageUrl, getImageDownloadFilename(item.id, item.imageUrl))
                }
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 transition hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
              <Button variant="outline" size="sm"
                type="button"
                onClick={() => void handleCopyImage()}
                data-testid="lightbox-copy-image-btn"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                {copiedImage ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedImage ? 'Copied ✓' : 'Copy image'}</span>
              </Button>
              <Button variant="outline" size="sm"
                type="button"
                onClick={() => void handleShareLink()}
                disabled={sharing}
                data-testid="lightbox-share-link-btn"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>{sharing ? 'Sharing…' : 'Share link'}</span>
              </Button>
              {item.isCreation && (
                <Button variant="destructive" size="sm"
                  type="button"
                  onClick={() => onDelete(item.id)}
                  className="col-span-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50/70 px-3 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete creation
                </Button>
              )}
            </div>

            <Link
              href="/app/agent-lab/builder"
              prefetch={false}
              data-testid="lightbox-builder-bridge"
              className="flex items-center justify-between gap-2 rounded-xl border border-[#1652f0]/15 bg-[#f4f8ff] px-3 py-2 text-[11px] font-medium text-[#0f3fc4] transition hover:border-[#1652f0]/35 hover:bg-[#eaf1ff]"
            >
              <span>Turn this visual into a landing page or campaign in Builder</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
            </Link>
          </div>
        </div>

        {/* Mobile Sticky Bottom Action Bar (100% visible above fold with >=44px touch targets) */}
        <div
          data-testid="lightbox-mobile-sticky-bar"
          className="relative shrink-0 border-t border-slate-200/80 bg-white/95 p-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
        >
          {mobileMoreOpen && (
            <div className="absolute right-2.5 bottom-full mb-2 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false)
                  onUsePrompt(item)
                }}
                className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-normal"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#1652f0]" />
                Use prompt
              </Button>
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false)
                  void handleCopyImage()
                }}
                className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-normal"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy image
              </Button>
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false)
                  void handleShareLink()
                }}
                className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-normal"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share link
              </Button>
              <Link
                href="/app/agent-lab/builder"
                prefetch={false}
                className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-medium text-[#1652f0] hover:bg-[#f4f8ff]"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Open in Builder
              </Link>
              {item.isCreation && (
                <Button variant="destructive" size="sm"
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false)
                    onDelete(item.id)
                  }}
                  className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-semibold text-red-600 hover:bg-red-50 whitespace-normal"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete creation
                </Button>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => onRemix(item)}
              className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1652f0] px-3 text-xs font-semibold text-white shadow-xs transition active:scale-[0.98]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Remix
            </Button>
            <Button variant="outline" size="sm"
              type="button"
              onClick={() => onEdit(item)}
              className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button variant="outline" size="sm"
              type="button"
              onClick={() =>
                triggerDownload(item.imageUrl, getImageDownloadFilename(item.id, item.imageUrl))
              }
              aria-label="Download"
              className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden min-[380px]:inline">Download</span>
            </Button>
            <Button variant="outline"
              type="button"
              onClick={() => setMobileMoreOpen((v) => !v)}
              aria-label="More actions"
              aria-expanded={mobileMoreOpen}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
