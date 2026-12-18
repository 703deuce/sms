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
import { ExternalLink, Globe, Quote, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  claimFromRenderedBlock,
  domainOfUrl,
  evidenceForRenderedClaim,
  normalizeEvidenceUrl,
  type SourceEvidenceItem,
} from '@/lib/source-evidence'

type SourceEvidenceContextValue = {
  sources: SourceEvidenceItem[]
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
  onSelectSource,
  children,
}: {
  sources?: SourceEvidenceItem[]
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
      findByUrl: (url: string) => map.get(normalizeEvidenceUrl(url)),
      indexOfUrl: (url: string) => indexMap.get(normalizeEvidenceUrl(url)),
      onSelectSource,
    }
  }, [sources, onSelectSource])

  return <SourceEvidenceContext.Provider value={value}>{children}</SourceEvidenceContext.Provider>
}

export function useSourceEvidence() {
  return useContext(SourceEvidenceContext)
}

function HighlightedExcerpt({ excerpt, highlight, mobile }: { excerpt: string; highlight?: string; mobile?: boolean }) {
  const bodySize = mobile ? 'text-[15px] leading-[1.65]' : 'text-[13px] leading-[1.6]'
  if (!highlight) {
    return <p className={cn(bodySize, "break-words text-[#1e293b]")}>{excerpt}</p>
  }
  const idx = excerpt.indexOf(highlight)
  if (idx < 0) {
    return <p className={cn(bodySize, "break-words text-[#1e293b]")}>{excerpt}</p>
  }
  const before = excerpt.slice(0, idx)
  const after = excerpt.slice(idx + highlight.length)
  return (
    <p className={cn(bodySize, "break-words text-[#475569]")}>
      {before}
      <mark className="rounded bg-[#fef08a]/75 px-0.5 py-0.5 font-medium text-[#0b1f33]">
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
  onClose,
  onMouseEnter,
  onMouseLeave,
}: {
  source: SourceEvidenceItem
  anchor: AnchorRect | null
  mobile: boolean
  onClose: () => void
  onMouseEnter?: () => void
  onMouseLeave?: () => void
}) {
  const verified = Boolean(source.verified && source.highlight)
  const openUrl = verified && source.fragmentUrl ? source.fragmentUrl : source.url.split('#')[0]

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
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'overflow-hidden rounded-2xl border border-[#d6e0f0] bg-white text-left shadow-[0_20px_50px_-14px_rgba(11,31,51,0.28)]',
        mobile
          ? 'w-full max-w-full rounded-b-none rounded-t-[22px] border-x-0 border-b-0 border-t border-[#c9d6ea] shadow-[0_-18px_48px_-12px_rgba(11,31,51,0.38)]'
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
        <div className="min-w-0 flex-1">
          <div className={cn('flex items-center gap-1.5 font-medium text-[#1652f0]', mobile ? 'text-[12px]' : 'text-[11px]')}>
            <Globe className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{source.domain || domainOfUrl(source.url)}</span>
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
        <button
          type="button"
          onClick={onClose}
          aria-label="Close source preview"
          className={cn(
            'flex shrink-0 items-center justify-center rounded-full text-[#64748b] transition-colors hover:bg-[#e2e8f0]/60 hover:text-[#0b1f33]',
            mobile ? '-mr-1 -mt-0.5 size-11 bg-[#e9eef6]' : 'size-6 rounded-md',
          )}
        >
          <X className={mobile ? 'size-5' : 'size-3.5'} aria-hidden />
        </button>
      </div>

      <div className={cn('overflow-y-auto', mobile ? 'max-h-[52vh] px-4 py-3.5' : 'max-h-[240px] px-3.5 py-3')}>
        {source.excerpt ? (
          <div className="space-y-1.5">
            <div
              className={cn(
                'flex items-center gap-1.5 font-semibold uppercase tracking-[0.08em] text-[#64748b]',
                mobile ? 'text-[11px]' : 'text-[10px]',
              )}
            >
              <Quote className="size-3 text-[#1652f0]" aria-hidden />
              <span>{verified ? 'Source passage' : 'Page preview'}</span>
            </div>
            <HighlightedExcerpt excerpt={source.excerpt} highlight={verified ? source.highlight : undefined} mobile={mobile} />
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-[#64748b]">
            Cited source from <span className="font-medium text-[#0b1f33]">{source.domain}</span>. Open the page to view the full context.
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
          {verified ? 'Jumps directly to highlighted text' : 'Opens source in a new tab'}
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
          Open source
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

  const width = 372
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const left = anchor
    ? Math.max(12, Math.min(anchor.left, vw - width - 12))
    : Math.max(12, Math.floor((vw - width) / 2))
  const spaceBelow = anchor ? vh - anchor.bottom : 300
  const showAbove = anchor ? spaceBelow < 270 && anchor.top > 270 : false
  const top = anchor
    ? showAbove
      ? Math.max(12, anchor.top - 8)
      : Math.min(vh - 24, anchor.bottom + 8)
    : 100

  return createPortal(
    <div
      style={{
        position: 'fixed',
        left,
        top,
        transform: showAbove ? 'translateY(-100%)' : undefined,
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
  const [anchor, setAnchor] = useState<AnchorRect | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const triggerRef = useRef<HTMLElement | null>(null)

  const clearTimer = useCallback(() => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }, [])

  const openFromEl = useCallback(
    (el: HTMLElement | null, isTap = false) => {
      if (!source) return
      clearTimer()
      const isSmall = typeof window !== 'undefined' && window.innerWidth < 640
      setMobile(isSmall || (isTap && typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches))
      if (el) {
        const r = el.getBoundingClientRect()
        setAnchor({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width })
      }
      setOpen(true)
    },
    [source, clearTimer],
  )

  const scheduleClose = useCallback(() => {
    clearTimer()
    closeTimer.current = setTimeout(() => setOpen(false), 160)
  }, [clearTimer])

  const closeNow = useCallback(() => {
    clearTimer()
    setOpen(false)
  }, [clearTimer])

  useEffect(() => () => clearTimer(), [clearTimer])

  return { open, mobile, anchor, triggerRef, openFromEl, scheduleClose, closeNow, clearTimer }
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
  const { findByUrl, indexOfUrl, onSelectSource } = useSourceEvidence()
  const isHttp = typeof href === 'string' && /^https?:\/\//i.test(href)
  const sourceNumber = isHttp && href && indexOfUrl ? indexOfUrl(href) : undefined
  // Perplexity-style: any inline citation that maps to a listed source shows its source number.
  const showNumberPill = Boolean(sourceNumber)

  const resolvedSource = useMemo<SourceEvidenceItem | null>(() => {
    if (!isHttp || !href) return null
    const found = findByUrl(href)
    if (found) return found
    const domain = domainOfUrl(href)
    if (!domain) return null
    const labelText = typeof children === 'string' ? children.trim() : ''
    return {
      title: labelText && !/^\d+$/.test(labelText) ? labelText : domain,
      url: href,
      domain,
      fragmentUrl: href,
    }
  }, [isHttp, href, findByUrl, children])

  const { open, mobile, anchor, triggerRef, openFromEl, scheduleClose, closeNow, clearTimer } =
    useEvidenceTrigger(resolvedSource)
  const [citationSource, setCitationSource] = useState<SourceEvidenceItem | null>(null)

  /** Resolve evidence for THIS citation occurrence from the sentence right beside it. */
  const resolveForCitation = (el: HTMLElement | null): SourceEvidenceItem | null => {
    if (!resolvedSource || !el) return resolvedSource
    const block =
      (el.closest('p, li, td, th, blockquote, h1, h2, h3, h4, h5, h6, dd, dt') as HTMLElement | null) ?? el.parentElement
    if (!block) return resolvedSource
    let offset = -1
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
    let acc = 0
    let node: Node | null
    while ((node = walker.nextNode())) {
      if (el.contains(node)) {
        offset = acc
        break
      }
      acc += node.textContent?.length ?? 0
    }
    if (offset < 0) return resolvedSource
    const blockText = block.textContent ?? ''
    const label = el.textContent ?? ''
    const claim = claimFromRenderedBlock(blockText, offset, offset + label.length)
    const ev = evidenceForRenderedClaim(resolvedSource, claim)
    return {
      ...resolvedSource,
      excerpt: ev.excerpt,
      highlight: ev.verified ? ev.highlight : undefined,
      fragmentUrl: ev.verified ? ev.fragmentUrl : resolvedSource.url.split('#')[0],
      verified: ev.verified,
    }
  }

  if (!isHttp || !href || !resolvedSource) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
  }

  const shown = citationSource ?? resolvedSource
  const openUrl = shown.verified && shown.fragmentUrl ? shown.fragmentUrl : resolvedSource.url.split('#')[0]

  return (
    <>
      <a
        ref={(el) => {
          triggerRef.current = el
        }}
        href={openUrl}
        target="_blank"
        rel="noopener noreferrer"
        data-citation-link="true"
        onMouseEnter={(e) => {
          if (typeof window !== 'undefined' && window.innerWidth >= 640) {
            setCitationSource(resolveForCitation(e.currentTarget))
            openFromEl(e.currentTarget, false)
          }
        }}
        onMouseLeave={() => {
          if (!mobile) scheduleClose()
        }}
        onFocus={(e) => {
          setCitationSource(resolveForCitation(e.currentTarget))
          openFromEl(e.currentTarget, false)
        }}
        onClick={(e) => {
          const isSmall = typeof window !== 'undefined' && window.innerWidth < 640
          const isCoarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
          if ((isSmall || isCoarse) && !open) {
            e.preventDefault()
            setCitationSource(resolveForCitation(e.currentTarget))
            openFromEl(e.currentTarget, true)
            return
          }
          const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024
          if (isDesktop && onSelectSource && sourceNumber) {
            e.preventDefault()
            const resolved = resolveForCitation(e.currentTarget) ?? resolvedSource
            setCitationSource(resolved)
            closeNow()
            onSelectSource(sourceNumber, resolved)
          }
        }}
        data-citation-number={showNumberPill ? sourceNumber : undefined}
        className={cn(
          showNumberPill
            ? 'mx-[1.5px] inline-flex h-[18px] min-w-[18px] translate-y-[-1px] items-center justify-center rounded-[6px] bg-[#e6eeff] px-[5px] align-baseline text-[11px] font-semibold leading-none tabular-nums text-[#0f3fc4] no-underline ring-1 ring-inset ring-[#1652f0]/15 transition-colors hover:bg-[#1652f0] hover:text-white'
            : variant === 'free-chat'
            ? 'inline-flex items-baseline gap-0.5 rounded bg-[#eaf1ff]/85 px-1.5 py-0.5 text-[13px] font-medium text-[#0f3fc4] no-underline transition-colors hover:bg-[#1652f0] hover:text-white'
            : 'inline-flex items-baseline gap-0.5 rounded bg-primary/10 px-1.5 py-0.5 text-[0.9em] font-medium text-primary no-underline transition-colors hover:bg-primary hover:text-primary-foreground',
        )}
      >
        {showNumberPill ? (
          <span aria-label={'Source ' + sourceNumber + (resolvedSource?.domain ? ' (' + resolvedSource.domain + ')' : '')}>{sourceNumber}</span>
        ) : (
          children
        )}
      </a>
      {open && (
        <SourceEvidencePopover
          source={shown}
          anchor={anchor}
          mobile={mobile}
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
  const { open, mobile, anchor, triggerRef, openFromEl, scheduleClose, closeNow, clearTimer } =
    useEvidenceTrigger(source)

  return (
    <>
      <button
        ref={(el) => {
          triggerRef.current = el
        }}
        type="button"
        data-testid="source-evidence-card"
        onMouseEnter={(e) => {
          if (typeof window !== 'undefined' && window.innerWidth >= 640) {
            openFromEl(e.currentTarget, false)
          }
        }}
        onMouseLeave={() => {
          if (!mobile) scheduleClose()
        }}
        onClick={(e) => {
          if (open) closeNow()
          else openFromEl(e.currentTarget, true)
        }}
        className={cn(
          'group flex shrink-0 flex-col justify-between rounded-xl border border-border bg-[#f8fafd] text-left transition-all duration-200 hover:border-[#1652f0]/40 hover:bg-white hover:shadow-xs dark:bg-muted/40 dark:hover:bg-card',
          compact ? 'min-w-[155px] max-w-[205px] px-2.5 py-1.5' : 'min-w-[170px] max-w-[225px] px-3 py-2',
        )}
      >
        <div className="line-clamp-2 text-xs font-medium leading-snug text-foreground group-hover:text-[#0f3fc4] dark:group-hover:text-primary">
          {source.title}
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-1.5 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 truncate">
            <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-[#eaf1ff] text-[10px] font-semibold text-[#0f3fc4] dark:bg-primary/15 dark:text-primary">
              {index + 1}
            </span>
            <span className="truncate">{source.domain}</span>
          </span>
          {source.excerpt ? (
            <Quote className="size-3 shrink-0 text-[#1652f0]/70 opacity-75 transition-opacity group-hover:opacity-100" aria-hidden />
          ) : (
            <ExternalLink className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
          )}
        </div>
      </button>
      {open && (
        <SourceEvidencePopover
          source={source}
          anchor={anchor}
          mobile={mobile}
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
  className,
}: {
  sources: SourceEvidenceItem[]
  compact?: boolean
  className?: string
}) {
  if (!sources.length) return null
  return (
    <div className={cn('mb-3.5', className)} data-testid="source-evidence-strip">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
        <Globe className="size-3 text-[#1652f0] dark:text-primary" aria-hidden />
        <span>Sources · hover or tap to verify</span>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {sources.map((src, i) => (
          <SourceStripCard key={src.url} source={src} index={i} compact={compact} />
        ))}
      </div>
    </div>
  )
}
