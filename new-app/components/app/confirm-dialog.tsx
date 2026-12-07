'use client'

import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * The one shared confirmation pattern (elevation pass, cross-cutting #2).
 * Promoted from the Calendar's proven ConfirmDialog so every destructive
 * action in the product confirms the same way: action-named button,
 * consequence stated, busy state, Esc / click-outside to keep the thing.
 * Native window.confirm is banned — use this.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive,
  busy,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean
  title: string
  description?: string
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
  children?: React.ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      prev?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null
  return (
    // Close only on a click that lands on the overlay itself (same lesson as
    // the calendar Modal: mousedown dismissal breaks native popups inside).
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-foreground/20 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full max-w-[420px] overflow-y-auto rounded-[var(--radius-panel)] border border-border bg-background p-5 shadow-lg"
      >
        <h2 className="text-section-title">{title}</h2>
        {description && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>}
        {children && <div className="mt-4 flex flex-col gap-3">{children}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy} className="max-md:h-11">
            {cancelLabel}
          </Button>
          <Button
            className={cn('max-md:h-11', destructive && 'bg-destructive text-white hover:bg-destructive/90')}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
