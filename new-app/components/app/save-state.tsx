'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The one save model (elevation pass, cross-cutting #1): settings-type
 * surfaces save on change and SAY so in place — Saving… → Saved — instead
 * of four different models confirmed only by a vanishing toast (audit W9).
 * Editors keep explicit Save, but render this same indicator next to it.
 */

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export function useSaveStatus(resetMs = 3500) {
  const [status, setStatus] = useState<SaveStatus>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const set = useCallback(
    (s: SaveStatus) => {
      if (timer.current) clearTimeout(timer.current)
      setStatus(s)
      if (s === 'saved') timer.current = setTimeout(() => setStatus('idle'), resetMs)
    },
    [resetMs],
  )
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const begin = useCallback(() => set('saving'), [set])
  const done = useCallback(() => set('saved'), [set])
  const fail = useCallback(() => set('error'), [set])

  /** Run an async save with the indicator wired: begin → done / fail (and rethrow off). */
  const run = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      begin()
      try {
        const out = await fn()
        done()
        return out
      } catch {
        fail()
        return undefined
      }
    },
    [begin, done, fail],
  )

  return { status, setStatus: set, begin, done, fail, run }
}

export function SaveIndicator({
  status,
  className,
  savedLabel = 'Saved',
}: {
  status: SaveStatus
  className?: string
  savedLabel?: string
}) {
  if (status === 'idle') return <span aria-hidden className={cn('inline-block h-4', className)} />
  return (
    <span
      role="status"
      className={cn(
        'inline-flex h-4 items-center gap-1.5 text-meta whitespace-nowrap',
        status === 'error' ? 'text-destructive' : 'text-muted-foreground',
        className,
      )}
    >
      {status === 'saving' && (
        <>
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Saving…
        </>
      )}
      {status === 'saved' && (
        <>
          <Check className="size-3.5 text-success" aria-hidden /> {savedLabel}
        </>
      )}
      {status === 'error' && (
        <>
          <AlertTriangle className="size-3.5" aria-hidden /> Couldn’t save — try again
        </>
      )}
    </span>
  )
}
