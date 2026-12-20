'use client'

import { useEffect, type ReactNode } from 'react'
import { AlertTriangle, Check, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { WAKE_STAGE_STEPS, type WakeStage } from '@/lib/agent-lab/builder-ux'
import { Input } from '@/components/ui/input'

/** Crisp custom vector Transovo Builder glyph (replaces pixelated robot icon — BLD-UX-004). */
export function BuilderBrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 via-blue-500 to-sky-500 text-white shadow-xs ring-1 ring-blue-600/20',
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 20 20" className="size-4" fill="none">
        <rect x="2.5" y="3" width="6.5" height="14" rx="1.75" fill="currentColor" fillOpacity="0.95" />
        <rect x="11" y="3" width="6.5" height="6" rx="1.75" fill="currentColor" fillOpacity="0.72" />
        <rect x="11" y="11" width="6.5" height="6" rx="1.75" fill="currentColor" fillOpacity="0.95" />
      </svg>
    </span>
  )
}

/** Calm Harbor shimmer block — replaces every bare spinning circle (BLD-UX-006 / GV-06). */
export function HarborShimmer({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-md bg-gradient-to-r from-slate-200/80 via-slate-100 to-slate-200/80',
        className,
      )}
      aria-hidden
    />
  )
}

/** Inline subtle pulse indicator for buttons/badges (zero spinning circle). */
export function HarborPulseDot({ className }: { className?: string }) {
  return (
    <span className={cn('relative inline-flex size-2 shrink-0', className)} aria-hidden>
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500 opacity-60" />
      <span className="relative inline-flex size-2 rounded-full bg-blue-600" />
    </span>
  )
}

/** Shimmer skeleton for Builder Home project cards (BLD-UX-006 / BLD-UX-008). */
export function HarborProjectSkeletonGrid({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading projects">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
          <HarborShimmer className="aspect-[16/10] w-full rounded-none" />
          <div className="space-y-2 p-3.5">
            <HarborShimmer className="h-4 w-2/3" />
            <div className="flex items-center justify-between gap-2">
              <HarborShimmer className="h-3 w-1/2" />
              <HarborShimmer className="h-4 w-14 rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/** Plain-English SSE Sandbox Wake / Build Stage Progress Strip (BLD-UX-006 / BLD-UX-009). */
export function WakeProgressStrip({
  stage,
  label,
  elapsedSec,
  className,
}: {
  stage: WakeStage
  label?: string | null
  elapsedSec?: number
  className?: string
}) {
  const activeIdx = WAKE_STAGE_STEPS.findIndex((s) => s.id === stage)
  return (
    <div
      data-testid="builder-wake-progress"
      className={cn(
        'w-full max-w-md rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-md backdrop-blur',
        className,
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <HarborPulseDot />
          <span>{label || 'Preparing your live preview'}</span>
        </div>
        {typeof elapsedSec === 'number' && elapsedSec > 0 && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
            {elapsedSec}s
          </span>
        )}
      </div>
      <div className="space-y-2">
        {WAKE_STAGE_STEPS.map((step, idx) => {
          const done = activeIdx > idx || stage === 'preview_ready'
          const current = activeIdx === idx && stage !== 'preview_ready'
          return (
            <div key={step.id} className="flex items-center gap-2.5 text-xs">
              <span
                className={cn(
                  'inline-flex size-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold transition-colors',
                  done
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : current
                      ? 'border-blue-500 bg-blue-50 text-blue-600'
                      : 'border-slate-200 bg-slate-50 text-slate-400',
                )}
              >
                {done ? <Check className="size-2.5" /> : idx + 1}
              </span>
              <span
                className={cn(
                  done
                    ? 'text-slate-500 line-through decoration-slate-300'
                    : current
                      ? 'font-medium text-slate-900'
                      : 'text-slate-400',
                )}
              >
                {step.label}
              </span>
              {current && <HarborShimmer className="ml-auto h-1.5 w-16 rounded-full" />}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Harbor confirmation modal — replaces ALL window.confirm dialogs across Builder. */
export function HarborConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  requireText,
  typedText,
  onTypedTextChange,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
  busy?: boolean
  requireText?: string
  typedText?: string
  onTypedTextChange?: (v: string) => void
  onConfirm: () => void
  onCancel: () => void
  children?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onCancel])

  if (!open) return null
  const blocked = busy || (requireText ? (typedText ?? '').trim() !== requireText.trim() : false)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="harbor-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel()
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className={cn(
                'mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl',
                destructive ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600',
              )}
            >
              {destructive ? <AlertTriangle className="size-4" /> : <Sparkles className="size-4" />}
            </span>
            <div>
              <h3 id="harbor-confirm-title" className="text-sm font-semibold text-slate-900">
                {title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{description}</p>
            </div>
          </div>
          <Button variant="ghost" size="icon-sm"
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close dialog"
            className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 max-md:size-11"
          >
            <X className="size-4" />
          </Button>
        </div>

        {children && <div className="mt-3">{children}</div>}

        {requireText && onTypedTextChange && (
          <div className="mt-3 space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Type <span className="font-mono font-semibold text-slate-900">{requireText}</span> to confirm
            </label>
            <Input
              type="text"
              value={typedText ?? ''}
              onChange={(e) => onTypedTextChange(e.target.value)}
              placeholder={requireText}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-red-400 focus:bg-white focus:ring-2 focus:ring-red-100"
            />
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={busy}
            className="max-md:h-11"
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={blocked}
            onClick={onConfirm}
            className={cn(
              'max-md:h-11',
              destructive
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-blue-600 text-white hover:bg-blue-700',
            )}
          >
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

/**
 * Accessible checkbox with a >=44x44 touch target on mobile (the input is visually hidden inside a tappable label;
 * the visible box stays a crisp 16x16). Used by Vault, Domains & Hosting and GitHub & Export.
 */
export function HarborCheckbox({
  checked,
  onChange,
  children,
  className,
  disabled,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  children: ReactNode
  className?: string
  disabled?: boolean
}) {
  return (
    <label
      className={cn(
        'inline-flex cursor-pointer select-none items-center gap-2 text-xs text-slate-600 max-md:min-h-11',
        disabled && 'cursor-not-allowed opacity-60',
        className,
      )}
    >
      <span className="relative inline-flex shrink-0 items-center justify-center max-md:min-h-11 max-md:min-w-11">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex size-4 items-center justify-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 peer-focus-visible:ring-offset-1',
            checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white',
          )}
        >
          {checked ? (
            <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3.5 8.5l3 3 6-6.5" />
            </svg>
          ) : null}
        </span>
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  )
}
