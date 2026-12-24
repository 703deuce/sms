'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Quote,
  Sparkles,
  Video,
  X,
} from 'lucide-react'
import type { FreeChatVideo } from '@/lib/free-chat-types'
import { cn } from '@/lib/utils'
import { domainOfUrl, type SourceEvidenceItem } from '@/lib/source-evidence'
import { formatYoutubeTimestamp } from '@/lib/citation-binding'
import { Button } from '@/components/ui/button'

export type ResearchImageItem = {
  url: string
  thumbnailUrl: string
  title: string
  sourceUrl: string
  domain: string
}

function HighlightedQuote({ excerpt, highlight }: { excerpt: string; highlight?: string }) {
  if (!highlight) {
    return <p className="text-[12.5px] leading-[1.58] text-[#334155]">{excerpt}</p>
  }
  const idx = excerpt.toLowerCase().indexOf(highlight.toLowerCase())
  if (idx === -1) {
    return <p className="text-[12.5px] leading-[1.58] text-[#334155]">{excerpt}</p>
  }
  const before = excerpt.slice(0, idx)
  const match = excerpt.slice(idx, idx + highlight.length)
  const after = excerpt.slice(idx + highlight.length)
  return (
    <p className="text-[12.5px] leading-[1.58] text-[#334155]">
      {before}
      <mark className="rounded-[3px] bg-[#fef08a] px-0.5 py-[0.5px] font-medium text-[#0b1f33]">{match}</mark>
      {after}
    </p>
  )
}

function SourceFavicon({ domain }: { domain: string }) {
  const clean = (domain || '').replace(/^www\./i, '').trim()
  if (!clean) {
    return <Globe className="size-3.5 shrink-0 text-[#64748b]" aria-hidden />
  }
  const initial = clean[0]?.toUpperCase() || 'W'
  return (
    <span
      aria-hidden
      className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-[3px] bg-[#eaf1ff] text-[9px] font-bold leading-none text-[#0f3fc4]"
    >
      {initial}
    </span>
  )
}

/** UX-007: pick first source with a verified highlight+excerpt, else first with excerpt, else none (never auto-expand empty boilerplate). */
export function pickDefaultExpandedSource(sources: SourceEvidenceItem[]): Set<number> {
  const verifiedIdx = sources.findIndex((s) => Boolean(s.verified && s.highlight && s.excerpt))
  if (verifiedIdx >= 0) return new Set([verifiedIdx + 1])
  const excerptIdx = sources.findIndex((s) => Boolean(s.excerpt && s.excerpt.trim().length > 0))
  if (excerptIdx >= 0) return new Set([excerptIdx + 1])
  return new Set()
}


/** Mobile Sources card copy + preview quote (Deuce mobile Sources polish). */
export function mobileSourcesCardSummary(sources: SourceEvidenceItem[]): {
  verifiedCount: number
  label: string
  preview: string
} {
  const verifiedCount = sources.filter((s) => Boolean(s.verified && s.highlight)).length
  const plural = (n: number) => (n === 1 ? 'source' : 'sources')
  const label =
    verifiedCount > 0
      ? `${verifiedCount} verified ${plural(verifiedCount)} · Tap to inspect exact quotes`
      : `${sources.length} ${plural(sources.length)} · Tap to inspect quotes`
  const defaults = pickDefaultExpandedSource(sources)
  const idx = defaults.size > 0 ? [...defaults][0] - 1 : -1
  const top = idx >= 0 ? sources[idx] : undefined
  const preview = (top?.highlight || top?.excerpt || '').trim()
  return { verifiedCount, label, preview }
}

/** Event name used by inline [n] citations (mobile) to open this message's Sources sheet. */
export const MOBILE_SOURCES_OPEN_EVENT = 'transovo:mobile-sources-open'
export type MobileSourcesOpenDetail = {
  messageId: string
  sourceNumber: number | null
  override?: SourceEvidenceItem | null
}

/** UX-004: compact stacked favicon badge beside the research pill on desktop when Research rail is open. */
export function StackedSourceBadge({
  sources,
  onClick,
}: {
  sources: SourceEvidenceItem[]
  onClick: () => void
}) {
  if (sources.length === 0) return null
  const verifiedCount = sources.filter((s) => Boolean(s.verified && s.highlight)).length
  const shown = sources.slice(0, 3)
  return (
    <Button variant="outline" size="sm"
      type="button"
      onClick={onClick}
      data-testid="desktop-sources-focus-badge"
      className="hidden lg:inline-flex items-center gap-2 rounded-full border border-[#dce5f0] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] shadow-2xs transition-all hover:border-[#1652f0]/35 hover:bg-[#f4f8ff] hover:text-[#0f3fc4] h-auto"
    >
      <span className="flex items-center -space-x-1">
        {shown.map((s, i) => (
          <span
            key={s.url + i}
            className="inline-flex size-4 items-center justify-center rounded-full border border-white bg-[#eaf1ff] ring-1 ring-[#dce5f0]"
          >
            <SourceFavicon domain={s.domain || domainOfUrl(s.url)} />
          </span>
        ))}
      </span>
      <span className="tabular-nums">
        {verifiedCount > 0 ? `${verifiedCount} verified` : `${sources.length}`} {sources.length === 1 ? 'source' : 'sources'}
      </span>
      <ChevronRight className="size-3 text-[#64748b]" aria-hidden />
    </Button>
  )
}

type BrokenUrlStore = {
  brokenUrls: Set<string>
  markBroken: (url: string) => void
}

/** One broken-URL store per surface, shared with the lightbox it opens. */
function useBrokenUrls(): BrokenUrlStore {
  const [brokenUrls, setBrokenUrls] = useState<Set<string>>(() => new Set())
  const markBroken = useCallback((url: string) => {
    if (!url) return
    setBrokenUrls((prev) => {
      if (prev.has(url)) return prev
      const next = new Set(prev)
      next.add(url)
      return next
    })
  }, [])
  return useMemo(() => ({ brokenUrls, markBroken }), [brokenUrls, markBroken])
}

function isImageBroken(img: ResearchImageItem, brokenUrls: Set<string>): boolean {
  return brokenUrls.has(img.thumbnailUrl) || brokenUrls.has(img.url)
}

type ThumbStatus = 'loading' | 'loaded' | 'failed'

/**
 * Shared research thumbnail/image for the desktop rail, mobile bar, and lightbox.
 * - Probes the URL off-DOM with referrerPolicy="no-referrer" (hotlink-protected CDNs reject
 *   requests that carry our referrer) and only mounts the visible <img> once the probe decoded
 *   with naturalWidth > 0. A loading or broken image is therefore never in the DOM.
 * - Failures are detected via the probe's error event, a load with naturalWidth === 0, and the
 *   probe already being complete (cached failures) — mirrored on the visible <img> via onError,
 *   onLoad (naturalWidth === 0) and a mount ref check.
 * - On failure the <img> unmounts immediately and the URL is reported so the owning tile/section
 *   is removed too.
 */
function ResearchThumb({
  src,
  alt,
  className,
  loading,
  onBroken,
}: {
  src: string
  alt: string
  className?: string
  loading?: 'lazy' | 'eager'
  onBroken: (url: string) => void
}) {
  const ref = useRef<HTMLImageElement | null>(null)
  const [status, setStatus] = useState<ThumbStatus>('loading')
  const onBrokenRef = useRef(onBroken)
  onBrokenRef.current = onBroken

  useEffect(() => {
    if (!src) {
      setStatus('failed')
      onBrokenRef.current(src)
      return
    }
    let cancelled = false
    setStatus('loading')
    const probe = new window.Image()
    probe.referrerPolicy = 'no-referrer'
    const settle = (ok: boolean) => {
      if (cancelled) return
      cancelled = true
      if (ok) {
        setStatus('loaded')
      } else {
        setStatus('failed')
        onBrokenRef.current(src)
      }
    }
    probe.onload = () => settle(probe.naturalWidth > 0)
    probe.onerror = () => settle(false)
    probe.src = src
    if (probe.complete) settle(probe.naturalWidth > 0)
    return () => {
      cancelled = true
      probe.onload = null
      probe.onerror = null
    }
  }, [src])

  const failVisible = useCallback(() => {
    setStatus('failed')
    onBrokenRef.current(src)
  }, [src])

  // Belt and braces for the visible element (e.g. evicted from cache and re-fetched).
  useEffect(() => {
    const el = ref.current
    if (status !== 'loaded' || !el || !el.complete) return
    if (el.naturalWidth === 0) failVisible()
  }, [status, src, failVisible])

  if (status !== 'loaded') return null

  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth === 0) failVisible()
      }}
      onError={failVisible}
      className={className}
    />
  )
}

/** Sleek Harbor Lightbox modal for Related Images */
export function ResearchImageLightbox({
  images,
  index,
  onIndexChange,
  onClose,
  brokenUrls,
  onBroken,
}: {
  images: ResearchImageItem[]
  index: number
  onIndexChange: (next: number) => void
  onClose: () => void
  brokenUrls: Set<string>
  onBroken: (url: string) => void
}) {
  const current = images[index] ?? images[0]
  const [useFallback, setUseFallback] = useState(false)
  const currentKey = current ? `${current.url}|${current.thumbnailUrl}` : ''

  useEffect(() => {
    setUseFallback(false)
  }, [currentKey])

  // If the image being viewed drops out of the list (marked broken), keep the index in range
  // or close cleanly when nothing viewable remains.
  useEffect(() => {
    if (images.length === 0) onClose()
    else if (index >= images.length) onIndexChange(images.length - 1)
  }, [images.length, index, onClose, onIndexChange])

  const mainSrc = current ? (useFallback ? current.thumbnailUrl : current.url) : ''
  const handleMainBroken = useCallback(
    (url: string) => {
      if (!current) return
      const canFallback =
        !useFallback &&
        Boolean(current.thumbnailUrl) &&
        current.thumbnailUrl !== current.url &&
        !brokenUrls.has(current.thumbnailUrl)
      if (canFallback) {
        setUseFallback(true)
        return
      }
      // Primary and fallback both failed: drop this image from every surface.
      onBroken(url)
      onBroken(current.thumbnailUrl)
      onBroken(current.url)
      if (images.length <= 1) onClose()
    },
    [brokenUrls, current, images.length, onBroken, onClose, useFallback],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight' && images.length > 1) onIndexChange((index + 1) % images.length)
      else if (e.key === 'ArrowLeft' && images.length > 1) onIndexChange((index - 1 + images.length) % images.length)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [images.length, index, onClose, onIndexChange])

  if (!current || typeof document === 'undefined') return null

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Related image viewer"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0b1f33]/70 p-4 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#dce6f2] bg-white shadow-[0_24px_64px_-16px_rgba(11,31,51,0.45)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#edf2f7] bg-[#f8fafd] px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#1652f0]">
              <SourceFavicon domain={current.domain} />
              <span className="truncate">{current.domain}</span>
              <span className="text-[#94a3b8]">•</span>
              <span className="text-[#64748b]">
                {index + 1} / {images.length}
              </span>
            </div>
            <p className="mt-0.5 truncate text-sm font-semibold text-[#0b1f33]">{current.title}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={current.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#eaf1ff] px-3 text-xs font-semibold text-[#0f3fc4] transition-colors hover:bg-[#1652f0] hover:text-white"
            >
              <span>Open source</span>
              <ExternalLink className="size-3" aria-hidden />
            </a>
            <Button variant="ghost" size="icon-sm"
              type="button"
              onClick={onClose}
              aria-label="Close image viewer"
              className="flex size-8 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-[#e9eef6] hover:text-[#0b1f33]"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        </div>

        {/* Main Image */}
        <div className="relative flex min-h-[260px] flex-1 items-center justify-center bg-[#f1f5f9] p-4">
          <ResearchThumb
            key={mainSrc}
            src={mainSrc}
            alt={current.title}
            onBroken={handleMainBroken}
            className="max-h-[60vh] max-w-full rounded-xl object-contain shadow-sm"
          />
          {images.length > 1 && (
            <>
              <Button variant="outline" size="icon"
                type="button"
                onClick={() => onIndexChange((index - 1 + images.length) % images.length)}
                aria-label="Previous image"
                className="absolute left-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#dce6f2] bg-white/95 text-[#0b1f33] shadow-sm transition-colors hover:bg-[#eaf1ff] hover:text-[#0f3fc4]"
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
              <Button variant="outline" size="icon"
                type="button"
                onClick={() => onIndexChange((index + 1) % images.length)}
                aria-label="Next image"
                className="absolute right-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#dce6f2] bg-white/95 text-[#0b1f33] shadow-sm transition-colors hover:bg-[#eaf1ff] hover:text-[#0f3fc4]"
              >
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </>
          )}
        </div>

        {/* Thumbnail strip */}
        {images.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto border-t border-[#edf2f7] bg-white px-4 py-2.5">
            {images.map((img, i) =>
              brokenUrls.has(img.thumbnailUrl) ? null : (
              <Button variant="ghost"
                key={img.url + i}
                type="button"
                onClick={() => onIndexChange(i)}
                className={cn(
                  'relative h-12 w-16 shrink-0 overflow-hidden rounded-lg border transition-all',
                  i === index
                    ? 'border-[#1652f0] ring-2 ring-[#1652f0]/25'
                    : 'border-[#e2e8f0] opacity-70 hover:opacity-100',
                )}
              >
                <ResearchThumb
                  src={img.thumbnailUrl}
                  alt={img.title}
                  onBroken={onBroken}
                  className="size-full object-cover"
                />
              </Button>
              ),
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

function CollapsibleSourceCard({
  source,
  index,
  expanded,
  highlighted,
  overrideEvidence,
  onToggle,
  cardRef,
}: {
  source: SourceEvidenceItem
  index: number
  expanded: boolean
  highlighted: boolean
  overrideEvidence?: SourceEvidenceItem | null
  onToggle: () => void
  cardRef?: (el: HTMLDivElement | null) => void
}) {
  const [thumbBroken, setThumbBroken] = useState(false)
  const num = index + 1
  const shown = overrideEvidence ?? source
  const domain = shown.domain || domainOfUrl(shown.url)
  const claimQuotes = source.claims
    ? Object.values(source.claims).filter((c) => c.verified && c.excerpt && c.highlight)
    : []
  const verified = Boolean(
    (shown.verified && shown.highlight) || (overrideEvidence?.verified && overrideEvidence.highlight),
  )
  const isYoutube = shown.sourceType === 'youtube_transcript'
  const tsLabel = isYoutube ? formatYoutubeTimestamp(shown.timestampSec, shown.timestampLabel) : null
  const openUrl = verified && shown.fragmentUrl ? shown.fragmentUrl : shown.url.split('#')[0]

  return (
    <div
      ref={cardRef}
      data-rail-source={num}
      data-rail-expanded={expanded ? 'true' : 'false'}
      data-source-type={isYoutube ? 'youtube_transcript' : 'web'}
      className={cn(
        'overflow-hidden rounded-xl border transition-all duration-200',
        highlighted
          ? 'border-[#1652f0] bg-[#f0f6ff] ring-2 ring-[#1652f0]/30 shadow-[0_6px_18px_-8px_rgba(22,82,240,0.35)]'
          : expanded
            ? 'border-[#cfdcf0] bg-white shadow-[0_4px_14px_-10px_rgba(11,31,51,0.16)]'
            : 'border-[#e6ecf5] bg-[#fafcff] hover:border-[#cfdcf0] hover:bg-white',
      )}
    >
      <Button variant="ghost"
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-start gap-2.5 px-2.5 py-2.5 text-left h-auto whitespace-normal"
      >
        <span
          className={cn(
            'mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-[6px] text-[11px] font-semibold tabular-nums transition-colors',
            expanded || highlighted
              ? 'bg-[#1652f0] text-white'
              : 'bg-[#e6eeff] text-[#0f3fc4] ring-1 ring-inset ring-[#1652f0]/15',
          )}
        >
          {num}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#52657a]">
            {isYoutube ? (
              <Play className="size-3 shrink-0 fill-[#1652f0] text-[#1652f0]" aria-hidden />
            ) : (
              <SourceFavicon domain={domain} />
            )}
            <span className="truncate">{isYoutube && shown.channel ? shown.channel : domain}</span>
            {tsLabel && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-[#eaf1ff] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#0f3fc4]">
                ▶ {tsLabel}
              </span>
            )}
          </div>
          <div className="mt-0.5 line-clamp-2 text-[12.5px] font-semibold leading-snug text-[#0b1f33]">
            {shown.title}
          </div>
        </div>
        <ChevronDown
          className={cn(
            'mt-1 size-3.5 shrink-0 text-[#64748b] transition-transform duration-200',
            expanded && 'rotate-180 text-[#1652f0]',
          )}
          aria-hidden
        />
      </Button>

      {expanded && (
        <div className="border-t border-[#edf2f7] bg-[#f8fafd]/75 px-3 py-2.5">
          {isYoutube && shown.thumbnailUrl && !thumbBroken && (
            <a
              href={openUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group/yt mb-2.5 flex items-center gap-2.5 rounded-lg border border-[#dce6f2] bg-white p-1.5 transition-colors hover:border-[#1652f0]/35"
            >
              <div className="relative h-11 w-16 shrink-0 overflow-hidden rounded-md bg-[#0b1f33]/10">
                <img
                  src={shown.thumbnailUrl}
                  alt={shown.title}
                  onError={() => setThumbBroken(true)}
                  className="size-full object-cover"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-[#0b1f33]/25">
                  <Play className="size-3.5 fill-white text-white" aria-hidden />
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-semibold text-[#0b1f33] group-hover/yt:text-[#0f3fc4]">
                  {shown.channel || domain}
                </div>
                {tsLabel && (
                  <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-[#1652f0] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                    ▶ {tsLabel}
                  </span>
                )}
              </div>
            </a>
          )}
          {overrideEvidence && verified && overrideEvidence.excerpt ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748b]">
                <Quote className="size-2.5 text-[#1652f0]" aria-hidden />
                <span>{isYoutube ? 'Transcript passage' : 'Source passage'}</span>
              </div>
              <HighlightedQuote excerpt={overrideEvidence.excerpt} highlight={overrideEvidence.highlight} />
            </div>
          ) : claimQuotes.length > 0 ? (
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748b]">
                <Quote className="size-2.5 text-[#1652f0]" aria-hidden />
                <span>
                  {claimQuotes.length === 1
                    ? isYoutube
                      ? 'Transcript passage'
                      : 'Source passage'
                    : `${claimQuotes.length} verified passages`}
                </span>
              </div>
              {claimQuotes.map((cq, qi) => (
                <HighlightedQuote key={qi} excerpt={cq.excerpt!} highlight={cq.highlight} />
              ))}
            </div>
          ) : verified && shown.excerpt ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748b]">
                <Quote className="size-2.5 text-[#1652f0]" aria-hidden />
                <span>{isYoutube ? 'Transcript passage' : 'Source passage'}</span>
              </div>
              <HighlightedQuote excerpt={shown.excerpt} highlight={shown.highlight} />
            </div>
          ) : shown.excerpt ? (
            <p className="line-clamp-3 text-[12px] leading-relaxed text-[#475569]">{shown.excerpt}</p>
          ) : (
            <div className="flex items-center gap-1.5 text-[11.5px] text-[#52657a]">
              <SourceFavicon domain={domain} />
              <span className="truncate font-medium text-[#0b1f33]">{domain}</span>
            </div>
          )}
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#edf2f7] pt-2">
            <a
              href={openUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#1652f0] transition-colors hover:text-[#0f3fc4] hover:underline max-lg:min-h-11 max-lg:min-w-11"
            >
              <span>{isYoutube && tsLabel ? `Watch at ${tsLabel}` : 'Open source'}</span>
              <ExternalLink className="size-3" aria-hidden />
            </a>
            {verified && (
              <span className="rounded-full bg-[#fef9c3] px-2 py-0.5 text-[10px] font-semibold text-[#854d0e]">
                Verified quote
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Desktop sticky right-hand Research Rail (Perplexity/Vane-inspired, Harbor light theme).
 * Shows Related Images 2x2 grid at top + Collapsible Numbered Sources right underneath
 * with Source #1 expanded by default and interlinked with inline [N] pills.
 */
export function DesktopResearchRail({
  messageId,
  sources,
  images,
  videos = [],
  collapsed,
  onCollapsedChange,
  focusedSourceNumber,
  focusedOverride,
  focusTick,
}: {
  messageId: string
  sources: SourceEvidenceItem[]
  images: ResearchImageItem[]
  videos?: FreeChatVideo[]
  collapsed: boolean
  onCollapsedChange: (next: boolean) => void
  focusedSourceNumber: number | null
  focusedOverride?: SourceEvidenceItem | null
  focusTick: number
}) {
  const { brokenUrls, markBroken } = useBrokenUrls()
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [expandedSet, setExpandedSet] = useState<Set<number>>(() => pickDefaultExpandedSource(sources))
  const userToggledRef = useRef(false)
  const [showAllSources, setShowAllSources] = useState(false)
  const [flashNum, setFlashNum] = useState<number | null>(null)
  const [overridesByNum, setOverridesByNum] = useState<Record<number, SourceEvidenceItem>>({})
  const cardRefs = useRef<Map<number, HTMLDivElement>>(new Map())

  const validImages = useMemo(
    () => images.filter((img) => !isImageBroken(img, brokenUrls)),
    [images, brokenUrls],
  )
  const validVideos = useMemo(
    () => videos.filter((v) => !brokenUrls.has(v.thumbnailUrl)),
    [videos, brokenUrls],
  )

  // Reset smart default open whenever the active researched message changes
  useEffect(() => {
    userToggledRef.current = false
    setExpandedSet(pickDefaultExpandedSource(sources))
    setShowAllSources(false)
    setOverridesByNum({})
    setFlashNum(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messageId])

  // Re-evaluate smart default while sources stream in (unless user has manually toggled)
  useEffect(() => {
    if (userToggledRef.current) return
    setExpandedSet(pickDefaultExpandedSource(sources))
  }, [sources])

  // Interlink with inline [N] citation click: expand card #N, reveal all if N > 5, scroll & flash!
  useEffect(() => {
    if (!focusedSourceNumber || focusTick === 0) return
    if (focusedSourceNumber > 5) setShowAllSources(true)
    setExpandedSet((prev) => {
      const next = new Set(prev)
      next.add(focusedSourceNumber)
      return next
    })
    if (focusedOverride) {
      setOverridesByNum((prev) => ({ ...prev, [focusedSourceNumber]: focusedOverride }))
    }
    setFlashNum(focusedSourceNumber)
    const scrollTimer = setTimeout(() => {
      const el = cardRefs.current.get(focusedSourceNumber)
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 60)
    const flashTimer = setTimeout(() => {
      setFlashNum((cur) => (cur === focusedSourceNumber ? null : cur))
    }, 1800)
    return () => {
      clearTimeout(scrollTimer)
      clearTimeout(flashTimer)
    }
  }, [focusedSourceNumber, focusedOverride, focusTick])

  const toggleSource = useCallback((num: number) => {
    userToggledRef.current = true
    setExpandedSet((prev) => {
      const next = new Set(prev)
      if (next.has(num)) next.delete(num)
      else next.add(num)
      return next
    })
  }, [])

  if (sources.length === 0 && validImages.length === 0 && validVideos.length === 0) return null

  // Collapsed floating toggle pill on desktop
  if (collapsed) {
    return (
      <div className="hidden lg:block lg:self-stretch">
        <div className="sticky top-[76px]">
          <Button variant="outline" size="sm"
            type="button"
            onClick={() => onCollapsedChange(false)}
            data-rail-toggle="expand"
            aria-label="Open Sources & Images rail"
            className="inline-flex items-center gap-2 rounded-full border border-[#d6e0ee] bg-white px-3.5 py-2 text-xs font-semibold text-[#0b1f33] shadow-[0_8px_24px_-12px_rgba(11,31,51,0.2)] transition-all hover:border-[#1652f0]/40 hover:bg-[#f4f8ff] hover:text-[#0f3fc4] h-auto whitespace-normal"
          >
            <PanelRightOpen className="size-3.5 text-[#1652f0]" aria-hidden />
            <span>Sources</span>
            {sources.length > 0 && (
              <span className="rounded-full bg-[#eaf1ff] px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[#0f3fc4]">
                {sources.length}
              </span>
            )}
          </Button>
        </div>
      </div>
    )
  }

  const visibleImages = validImages.slice(0, 4)
  const extraImagesCount = Math.max(0, validImages.length - 4)
  const visibleSources = showAllSources ? sources : sources.slice(0, 5)
  const hiddenSourcesCount = Math.max(0, sources.length - visibleSources.length)

  return (
    <>
      <aside
        aria-label="Research sources and related images"
        data-research-rail="desktop"
        className="relative z-20 hidden w-[280px] shrink-0 lg:block lg:self-stretch"
      >
        <div className="sticky top-[74px] flex max-h-[calc(100vh-92px)] flex-col overflow-hidden rounded-2xl border border-[#dce5f0] bg-white/95 shadow-[0_12px_36px_-20px_rgba(11,31,51,0.16)] backdrop-blur-sm">
          {/* Rail Top Bar */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#edf2f7] bg-[#f8fafd] px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <BookOpen className="size-3.5 text-[#1652f0]" aria-hidden />
              <span className="text-xs font-semibold tracking-[-0.01em] text-[#0b1f33]">Research</span>
              {sources.length > 0 && (
                <span className="rounded-full bg-[#eaf1ff] px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-[#0f3fc4]">
                  {sources.length}
                </span>
              )}
            </div>
            <Button variant="ghost" size="icon-xs"
              type="button"
              onClick={() => onCollapsedChange(true)}
              data-rail-toggle="collapse"
              aria-label="Collapse research rail"
              title="Hide rail"
              className="flex size-7 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-[#e9eef6] hover:text-[#0b1f33]"
            >
              <PanelRightClose className="size-3.5" aria-hidden />
            </Button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 space-y-4 overflow-y-auto px-3 py-3">
            {/* Related Images 2x2 Grid */}
            {visibleImages.length > 0 && (
              <section aria-label="Related images" data-rail-images="true">
                <div className="mb-2 flex items-center justify-between px-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52657a]">
                    <ImageIcon className="size-3 text-[#1652f0]" aria-hidden />
                    <span>Images</span>
                  </div>
                  {validImages.length > 4 && (
                    <Button variant="ghost"
                      type="button"
                      onClick={() => setLightboxIdx(0)}
                      className="text-[11px] font-medium text-[#1652f0] hover:underline h-auto"
                    >
                      View all ({validImages.length})
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {visibleImages.map((img, i) => {
                    const isOverlayTile = i === 3 && extraImagesCount > 0
                    return (
                      <Button variant="ghost"
                        key={img.thumbnailUrl + i}
                        type="button"
                        onClick={() => setLightboxIdx(i)}
                        className="group relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#e3ebf4] bg-[#f1f5f9] text-left focus:outline-none focus:ring-2 focus:ring-[#1652f0]/40 h-auto whitespace-normal"
                      >
                        <ResearchThumb
                          src={img.thumbnailUrl}
                          alt={img.title}
                          loading="lazy"
                          onBroken={markBroken}
                          className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.05]"
                        />
                        {isOverlayTile ? (
                          <span className="absolute inset-0 flex items-center justify-center bg-[#0b1f33]/55 text-[11.5px] font-semibold text-white backdrop-blur-[1px] transition-colors group-hover:bg-[#0b1f33]/65">
                            +{extraImagesCount} more
                          </span>
                        ) : (
                          <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0b1f33]/65 via-[#0b1f33]/20 to-transparent px-1.5 py-1 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                            <span className="block truncate">{img.domain}</span>
                          </span>
                        )}
                      </Button>
                    )
                  })}
                </div>
              </section>
            )}

            {/* Related Videos Strip */}
            {validVideos.length > 0 && (
              <section aria-label="Related videos" data-rail-videos="true">
                <div className="mb-2 flex items-center justify-between px-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52657a]">
                    <Video className="size-3 text-[#1652f0]" aria-hidden />
                    <span>Related videos</span>
                  </div>
                </div>
                <div className="space-y-2">
                  {validVideos.slice(0, 3).map((vid, idx) => (
                    <a
                      key={vid.url + idx}
                      href={vid.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-start gap-2.5 rounded-xl border border-[#e3ebf4] bg-[#f8fafd] p-1.5 transition-all hover:border-[#1652f0]/35 hover:bg-white"
                    >
                      <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-[#0b1f33]/10">
                        <ResearchThumb
                          src={vid.thumbnailUrl}
                          alt={vid.title}
                          loading="lazy"
                          onBroken={markBroken}
                          className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-[#0b1f33]/25">
                          <span className="flex size-6 items-center justify-center rounded-full bg-white/95 text-[#0b1f33] shadow-xs">
                            <Play className="ml-0.5 size-3 fill-current" aria-hidden />
                          </span>
                        </span>
                        {vid.duration && (
                          <span className="absolute right-1 bottom-1 rounded bg-[#0b1f33]/80 px-1 py-0.5 text-[9.5px] font-semibold tabular-nums text-white">
                            {vid.duration}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 py-0.5">
                        <div className="line-clamp-2 text-[11.5px] font-medium leading-snug text-[#0b1f33] group-hover:text-[#0f3fc4]">
                          {vid.title}
                        </div>
                        <div className="mt-1 truncate text-[10.5px] text-[#64748b]">
                          {vid.channel || vid.domain}
                        </div>
                      </div>
                    </a>
                  ))}
                </div>
              </section>
            )}

            {/* Collapsible Numbered Sources */}
            {sources.length > 0 && (
              <section aria-label="Numbered sources" data-rail-sources="true">
                <div className="mb-2 flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52657a]">
                    Sources ({sources.length})
                  </span>
                  {expandedSet.size === 0 && (
                    <span className="text-[10.5px] text-[#7a8da2]">Click to expand</span>
                  )}
                </div>
                <div className="space-y-2">
                  {visibleSources.map((src, idx) => {
                    const num = idx + 1
                    return (
                      <CollapsibleSourceCard
                        key={src.url + idx}
                        source={src}
                        index={idx}
                        expanded={expandedSet.has(num)}
                        highlighted={flashNum === num}
                        overrideEvidence={overridesByNum[num] ?? null}
                        onToggle={() => toggleSource(num)}
                        cardRef={(el) => {
                          if (el) cardRefs.current.set(num, el)
                          else cardRefs.current.delete(num)
                        }}
                      />
                    )
                  })}
                </div>

                {sources.length > 5 && (
                  <Button variant="ghost" size="sm"
                    type="button"
                    onClick={() => setShowAllSources((v) => !v)}
                    className="mt-2.5 flex w-full items-center justify-center gap-1 rounded-xl border border-[#dce6f2] bg-[#f8fafd] px-3 py-2 text-xs font-semibold text-[#0f3fc4] transition-colors hover:border-[#1652f0]/35 hover:bg-[#eef4ff] h-auto whitespace-normal"
                  >
                    {showAllSources ? 'Show fewer sources' : `Show all ${sources.length} sources (+${hiddenSourcesCount})`}
                  </Button>
                )}
              </section>
            )}
          </div>
        </div>
      </aside>

      {lightboxIdx !== null && validImages.length > 0 && (
        <ResearchImageLightbox
          images={validImages}
          index={lightboxIdx}
          onIndexChange={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
          brokenUrls={brokenUrls}
          onBroken={markBroken}
        />
      )}
    </>
  )
}

/**
 * Mobile (< lg) Answer-First 1-row pill bar (UX-004):
 * Keeps the answer prose starting immediately near the top of the screen while putting
 * Sources (N), Videos (K), and Images (M) one tap away in sleek Harbor bottom sheets / lightbox.
 */
export function MobileResearchBar({
  messageId,
  sources,
  images,
  videos = [],
}: {
  messageId: string
  sources: SourceEvidenceItem[]
  images: ResearchImageItem[]
  videos?: FreeChatVideo[]
}) {
  const { brokenUrls, markBroken } = useBrokenUrls()
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [activeSheet, setActiveSheet] = useState<'sources' | 'videos' | 'images' | null>(null)
  const [expandedSet, setExpandedSet] = useState<Set<number>>(() => pickDefaultExpandedSource(sources))
  const [overridesByNum, setOverridesByNum] = useState<Record<number, SourceEvidenceItem>>({})
  const [flashNum, setFlashNum] = useState<number | null>(null)
  const sheetCardRefs = useRef<Map<number, HTMLDivElement>>(new Map())

  const validImages = useMemo(
    () => images.filter((img) => !isImageBroken(img, brokenUrls)),
    [images, brokenUrls],
  )
  const validVideos = useMemo(
    () => videos.filter((v) => !brokenUrls.has(v.thumbnailUrl)),
    [videos, brokenUrls],
  )

  const toggleSource = useCallback((num: number) => {
    setExpandedSet((prev) => {
      const next = new Set(prev)
      if (next.has(num)) next.delete(num)
      else next.add(num)
      return next
    })
  }, [])


  // Inline [n] citation tap on mobile/tablet (< lg): open this message's Sources sheet with source #n expanded.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<MobileSourcesOpenDetail>).detail
      if (!detail || detail.messageId !== messageId) return
      const target = detail.sourceNumber
      if (target && target >= 1 && target <= sources.length) {
        setExpandedSet(new Set([target]))
        setOverridesByNum(detail.override ? { [target]: detail.override } : {})
        setFlashNum(target)
        setTimeout(() => {
          sheetCardRefs.current.get(target)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        }, 80)
        setTimeout(() => setFlashNum((cur) => (cur === target ? null : cur)), 1800)
      } else {
        setExpandedSet(pickDefaultExpandedSource(sources))
        setOverridesByNum({})
      }
      setActiveSheet('sources')
    }
    window.addEventListener(MOBILE_SOURCES_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(MOBILE_SOURCES_OPEN_EVENT, onOpen)
  }, [messageId, sources])

  useEffect(() => {
    if (!activeSheet) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveSheet(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeSheet])

  if (sources.length === 0 && validImages.length === 0 && validVideos.length === 0) return null

  return (
    <div className="lg:hidden" data-testid="mobile-answer-tabs">
      {(validVideos.length > 0 || validImages.length > 0) && (
      <div className="fc-no-scrollbar mb-2.5 flex w-full max-w-full items-center gap-1.5 overflow-x-auto py-0.5">
        <span
          aria-current="page"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#0b1f33] px-3 text-xs font-semibold text-white shadow-2xs"
        >
          <Sparkles className="size-3 text-[#60a5fa]" aria-hidden />
          <span>Answer</span>
        </span>

        {validVideos.length > 0 && (
          <Button variant="outline" size="sm"
            type="button"
            data-mobile-videos-trigger="true"
            onClick={() => setActiveSheet('videos')}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[#d6e2f2] bg-white px-3 text-xs font-semibold text-[#0b1f33] shadow-2xs transition-colors active:bg-[#eef4ff] max-md:min-h-11"
          >
            <Video className="size-3.5 text-[#1652f0]" aria-hidden />
            <span>Videos</span>
            <span className="rounded-full bg-[#eaf1ff] px-1.5 py-0.25 text-[10.5px] font-bold tabular-nums text-[#0f3fc4]">
              {validVideos.length}
            </span>
          </Button>
        )}

        {validImages.length > 0 && (
          <Button variant="outline" size="sm"
            type="button"
            data-mobile-images-trigger="true"
            onClick={() => setActiveSheet('images')}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[#d6e2f2] bg-white px-3 text-xs font-semibold text-[#0b1f33] shadow-2xs transition-colors active:bg-[#eef4ff] max-md:min-h-11"
          >
            <ImageIcon className="size-3.5 text-[#1652f0]" aria-hidden />
            <span>Images</span>
            <span className="rounded-full bg-[#eaf1ff] px-1.5 py-0.25 text-[10.5px] font-bold tabular-nums text-[#0f3fc4]">
              {validImages.length}
            </span>
          </Button>
        )}
      </div>
      )}

      {/* Mobile Bottom Sheets (Sources / Videos / Images) */}
      {activeSheet &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={
              activeSheet === 'sources'
                ? 'All numbered sources'
                : activeSheet === 'videos'
                  ? 'Related videos'
                  : 'Related images'
            }
            data-mobile-sources-sheet={activeSheet === 'sources' ? 'true' : undefined}
            data-mobile-media-sheet={activeSheet}
            className="fixed inset-0 z-[85] flex items-end bg-[#0b1f33]/45 backdrop-blur-[3px] animate-in fade-in duration-150"
            onClick={() => setActiveSheet(null)}
          >
            <div
              className="flex max-h-[82vh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[#d8e3f0] bg-white shadow-[0_-16px_48px_-12px_rgba(11,31,51,0.3)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-center pt-2.5 pb-1">
                <span className="h-1 w-10 rounded-full bg-[#cbd5e1]" />
              </div>
              <div className="flex items-center justify-between border-b border-[#edf2f7] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  {activeSheet === 'sources' ? (
                    <BookOpen className="size-4 text-[#1652f0]" aria-hidden />
                  ) : activeSheet === 'videos' ? (
                    <Video className="size-4 text-[#1652f0]" aria-hidden />
                  ) : (
                    <ImageIcon className="size-4 text-[#1652f0]" aria-hidden />
                  )}
                  <span className="text-sm font-semibold text-[#0b1f33]">
                    {activeSheet === 'sources'
                      ? `Sources (${sources.length})`
                      : activeSheet === 'videos'
                        ? `Videos (${validVideos.length})`
                        : `Images (${validImages.length})`}
                  </span>
                </div>
                <Button variant="ghost" size="icon"
                  type="button"
                  onClick={() => setActiveSheet(null)}
                  aria-label="Close sheet"
                  className="flex size-9 items-center justify-center rounded-full bg-[#eef2f8] text-[#475569] max-md:size-11"
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-3 pb-8">
                {activeSheet === 'sources' && (
                  <div className="space-y-2.5">
                    {sources.map((src, idx) => {
                      const num = idx + 1
                      return (
                        <CollapsibleSourceCard
                          key={src.url + idx}
                          source={src}
                          index={idx}
                          expanded={expandedSet.has(num)}
                          highlighted={flashNum === num}
                          overrideEvidence={overridesByNum[num] ?? null}
                          onToggle={() => toggleSource(num)}
                          cardRef={(el) => {
                            if (el) sheetCardRefs.current.set(num, el)
                            else sheetCardRefs.current.delete(num)
                          }}
                        />
                      )
                    })}
                  </div>
                )}

                {activeSheet === 'videos' && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" data-mobile-videos-strip="true">
                    {validVideos.slice(0, 6).map((vid, idx) => (
                      <a
                        key={vid.url + idx}
                        href={vid.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex flex-col overflow-hidden rounded-xl border border-[#dce6f2] bg-[#f8fafd] shadow-2xs"
                      >
                        <div className="relative aspect-video w-full bg-[#0b1f33]/10">
                          <ResearchThumb
                            src={vid.thumbnailUrl}
                            alt={vid.title}
                            loading="lazy"
                            onBroken={markBroken}
                            className="size-full object-cover"
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-[#0b1f33]/20">
                            <span className="flex size-9 items-center justify-center rounded-full bg-white/95 text-[#0b1f33] shadow-sm">
                              <Play className="ml-0.5 size-4 fill-current" aria-hidden />
                            </span>
                          </span>
                          {vid.duration && (
                            <span className="absolute right-2 bottom-1.5 rounded bg-[#0b1f33]/80 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                              {vid.duration}
                            </span>
                          )}
                        </div>
                        <div className="p-2.5">
                          <div className="line-clamp-2 text-xs font-semibold leading-snug text-[#0b1f33]">{vid.title}</div>
                          <div className="mt-1 truncate text-[11px] text-[#64748b]">{vid.channel || vid.domain}</div>
                        </div>
                      </a>
                    ))}
                  </div>
                )}

                {activeSheet === 'images' && (
                  <div className="grid grid-cols-2 gap-2" data-mobile-images-strip="true">
                    {validImages.slice(0, 8).map((img, i) => (
                      <Button variant="ghost"
                        key={img.thumbnailUrl + i}
                        type="button"
                        onClick={() => {
                          setActiveSheet(null)
                          setLightboxIdx(i)
                        }}
                        className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#dce6f2] bg-[#f1f5f9] h-auto"
                      >
                        <ResearchThumb
                          src={img.thumbnailUrl}
                          alt={img.title}
                          loading="lazy"
                          onBroken={markBroken}
                          className="size-full object-cover"
                        />
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {lightboxIdx !== null && validImages.length > 0 && (
        <ResearchImageLightbox
          images={validImages}
          index={lightboxIdx}
          onIndexChange={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
          brokenUrls={brokenUrls}
          onBroken={markBroken}
        />
      )}
    </div>
  )
}

/**
 * Mobile (< lg) prominent full-width Sources card shown directly under a researched answer.
 * Replaces the small Sources pill: favicon row + "N verified sources · Tap to inspect exact quotes"
 * + 1-line preview of the top highlighted quote + chevron. Opens the Sources sheet (owned by
 * MobileResearchBar for the same message) with the first verified source already expanded.
 */
export function MobileSourcesCard({ messageId, sources }: { messageId: string; sources: SourceEvidenceItem[] }) {
  if (sources.length === 0) return null
  const { label, preview } = mobileSourcesCardSummary(sources)
  const shown = sources.slice(0, 4)
  const open = () => {
    const detail: MobileSourcesOpenDetail = { messageId, sourceNumber: null }
    window.dispatchEvent(new CustomEvent<MobileSourcesOpenDetail>(MOBILE_SOURCES_OPEN_EVENT, { detail }))
  }
  return (
    <Button variant="outline"
      type="button"
      onClick={open}
      data-mobile-sources-card="true"
      data-mobile-sources-trigger="true"
      aria-haspopup="dialog"
      aria-label={`${label}. Open sources`}
      className="mt-3 flex min-h-[60px] w-full max-w-full items-center gap-3 rounded-2xl border border-[#d6e2f2] bg-white px-3.5 py-3 text-left shadow-[0_6px_20px_-14px_rgba(11,31,51,0.25)] transition-colors hover:border-[#1652f0]/35 hover:bg-[#f8fbff] active:bg-[#eef4ff] lg:hidden whitespace-normal"
    >
      <span className="flex shrink-0 items-center -space-x-1.5" aria-hidden>
        {shown.map((s, i) => (
          <span
            key={s.url + i}
            className="inline-flex size-6 items-center justify-center rounded-full border-2 border-white bg-[#eaf1ff] ring-1 ring-[#dce5f0]"
          >
            <SourceFavicon domain={s.domain || domainOfUrl(s.url)} />
          </span>
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-snug text-[#0b1f33]">
          <BookOpen className="size-3.5 shrink-0 text-[#1652f0]" aria-hidden />
          <span className="min-w-0">{label}</span>
        </span>
        {preview && (
          <span className="mt-0.5 block truncate text-[12px] leading-snug text-[#52657a]" data-mobile-sources-preview="true">
            “{preview}”
          </span>
        )}
      </span>
      <ChevronRight className="size-4 shrink-0 text-[#64748b]" aria-hidden />
    </Button>
  )
}
