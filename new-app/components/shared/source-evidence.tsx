'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, Globe, Play, Quote, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { domainOfUrl, normalizeEvidenceUrl, type SourceEvidenceItem } from '@/lib/source-evidence'
import {
  citationIdFromHref,
  citationToEvidenceItem,
  formatYoutubeTimestamp,
  resolveVerifiedCitation,
  type CitationMap,
} from '@/lib/citation-binding'
import { Button } from '@/components/ui/button'

type SourceEvidenceContextValue = {
  sources: SourceEvidenceItem[]
  /** Deterministic per-citation evidence from SSE `sources`/`done` (absent on reloaded persisted chats). */
  citations?: CitationMap
  findByUrl: (url: string) => SourceEvidenceItem | undefined
  indexOfUrl?: (url: string) => number | undefined
  onSelectSource?: (sourceNumber: number, source: SourceEvidenceItem) => void
}

const SourceEvidenceContext = createContext<SourceEvidenceContextValue>({
  sources: [],
  findByUrl: () => undefined,
})

export function SourceEvidenceProvider({
  sources,
  citations,
  onSelectSource,
  children,
}: {
  sources?: SourceEvidenceItem[]
  citations?: CitationMap
  onSelectSource?: (sourceNumber: number, source: SourceEvidenceItem) => void
  children: ReactNode
}) {
  const value = useMemo<SourceEvidenceContextValue>(() => {
    const list = sources ?? []
    const indexMap = new Map<string, number>()
    list.forEach((s, i) => {
      const k = normalizeEvidenceUrl(s.url)
      if (!indexMap.has(k)) indexMap.set(k, i + 1)
    })
    const map = new Map<string, SourceEvidenceItem>()
    for (const s of list) {
      map.set(normalizeEvidenceUrl(s.url), s)
    }
    return {
      sources: list,
      citations,
      findByUrl: (url: string) => map.get(normalizeEvidenceUrl(url)),
      indexOfUrl: (url: string) => indexMap.get(normalizeEvidenceUrl(url)),
      onSelectSource,
    }
  }, [sources, citations, onSelectSource])

  return <SourceEvidenceContext.Provider value={value}>{children}</SourceEvidenceContext.Provider>
}

export function useSourceEvidence() {
  return useContext(SourceEvidenceContext)
}

function HighlightedExcerpt({
  excerpt,
  highlight,
  mobile,
  compact,
}: {
  excerpt: string
  highlight?: string
  mobile?: boolean
  compact?: boolean
}) {
  const bodySize = mobile
    ? 'text-[15px] leading-[1.65]'
    : compact
      ? 'line-clamp-3 text-[12.5px] leading-[1.52]'
      : 'text-[13px] leading-[1.6]'
  if (!highlight) {
    return <p className={cn(bodySize, 'break-words text-[#1e293b]')}>{excerpt}</p>
  }
  const idx = excerpt.indexOf(highlight)
  if (idx < 0) {
    return <p className={cn(bodySize, 'break-words text-[#1e293b]')}>{excerpt}</p>
  }
  const before = excerpt.slice(0, idx)
  const after = excerpt.slice(idx + highlight.length)
  return (
    <p className={cn(bodySize, 'break-words text-[#475569]')}>
      {before}
      <mark className="rounded bg-[#fef08a]/80 px-0.5 py-0.5 font-medium text-[#0b1f33]">
        {highlight}
      </mark>
      {after}
    </p>
  )
}

type AnchorRect = { top: number; bottom: number; left: number; right: number; width: number }

function SourceEvidencePopover({
  source,
  anchor,
  mobile,
  compact,
  onClose,
  onMouseEnter,
  onMouseLeave,
}: {
  source: SourceEvidenceItem
  anchor: AnchorRect | null
  mobile: boolean
  compact?: boolean
  onClose: () => void
  onMouseEnter?: () => void
  onMouseLeave?: () => void
}) {
  const [thumbBroken, setThumbBroken] = useState(false)
  const verified = Boolean(source.verified && source.highlight)
  const isYoutube = source.sourceType === 'youtube_transcript'
  const tsLabel = isYoutube ? formatYoutubeTimestamp(source.timestampSec, source.timestampLabel) : null
  const openUrl = verified && source.fragmentUrl ? source.fragmentUrl : source.url.split('#')[0]
  const domain = source.domain || domainOfUrl(source.url)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (typeof document === 'undefined') return null

  const cardBody = (
    <div
      data-testid="source-evidence-popover"
      data-source-type={isYoutube ? 'youtube_transcript' : 'web'}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'overflow-hidden rounded-2xl border border-[#d6e0f0] bg-white text-left shadow-[0_20px_50px_-14px_rgba(11,31,51,0.28)]',
        mobile
          ? 'w-full max-w-full rounded-b-none rounded-t-[22px] border-x-0 border-b-0 border-t border-[#c9d6ea] shadow-[0_-18px_48px_-12px_rgba(11,31,51,0.38)]'
          : compact
            ? 'w-[348px] max-w-[calc(100vw-24px)]'
            : 'w-[372px] max-w-[calc(100vw-24px)]',
      )}
    >
      {mobile ? (
        <div className="flex justify-center bg-white pt-2.5 pb-0.5" aria-hidden>
          <span className="h-1.5 w-10 rounded-full bg-[#c3cfe2]" />
        </div>
      ) : null}
      <div
        className={cn(
          'flex items-start justify-between gap-2.5 border-b border-[#edf2f7] bg-[#f8fafd]',
          mobile ? 'px-4 py-3' : 'px-3.5 py-2.5',
        )}
      >
        {isYoutube && source.thumbnailUrl && !thumbBroken && (
          <a
            href={openUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="relative mt-0.5 h-11 w-16 shrink-0 overflow-hidden rounded-lg border border-[#dce6f2] bg-[#0b1f33]/10"
          >
            <img
              src={source.thumbnailUrl}
              alt={source.title}
              onError={() => setThumbBroken(true)}
              className="size-full object-cover"
            />
            <span className="absolute inset-0 flex items-center justify-center bg-[#0b1f33]/25">
              <Play className="size-3.5 fill-white text-white" aria-hidden />
            </span>
          </a>
        )}
        <div className="min-w-0 flex-1">
          <div className={cn('flex flex-wrap items-center gap-1.5 font-medium text-[#1652f0]', mobile ? 'text-[12px]' : 'text-[11px]')}>
            {isYoutube ? (
              <Play className="size-3 shrink-0 fill-current" aria-hidden />
            ) : (
              <Globe className="size-3 shrink-0" aria-hidden />
            )}
            <span className="truncate">{isYoutube && source.channel ? source.channel : domain}</span>
            {tsLabel && (
              <a
                href={openUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 rounded-full bg-[#1652f0] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white no-underline hover:bg-[#0f3fc4]"
              >
                <Play className="size-2.5 fill-current" aria-hidden />
                {tsLabel}
              </a>
            )}
          </div>
          <div
            className={cn(
              'mt-0.5 font-semibold leading-snug text-[#0b1f33]',
              mobile ? 'line-clamp-3 text-[15px]' : 'line-clamp-2 text-[13px]',
            )}
          >
            {source.title}
          </div>
        </div>
        <Button variant="ghost" size="icon-xs"
          type="button"
          onClick={onClose}
          aria-label="Close source preview"
          className={cn(
            'flex shrink-0 items-center justify-center rounded-full text-[#64748b] transition-colors hover:bg-[#e2e8f0]/60 hover:text-[#0b1f33]',
            mobile ? '-mr-1 -mt-0.5 size-11 bg-[#e9eef6]' : 'size-6 rounded-md',
          )}
        >
          <X className={mobile ? 'size-5' : 'size-3.5'} aria-hidden />
        </Button>
      </div>

      <div className={cn('overflow-y-auto', mobile ? 'max-h-[52vh] px-4 py-3.5' : compact ? 'max-h-[170px] px-3.5 py-2.5' : 'max-h-[240px] px-3.5 py-3')}>
        {verified && source.excerpt ? (
          <div className="space-y-1.5">
            <div
              className={cn(
                'flex items-center gap-1.5 font-semibold uppercase tracking-[0.08em] text-[#64748b]',
                mobile ? 'text-[11px]' : 'text-[10px]',
              )}
            >
              <Quote className="size-3 text-[#1652f0]" aria-hidden />
              <span>{isYoutube ? 'Transcript passage' : 'Source passage'}</span>
            </div>
            <HighlightedExcerpt excerpt={source.excerpt} highlight={source.highlight} mobile={mobile} compact={compact} />
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-[#64748b]">
            Cited source from <span className="font-medium text-[#0b1f33]">{domain}</span>. Open the page to view the full context.
          </p>
        )}
      </div>

      <div
        className={cn(
          'flex items-center justify-between gap-3 border-t border-[#edf2f7] bg-[#f8fafd]/70',
          mobile ? 'px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]' : 'px-3.5 py-2',
        )}
      >
        <span className={cn('min-w-0 text-[#64748b]', mobile ? 'text-[12px] leading-snug' : 'truncate text-[11px]')}>
          {isYoutube && tsLabel
            ? `Jumps directly to ${tsLabel} in video`
            : verified
              ? 'Jumps directly to highlighted text'
              : 'Opens source in a new tab'}
        </span>
        <a
          href={openUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="source-evidence-open-link"
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1652f0] font-medium text-white no-underline transition-colors hover:bg-[#0f3fc4]',
            mobile ? 'min-h-[44px] rounded-xl px-4 text-[14px]' : 'px-2.5 py-1 text-xs',
          )}
        >
          {isYoutube && tsLabel ? `Watch at ${tsLabel}` : 'Open source'}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      </div>
    </div>
  )

  if (mobile) {
    return createPortal(
      <div
        className="fixed inset-0 z-[100] flex items-end justify-center bg-[#0b1f33]/55 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label="Source evidence preview"
        onClick={onClose}
      >
        <div className="w-full max-w-[440px]">{cardBody}</div>
      </div>,
      document.body,
    )
  }

  const width = compact ? 348 : 372
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const left = anchor
    ? Math.max(12, Math.min(anchor.left, vw - width - 12))
    : Math.max(12, Math.floor((vw - width) / 2))
  const spaceBelow = anchor ? vh - anchor.bottom : 300
  const showAbove = anchor ? spaceBelow < 270 && anchor.top > 270 : false
  const top = anchor
    ? showAbove
      ? Math.max(12, anchor.top - 10)
      : Math.min(vh - 60, anchor.bottom + 8)
    : 120

  return createPortal(
    <div
      style={{
        position: 'fixed',
        top: showAbove ? undefined : top,
        bottom: showAbove ? vh - anchor!.top + 8 : undefined,
        left,
        zIndex: 100,
      }}
    >
      {cardBody}
    </div>,
    document.body,
  )
}

function useEvidenceTrigger(source: SourceEvidenceItem | null) {
  const [open, setOpen] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [hoverCompact, setHoverCompact] = useState(false)
  const [anchor, setAnchor] = useState<AnchorRect | null>(null)
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const triggerRef = useRef<HTMLElement | null>(null)

  const clearTimers = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current)
      openTimer.current = null
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }, [])

  const openFromEl = useCallback(
    (el: HTMLElement | null, isTap = false, compactHover = false) => {
      if (!source) return
      clearTimers()
      const isSmall = typeof window !== 'undefined' && window.innerWidth < 640
      setMobile(isSmall || (isTap && typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches))
      setHoverCompact(compactHover)
      if (el) {
        const r = el.getBoundingClientRect()
        setAnchor({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width })
      }
      setOpen(true)
    },
    [source, clearTimers],
  )

  /** UX-007: 150ms desktop hover delay so accidental mouse sweeps never flash popovers. */
  const scheduleHoverOpen = useCallback(
    (el: HTMLElement | null) => {
      if (!source) return
      if (closeTimer.current) {
        clearTimeout(closeTimer.current)
        closeTimer.current = null
      }
      if (open) return
      if (openTimer.current) clearTimeout(openTimer.current)
      openTimer.current = setTimeout(() => {
        openTimer.current = null
        openFromEl(el, false, true)
      }, 150)
    },
    [source, open, openFromEl],
  )

  const scheduleClose = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current)
      openTimer.current = null
    }
    if (closeTimer.current) clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => setOpen(false), 160)
  }, [])

  const closeNow = useCallback(() => {
    clearTimers()
    setOpen(false)
  }, [clearTimers])

  useEffect(() => () => clearTimers(), [clearTimers])

  return { open, mobile, hoverCompact, anchor, triggerRef, openFromEl, scheduleHoverOpen, scheduleClose, closeNow, clearTimer: clearTimers }
}

export function InlineCitationLink({
  href,
  children,
  variant = 'free-chat',
}: {
  href?: string
  children: ReactNode
  variant?: 'free-chat' | 'agent'
}) {
  const { sources, citations, findByUrl, indexOfUrl, onSelectSource } = useSourceEvidence()
  // Deterministic citation anchor: [N](#cite-cK). Bound by citationId only, never by rendered text.
  const citationId = citationIdFromHref(href)
  const citation = useMemo(
    () => (citationId ? resolveVerifiedCitation(citationId, citations, sources) : null),
    [citationId, citations, sources],
  )

  const isHttp = typeof href === 'string' && /^https?:\/\//i.test(href)
  const legacyNumber = isHttp && href && indexOfUrl ? indexOfUrl(href) : undefined

  const legacySource = useMemo<SourceEvidenceItem | null>(() => {
    if (citationId || !isHttp || !href) return null
    const found = findByUrl(href)
    if (found) {
      // Legacy [N](url) chats: show the source-level quote only when it is itself verified.
      if (found.verified === true && typeof found.highlight === 'string' && found.highlight.trim()) return found
      return { ...found, excerpt: undefined, highlight: undefined, fragmentUrl: found.url.split('#')[0], verified: false }
    }
    const domain = domainOfUrl(href)
    if (!domain) return null
    const labelText = typeof children === 'string' ? children.trim() : ''
    return {
      title: labelText && !/^\d+$/.test(labelText) ? labelText : domain,
      url: href,
      domain,
      fragmentUrl: href,
    }
  }, [citationId, isHttp, href, findByUrl, children])

  const resolvedSource = useMemo<SourceEvidenceItem | null>(
    () => (citation ? citationToEvidenceItem(citation) : legacySource),
    [citation, legacySource],
  )
  const sourceNumber = citation ? citation.sourceIndex : legacyNumber
  // Perplexity-style: any inline citation that maps to a listed source shows its source number.
  const showNumberPill = Boolean(sourceNumber)

  const { open, mobile, hoverCompact, anchor, triggerRef, openFromEl, scheduleHoverOpen, scheduleClose, closeNow, clearTimer } =
    useEvidenceTrigger(resolvedSource)

  // Defense-in-depth: a #cite- pill whose citationId is unknown or not verified is never rendered.
  if (citationId && !citation) return null

  if (!resolvedSource) {
    // A stray #cite- anchor never becomes a clickable link; any other link renders as before.
    if (typeof href === 'string' && href.startsWith('#cite-')) return null
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
  }

  const shown = resolvedSource
  const isYoutube = shown.sourceType === 'youtube_transcript'
  const isCitationPill = Boolean(citationId) || Boolean(legacyNumber)
  const openUrl = shown.verified && shown.fragmentUrl ? shown.fragmentUrl : shown.url.split('#')[0]

  return (
    <>
      <a
        ref={(el) => {
          triggerRef.current = el
        }}
        href={openUrl}
        target="_blank"
        rel="noopener noreferrer"
        data-citation-link={isCitationPill ? 'true' : undefined}
        data-citation-id={citationId ?? undefined}
        data-source-type={isYoutube ? 'youtube_transcript' : undefined}
        aria-label={
          showNumberPill
            ? 'Source ' + sourceNumber + (shown.domain ? ' (' + shown.domain + ')' : '')
            : undefined
        }
        onMouseEnter={(e) => {
          if (typeof window !== 'undefined' && window.innerWidth >= 640) {
            scheduleHoverOpen(e.currentTarget)
          }
        }}
        onMouseLeave={() => {
          if (!mobile) scheduleClose()
        }}
        onFocus={(e) => {
          // Mobile/tablet (< lg) numbered [n] taps open the Sources sheet on click; skip the focus preview
          // so it never flashes (or swallows the tap) before the sheet opens.
          if (
            variant === 'free-chat' &&
            typeof window !== 'undefined' &&
            window.innerWidth < 1024 &&
            isCitationPill &&
            onSelectSource &&
            sourceNumber
          ) {
            return
          }
          openFromEl(e.currentTarget, false, true)
        }}
        onClick={(e) => {
          // Free Chat mobile/tablet (< lg): a numbered [n] tap opens that answer's Sources sheet
          // with source #n expanded (handled by onSelectSource) instead of the small popover.
          const isBelowLg = typeof window !== 'undefined' && window.innerWidth < 1024
          if (variant === 'free-chat' && isBelowLg && isCitationPill && onSelectSource && sourceNumber) {
            e.preventDefault()
            closeNow()
            onSelectSource(sourceNumber, shown)
            return
          }
          const isSmall = typeof window !== 'undefined' && window.innerWidth < 640
          const isCoarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
          if ((isSmall || isCoarse) && !open) {
            e.preventDefault()
            openFromEl(e.currentTarget, true, false)
            return
          }
          const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024
          if (isDesktop && onSelectSource && sourceNumber) {
            e.preventDefault()
            closeNow()
            onSelectSource(sourceNumber, shown)
          }
        }}
        data-citation-number={showNumberPill ? sourceNumber : undefined}
        className={cn(
          showNumberPill
            ? // Mobile (<md): the <a> is a transparent >=44x44 hit box (negative margins keep prose line rhythm);
              // the crisp 18px pill look lives on the inner [data-citation-badge] span.
              'group/cite mx-[1.5px] inline-flex items-center justify-center align-baseline no-underline max-md:-mx-[11.5px] max-md:-my-[13px] max-md:min-h-11 max-md:min-w-11 md:h-[18px] md:min-w-[18px] md:translate-y-[-1px] md:gap-0.5 md:rounded-[6px] md:bg-[#e6eeff] md:px-[5px] md:text-[11px] md:font-semibold md:leading-none md:tabular-nums md:text-[#0f3fc4] md:ring-1 md:ring-inset md:ring-[#1652f0]/15 md:transition-colors md:hover:bg-[#1652f0] md:hover:text-white'
            : variant === 'free-chat'
              ? 'inline-flex items-baseline gap-0.5 rounded bg-[#eaf1ff]/85 px-1.5 py-0.5 text-[13px] font-medium text-[#0f3fc4] no-underline transition-colors hover:bg-[#1652f0] hover:text-white'
              : 'inline-flex items-baseline gap-0.5 rounded bg-primary/10 px-1.5 py-0.5 text-[0.9em] font-medium text-primary no-underline transition-colors hover:bg-primary hover:text-primary-foreground',
        )}
      >
        {showNumberPill ? (
          <span
            data-citation-badge="true"
            className="inline-flex items-center justify-center gap-0.5 max-md:h-[18px] max-md:min-w-[18px] max-md:translate-y-[-1px] max-md:rounded-[6px] max-md:bg-[#e6eeff] max-md:px-[5px] max-md:text-[11px] max-md:font-semibold max-md:leading-none max-md:tabular-nums max-md:text-[#0f3fc4] max-md:ring-1 max-md:ring-inset max-md:ring-[#1652f0]/15 max-md:transition-colors max-md:group-hover/cite:bg-[#1652f0] max-md:group-hover/cite:text-white md:contents"
          >
            {isYoutube && <Play className="size-2 shrink-0 fill-current opacity-80" aria-hidden />}
            <span aria-label={'Source ' + sourceNumber + (resolvedSource?.domain ? ' (' + resolvedSource.domain + ')' : '')}>
              {sourceNumber}
            </span>
          </span>
        ) : (
          children
        )}
      </a>
      {open && (
        <SourceEvidencePopover
          source={shown}
          anchor={anchor}
          mobile={mobile}
          compact={hoverCompact && !mobile}
          onClose={closeNow}
          onMouseEnter={clearTimer}
          onMouseLeave={() => {
            if (!mobile) scheduleClose()
          }}
        />
      )}
    </>
  )
}

function SourceStripCard({
  source,
  index,
  compact,
}: {
  source: SourceEvidenceItem
  index: number
  compact?: boolean
}) {
  const { open, mobile, anchor, triggerRef, openFromEl, scheduleHoverOpen, scheduleClose, closeNow, clearTimer } =
    useEvidenceTrigger(source)
  const verified = Boolean(source.verified && source.highlight)
  const isYoutube = source.sourceType === 'youtube_transcript'
  const tsLabel = isYoutube ? formatYoutubeTimestamp(source.timestampSec, source.timestampLabel) : null
  const openUrl = verified && source.fragmentUrl ? source.fragmentUrl : source.url.split('#')[0]

  return (
    <>
      <a
        ref={(el) => {
          triggerRef.current = el
        }}
        href={openUrl}
        target="_blank"
        rel="noopener noreferrer"
        onMouseEnter={(e) => {
          if (typeof window !== 'undefined' && window.innerWidth >= 640) {
            scheduleHoverOpen(e.currentTarget)
          }
        }}
        onMouseLeave={() => {
          if (!mobile) scheduleClose()
        }}
        onClick={(e) => {
          const isSmall = typeof window !== 'undefined' && window.innerWidth < 640
          const isCoarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
          if ((isSmall || isCoarse) && !open) {
            e.preventDefault()
            openFromEl(e.currentTarget, true, false)
          }
        }}
        className={cn(
          'group flex shrink-0 flex-col justify-between rounded-xl border border-border bg-[#f8fafd] text-left transition-all duration-200 hover:border-[#1652f0]/40 hover:bg-white hover:shadow-xs dark:bg-card/80',
          compact ? 'w-[184px] p-2.5' : 'w-[216px] p-3',
        )}
      >
        <div className="line-clamp-2 text-xs font-medium leading-snug text-foreground group-hover:text-[#0f3fc4] dark:group-hover:text-primary">
          {source.title}
        </div>
        <div className="mt-2 flex items-center justify-between gap-1.5 text-[11px] text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-[#eaf1ff] text-[10px] font-semibold text-[#0f3fc4] dark:bg-primary/15 dark:text-primary">
              {index + 1}
            </span>
            <span className="truncate">{isYoutube && source.channel ? source.channel : source.domain}</span>
            {tsLabel && <span className="shrink-0 font-semibold tabular-nums text-[#1652f0]">▶ {tsLabel}</span>}
          </span>
          {verified ? (
            <Quote className="size-3 shrink-0 text-[#1652f0]/70 opacity-75 transition-opacity group-hover:opacity-100" aria-hidden />
          ) : (
            <ExternalLink className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
          )}
        </div>
      </a>
      {open && (
        <SourceEvidencePopover
          source={source}
          anchor={anchor}
          mobile={mobile}
          compact={!mobile}
          onClose={closeNow}
          onMouseEnter={clearTimer}
          onMouseLeave={() => {
            if (!mobile) scheduleClose()
          }}
        />
      )}
    </>
  )
}

export function SourceEvidenceStrip({
  sources,
  compact = false,
}: {
  sources: SourceEvidenceItem[]
  compact?: boolean
}) {
  if (!sources.length) return null
  return (
    <div className="mb-3" data-testid="source-evidence-strip">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
        <Globe className="size-3 text-[#1652f0]" aria-hidden />
        <span>Sources · hover or tap to verify</span>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {sources.map((src, i) => (
          <SourceStripCard key={src.url + i} source={src} index={i} compact={compact} />
        ))}
      </div>
    </div>
  )
}
