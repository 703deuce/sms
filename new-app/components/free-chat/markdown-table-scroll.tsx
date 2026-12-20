'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * Horizontal scroll container for markdown tables in Free Chat answers and report previews.
 * Keeps wide comparison tables inside the message column (never widens the page) and lets them
 * scroll sideways. When the table actually overflows, the wrapper becomes keyboard-focusable so
 * keyboard users can scroll it with the arrow keys.
 */
export function MarkdownTableScroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [overflowing, setOverflowing] = useState(false)

  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    setOverflowing(el.scrollWidth - el.clientWidth > 1)
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    const table = el.querySelector('table')
    if (table) ro.observe(table)
    return () => ro.disconnect()
  }, [measure, children])

  return (
    <div
      ref={ref}
      className="fc-md-table"
      data-scrollable={overflowing ? 'true' : undefined}
      role={overflowing ? 'region' : undefined}
      aria-label={overflowing ? 'Table, scroll sideways to see more columns' : undefined}
      tabIndex={overflowing ? 0 : undefined}
    >
      {children}
    </div>
  )
}
