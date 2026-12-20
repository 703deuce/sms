'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * Horizontal scroll container for markdown tables in Free Chat answers and report previews.
 * Keeps wide comparison tables inside the message column (never widens the page), shows a
 * subtle right-edge fade + quiet mobile "Scroll →" micro-badge while more columns lie to the
 * right, and offers a one-click desktop-hover "Copy table" (TSV) button.
 */
export function MarkdownTableScroll({ children }: { children: ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [overflowing, setOverflowing] = useState(false)
  const [atEnd, setAtEnd] = useState(true)
  const [copied, setCopied] = useState(false)

  const measure = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const hasOverflow = el.scrollWidth - el.clientWidth > 2
    setOverflowing(hasOverflow)
    setAtEnd(!hasOverflow || el.scrollLeft + el.clientWidth >= el.scrollWidth - 4)
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    const table = el.querySelector('table')
    if (table) ro.observe(table)
    return () => ro.disconnect()
  }, [measure, children])

  const handleCopyTable = useCallback(() => {
    const table = scrollRef.current?.querySelector('table')
    if (!table) return
    const rows = Array.from(table.querySelectorAll('tr')).map((tr) =>
      Array.from(tr.querySelectorAll('th, td'))
        .map((cell) => (cell.textContent ?? '').trim().split('\n').map((s) => s.trim()).filter(Boolean).join(' '))
        .join('\t'),
    )
    const tsv = rows.filter((r) => r.length > 0).join('\n')
    if (!tsv) return
    const markCopied = () => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    }
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(tsv).then(markCopied).catch(() => {})
    }
  }, [])

  const showRightHint = overflowing && !atEnd

  return (
    <div className="group/table relative my-3.5 w-full max-w-full min-w-0" data-testid="markdown-table-wrapper">
      {/* Desktop hover Copy table button */}
      <Button variant="outline"
        type="button"
        onClick={handleCopyTable}
        data-testid="copy-table-btn"
        className="absolute top-2 right-2 z-20 hidden items-center gap-1 rounded-lg border border-[#d6e0f0] bg-white/95 px-2 py-1 text-[11px] font-medium text-[#334155] opacity-0 shadow-xs backdrop-blur-xs transition-all hover:border-[#1652f0]/40 hover:text-[#0f3fc4] group-hover/table:opacity-100 focus-visible:opacity-100 md:inline-flex h-auto"
        title="Copy table as spreadsheet-ready TSV"
      >
        {copied ? (
          <>
            <Check className="size-3 text-[#0e8a5f]" aria-hidden />
            <span>Copied</span>
          </>
        ) : (
          <>
            <Copy className="size-3" aria-hidden />
            <span>Copy table</span>
          </>
        )}
      </Button>

      {/* Mobile quiet Scroll -> micro-badge when more columns lie to the right */}
      {showRightHint && (
        <span
          aria-hidden
          data-testid="table-scroll-hint"
          className="pointer-events-none absolute top-2 right-2 z-20 inline-flex items-center rounded-full border border-[#d6e0f0] bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#1652f0] shadow-xs backdrop-blur-xs md:hidden"
        >
          Scroll →
        </span>
      )}

      <div
        ref={scrollRef}
        onScroll={measure}
        className="fc-md-table !my-0"
        data-scrollable={overflowing ? 'true' : undefined}
        data-at-end={atEnd ? 'true' : 'false'}
        role={overflowing ? 'region' : undefined}
        aria-label={overflowing ? 'Table, scroll sideways to see more columns' : undefined}
        tabIndex={overflowing ? 0 : undefined}
      >
        {children}
      </div>

      {/* Right-edge white fade scrim while overflowing and not scrolled to right end */}
      {showRightHint && (
        <div
          aria-hidden
          data-testid="table-right-fade"
          className="pointer-events-none absolute inset-y-px right-px z-10 w-6 rounded-r-[0.7rem] bg-gradient-to-l from-white via-white/80 to-transparent"
        />
      )}
    </div>
  )
}
