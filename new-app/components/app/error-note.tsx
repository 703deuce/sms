'use client'

import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { plainError } from '@/lib/plain-error'
import { cn } from '@/lib/utils'

/**
 * The standard in-place error surface: one plain sentence, an optional
 * Try again, and the raw detail tucked behind a Details disclosure —
 * never raw codes or IDs printed at the user (audit W5/W16).
 */
export function ErrorNote({
  error,
  onRetry,
  className,
}: {
  error: unknown
  onRetry?: () => void
  className?: string
}) {
  const p = plainError(error)
  return (
    <div role="alert" className={cn('flex flex-col gap-2 rounded-card border border-destructive/30 bg-destructive/5 p-3 text-sm', className)}>
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
        <p className="flex-1 leading-relaxed">{p.message}</p>
        {onRetry && (
          <Button variant="outline" size="sm" className="h-8 shrink-0" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
      {p.detail && (
        <details className="pl-6 text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none">Details</summary>
          <p className="mt-1 break-words whitespace-pre-wrap">{p.detail}</p>
        </details>
      )}
    </div>
  )
}
