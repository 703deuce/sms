'use client'

import * as React from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Phone bottom sheet (mobile pass, Dec 14 2026): slides up from the bottom with a max height, and closes on Escape,
 * the browser/OS back gesture, a tap on the backdrop, the close button, or a downward swipe on the grab handle/header.
 * Safe-area aware. Use it for every phone panel instead of side drawers or inline panels that push the page around.
 */
/**
 * One shared history entry for all open sheets, so the phone back gesture closes the top sheet instead of leaving
 * the page. Sheets that hand off to each other in the same tick (a row in one sheet opening another) reuse the entry:
 * the closing sheet's history.back() is deferred and skipped when another sheet is open by then. Per-sheet entries
 * with an immediate back() raced: the async popstate from the first sheet closing landed on the next sheet and shut it.
 */
const sheetHistory = (() => {
  const stack: { close: () => void }[] = []
  let hasEntry = false
  let ignorePops = 0
  let listening = false
  const onPop = () => {
    if (ignorePops > 0) {
      ignorePops--
      return
    }
    if (!hasEntry) return
    hasEntry = false
    const top = stack[stack.length - 1]
    top?.close()
    // Still sheets underneath: give them their own back step.
    queueMicrotask(() => {
      if (stack.length && !hasEntry) push()
    })
  }
  let entryUrl = ''
  // Set when a link inside a sheet is clicked: that click navigates, so closing the sheet must not step back in history.
  let linkNavAt = 0
  const href = () => window.location.pathname + window.location.search
  const push = () => {
    try {
      window.history.pushState({ ...(window.history.state ?? {}), __sheet: true }, '')
      hasEntry = true
      entryUrl = href()
    } catch {
      /* history unavailable */
    }
  }
  return {
    linkNavigated() {
      linkNavAt = Date.now()
    },
    open(entry: { close: () => void }) {
      if (!listening) {
        window.addEventListener('popstate', onPop)
        listening = true
      }
      stack.push(entry)
      if (!hasEntry) push()
    },
    close(entry: { close: () => void }) {
      const i = stack.indexOf(entry)
      if (i >= 0) stack.splice(i, 1)
      setTimeout(() => {
        // Only pop our entry if no sheet took over and the page did not navigate away from it.
        if (stack.length || !hasEntry) return
        hasEntry = false
        if (window.history.state?.__sheet) {
          // A link inside the sheet navigated (e.g. picking another agent in "Switch agent"): Next replaced this entry with the
          // new address. Going back here would undo that navigation and snap the customer back to the previous agent.
          if (href() !== entryUrl || Date.now() - linkNavAt < 1500) {
            linkNavAt = 0
            try {
              const st = { ...(window.history.state as Record<string, unknown>) }
              delete st.__sheet
              window.history.replaceState(st, '')
            } catch {
              /* history unavailable */
            }
            return
          }
          ignorePops++
          window.history.back()
        }
      }, 0)
    },
  }
})()

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
  maxHeight = '85dvh',
  height,
  hideHeader = false,
  zIndex = 50,
  testId,
}: {
  open: boolean
  onClose: () => void
  title?: React.ReactNode
  subtitle?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
  maxHeight?: string
  /** A fixed height (e.g. '85dvh') instead of fitting the content. */
  height?: string
  hideHeader?: boolean
  zIndex?: number
  testId?: string
}) {
  const [mounted, setMounted] = React.useState(false)
  const [drag, setDrag] = React.useState(0)
  const startY = React.useRef<number | null>(null)
  const onCloseRef = React.useRef(onClose)
  onCloseRef.current = onClose

  React.useEffect(() => setMounted(true), [])

  // Escape closes.
  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Back closes the top sheet (see sheetHistory below).
  React.useEffect(() => {
    if (!open || typeof window === 'undefined') return
    const entry = { close: () => onCloseRef.current() }
    sheetHistory.open(entry)
    return () => sheetHistory.close(entry)
  }, [open])

  // The page behind does not scroll while a sheet is up.
  React.useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  React.useEffect(() => {
    if (!open) setDrag(0)
  }, [open])

  if (!mounted || !open) return null

  const onDown = (e: React.PointerEvent) => {
    startY.current = e.clientY
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    if (startY.current == null) return
    setDrag(Math.max(0, e.clientY - startY.current))
  }
  const onUp = () => {
    if (startY.current == null) return
    startY.current = null
    if (drag > 80) onCloseRef.current()
    else setDrag(0)
  }

  return createPortal(
    <div
      className="fixed inset-0"
      style={{ zIndex }}
      data-bottom-sheet={testId ?? ''}
      onClickCapture={(e) => {
        const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
        if (!a || a.target === '_blank' || a.hasAttribute('download')) return
        const dest = new URL(a.href, window.location.href)
        if (dest.origin !== window.location.origin) return
        if (dest.pathname + dest.search === window.location.pathname + window.location.search) return
        sheetHistory.linkNavigated()
      }}
    >
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        className="absolute inset-0 bg-black/45 backdrop-blur-[1px] animate-in fade-in duration-200"
        onClick={() => onCloseRef.current()}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={cn(
          'absolute inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-[1.25rem] border-t border-border bg-card text-card-foreground shadow-2xl',
          'animate-in slide-in-from-bottom duration-300 ease-out',
          className,
        )}
        style={{
          maxHeight,
          height,
          transform: drag ? `translateY(${drag}px)` : undefined,
          transition: startY.current == null ? 'transform 200ms ease-out' : undefined,
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        <div
          className="shrink-0 touch-none select-none"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          data-sheet-handle
        >
          <div className="flex justify-center pt-2 pb-1">
            <span aria-hidden className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
          </div>
          {hideHeader ? null : (
            <div className="flex items-center gap-2 px-4 pb-2">
              <div className="min-w-0 flex-1">
                {title ? <div className="truncate text-[15px] font-semibold tracking-[-0.01em]">{title}</div> : null}
                {subtitle ? <div className="truncate text-xs text-muted-foreground">{subtitle}</div> : null}
              </div>
              {actions}
              <button
                type="button"
                aria-label="Close"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onCloseRef.current()}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-5" />
              </button>
            </div>
          )}
        </div>
        <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain', bodyClassName)}>{children}</div>
      </div>
    </div>,
    document.body,
  )
}
