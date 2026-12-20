'use client'

import { useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronUp, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RuntimeErrorItem } from '@/lib/agent-lab/builder-ux'

/**
 * One-click Runtime & Build Error Auto-Fix Banner (BLD-FEAT-008).
 * Surfaces pv.errors + origin-checked iframe runtime errors in a non-blocking Harbor alert bar.
 */
export function RuntimeErrorBanner({
  errors,
  running,
  onFixWithAi,
  onDismiss,
}: {
  errors: RuntimeErrorItem[]
  running: boolean
  onFixWithAi: (items: RuntimeErrorItem[]) => void
  onDismiss: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  if (errors.length === 0) return null

  const primary = errors[0]
  const count = errors.length

  return (
    <div
      data-testid="builder-runtime-error-banner"
      className="mx-3 mb-3 overflow-hidden rounded-2xl border border-amber-200/90 bg-white/95 shadow-lg backdrop-blur"
      role="alert"
    >
      <div className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
          <AlertTriangle className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-slate-900">
            {count === 1
              ? '1 error detected on this page'
              : `${count} errors detected on this page`}
          </div>
          <div className="truncate text-xs text-slate-600">{primary.summary}</div>
        </div>

        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm"
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 max-md:h-11"
          >
            <span>{expanded ? 'Hide details' : 'View technical details'}</span>
            {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={running}
            onClick={() => onFixWithAi(errors)}
            className="h-8 gap-1.5 bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:h-11"
          >
            <Sparkles className="size-3.5" />
            <span>Fix with AI</span>
          </Button>

          <Button variant="ghost" size="icon-sm"
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss error banner"
            className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 max-md:size-11"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="max-h-40 overflow-y-auto border-t border-slate-100 bg-slate-50/80 px-3.5 py-2.5 font-mono text-[11px] text-slate-700">
          {errors.map((err) => (
            <div key={err.id} className="mb-2 last:mb-0">
              <div className="font-semibold text-slate-900">
                [{err.source.toUpperCase()}] {err.file ? `${err.file}${err.line ? `:${err.line}` : ''}` : err.route || 'preview'}
              </div>
              <pre className="mt-0.5 whitespace-pre-wrap break-words text-[11px] text-slate-600">
                {err.detail}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
