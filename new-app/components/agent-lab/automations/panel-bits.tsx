'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import type { StepRun } from './types'
import { cn } from '@/lib/utils'
import { StatusPill } from './ui'

/** Edits go to the draft as you type (debounced), so there is no save button to forget. */
export function useAutosave<T>(initial: T, save: (v: T) => Promise<unknown>, delay = 700) {
  const [val, setVal] = useState<T>(initial)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dirty = useRef(false)
  const latest = useRef<T>(initial)
  const saveRef = useRef(save)
  saveRef.current = save
  const sig = JSON.stringify(initial)
  useEffect(() => {
    if (!dirty.current) {
      setVal(initial)
      latest.current = initial
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])
  const flush = async (v: T) => {
    setState('saving')
    const sent = JSON.stringify(v)
    try {
      await saveRef.current(v)
      if (JSON.stringify(latest.current) === sent) {
        dirty.current = false
        setState('saved')
      } else {
        // A newer edit landed while this save was in flight. It is still
        // unsaved: send it now. (Clearing `dirty` here unconditionally was
        // the bug: the newer edit lost its dirty flag, so a blur or panel
        // close right after silently discarded it and every label kept
        // showing the previous edit's value.)
        setState('idle')
        void flush(latest.current)
      }
    } catch {
      setState('error')
    }
  }
  const update = (next: T | ((p: T) => T)) => {
    setVal((p) => {
      const v = typeof next === 'function' ? (next as (p: T) => T)(p) : next
      dirty.current = true
      latest.current = v
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(v), delay)
      return v
    })
  }
  // Flush a pending edit now instead of waiting out the debounce: used on blur
  // (a field left before the timer fires) and on unmount (the panel closed
  // before the timer fires). Without this the edit is silently discarded.
  const flushPending = () => {
    if (!dirty.current) return
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    void flush(latest.current)
  }
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
      // Unmount: the component is gone, so send the latest value straight to
      // the save (no state updates — just start the request before we go).
      if (dirty.current) void saveRef.current(latest.current)
    },
    [],
  )
  return { val, update, state, flush: flushPending, onBlur: flushPending }
}

export function SaveState({ state }: { state: 'idle' | 'saving' | 'saved' | 'error' }) {
  if (state === 'idle') return null
  return (
    <span className={cn('flex items-center gap-1 text-meta', state === 'error' ? 'text-destructive' : 'text-muted-foreground')} aria-live="polite">
      {state === 'saving' ? <Loader2 className="size-3 animate-spin" /> : state === 'saved' ? <Check className="size-3" /> : null}
      {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved to draft' : 'Could not save'}
    </span>
  )
}

export function Block({ title, children, hint }: { title: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-border px-5 py-4 last:border-b-0">
      <div>
        <h3 className="text-[13px] font-semibold">{title}</h3>
        {hint && <p className="mt-0.5 text-meta text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

export function Json({ value, className }: { value: unknown; className?: string }) {
  const text = value === undefined || value === null ? '—' : typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  return <pre className={cn('max-h-52 overflow-auto rounded-lg bg-muted/60 p-2.5 font-mono text-[12px] leading-relaxed break-words whitespace-pre-wrap', className)}>{text}</pre>
}

/** What the step received and produced in the last test or run: this is how a flow gets debugged. */
export function StepIO({ runs }: { runs: StepRun[] }) {
  if (!runs.length) return null
  return (
    <Block title="Last run on this step" hint="From the most recent test or run you opened.">
      {runs.map((r, i) => (
        <div key={r.id ?? i} className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <StatusPill status={r.status} />
            {r.duration_ms !== undefined && <span className="text-meta text-muted-foreground tabular-nums">{r.duration_ms} ms</span>}
            {(r.iter ?? 0) > 0 && <span className="text-meta text-muted-foreground">item {(r.iter as number) + 1}</span>}
          </div>
          {r.error && <p className="rounded-lg bg-destructive/10 p-2.5 text-sm text-destructive">{r.error}</p>}
          <div>
            <p className="mb-1 text-meta font-medium text-muted-foreground">Went in</p>
            <Json value={r.input} />
          </div>
          <div>
            <p className="mb-1 text-meta font-medium text-muted-foreground">Came out</p>
            <Json value={r.output} />
          </div>
        </div>
      ))}
    </Block>
  )
}
