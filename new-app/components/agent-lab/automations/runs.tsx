'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, Check, ChevronDown, Loader2, Network, Play, RotateCcw, SkipForward, Square, UserCheck, X } from 'lucide-react'
import { EmptyState } from '@/components/app/page-primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { auto, useAuto } from './api'
import { Json } from './panel-bits'
import type { GraphData, Run, StepRun } from './types'
import { ago, Segmented, STEP_ICON, StatusPill, when } from './ui'

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'running', label: 'Running' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
  { value: 'stopped', label: 'Stopped' },
] as const

/** A run paused at an "Ask a person" step: the service marks the wait as an approval. */
export function isApprovalWait(r: Run): boolean {
  if (r.status !== 'waiting') return false
  const w = (r.waiting_for ?? {}) as Record<string, unknown>
  return w.kind === 'approval' || w.type === 'approval' || w.step_type === 'approve' || w.wait === 'approval'
}

/**
 * Approve / reject a run that is waiting on a person. Posts to the run's
 * approve|reject action (the automations service proxies it to the engine);
 * the run then continues down the matching outcome path.
 */
export function ApprovalBar({ run, onDone }: { run: Run; onDone?: () => void }) {
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  if (!isApprovalWait(run)) return null
  const w = (run.waiting_for ?? {}) as Record<string, unknown>
  const title = typeof w.title === 'string' && w.title ? w.title : 'This run is waiting for a person'
  const message = typeof w.message === 'string' ? w.message : null
  const act = async (a: 'approve' | 'reject') => {
    setBusy(a)
    setMsg(null)
    try {
      await auto(`runs/${run.id}/${a}`, { method: 'POST', body: {} })
      setMsg(a === 'approve' ? 'Approved — the run is continuing.' : 'Rejected — the run is continuing down the rejected path.')
      onDone?.()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'That did not go through. Try again.')
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-primary/25 bg-accent/50 px-4 py-3.5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><UserCheck className="size-4.5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{title}</p>
          {message && <p className="mt-0.5 text-[13px] text-muted-foreground">{message}</p>}
          <p className="mt-0.5 text-meta text-muted-foreground">Waiting on {contactLabel(run)} · since {when(run.created_at)}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => void act('approve')} disabled={!!busy} className="max-md:h-11">{busy === 'approve' ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}Approve</Button>
        <Button size="sm" variant="outline" onClick={() => void act('reject')} disabled={!!busy} className="max-md:h-11">{busy === 'reject' ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}Reject</Button>
        {msg && <span className="text-sm text-muted-foreground" aria-live="polite">{msg}</span>}
      </div>
    </div>
  )
}

export function contactLabel(r: Run): string {
  if (r.contact?.name) return r.contact.name
  if (r.contact?.phone) return r.contact.phone
  return r.contact_id === '-' ? 'No contact' : r.contact_id === 'sample' ? 'Sample record' : r.contact_id
}

export function RunsTable({ automationId, onOpen, compact }: { automationId?: string; onOpen: (r: Run) => void; compact?: boolean }) {
  const [f, setF] = useState<(typeof FILTERS)[number]['value']>('all')
  const [tests, setTests] = useState(false)
  const qs = `limit=${compact ? 12 : 50}&status=${f}${tests ? '&test=1' : ''}${automationId ? `&automation_id=${automationId}` : ''}`
  const { data, loading, error } = useAuto<{ items: Run[] }>(`runs?${qs}`, ['run.created', 'run.updated'])
  const items = data?.items ?? []
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented value={f} onChange={setF} options={[...FILTERS]} />
        <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <input type="checkbox" checked={tests} onChange={(e) => setTests(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />
          Include test runs
        </label>
      </div>
      {loading && !data ? (
        <div className="flex flex-col gap-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div>
      ) : error ? (
        <p className="py-8 text-center text-sm text-destructive">{error}</p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border">
          <EmptyState icon={Activity} title="No runs yet" description="When an automation starts for someone it shows up here, step by step. Use Test on any automation to see one right now." />
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {items.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onOpen(r)} className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors duration-300 hover:bg-muted/50 max-md:min-h-14 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_7rem_6rem_6rem]">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-medium">{contactLabel(r)}</span>
                  {r.is_test && <span className="rounded bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground">Test</span>}
                </span>
                <span className="order-3 col-span-2 truncate text-[13px] text-muted-foreground md:order-none md:col-span-1">{r.last_error ? <span className="text-destructive">{r.last_error}</span> : r.automation_name}</span>
                <span className="order-2 md:order-none"><StatusPill status={r.status} /></span>
                <span className="hidden text-[13px] text-muted-foreground tabular-nums md:block">{r.steps_done ?? 0} steps</span>
                <span className="hidden text-right text-[13px] text-muted-foreground md:block">{ago(r.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function nodeLabel(g: GraphData | undefined, id: string): { label: string; type: string } {
  const n = g?.nodes.find((x) => x.id === id)
  return { label: n?.label ?? id, type: n?.type ?? 'trigger' }
}

export function stepStates(steps: StepRun[] | undefined): Record<string, string> {
  const m: Record<string, string> = {}
  for (const s of steps ?? []) m[s.step_id] = s.status
  return m
}

export function RunSteps({ run, onPick, picked }: { run: Run; onPick?: (id: string) => void; picked?: string | null }) {
  const [open, setOpen] = useState<string | null>(null)
  const steps = run.steps ?? []
  if (!steps.length) return <p className="text-sm text-muted-foreground">No steps have run yet.</p>
  return (
    <ol className="flex flex-col">
      {steps.map((s, i) => {
        const nl = nodeLabel(run.graph, s.step_id)
        const Icon = STEP_ICON[s.type] ?? STEP_ICON.trigger
        const isOpen = open === (s.id ?? String(i))
        return (
          <li key={s.id ?? i} className="relative pl-9">
            {i < steps.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-[15px] w-px bg-border" />}
            <span className={cn('absolute top-2 left-0 grid size-8 place-items-center rounded-full border bg-card', s.status === 'failed' ? 'border-destructive text-destructive' : 'border-border text-muted-foreground')}>
              <Icon className="size-3.5" />
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(isOpen ? null : (s.id ?? String(i)))
                onPick?.(s.step_id)
              }}
              className={cn('flex w-full items-center gap-2 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-muted/60 max-md:min-h-11', picked === s.step_id && 'bg-muted/60')}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{nl.label}</span>
                <span className="block text-meta text-muted-foreground">{when(s.started_at)}{s.duration_ms ? ` · ${s.duration_ms} ms` : ''}{(s.iter ?? 0) > 0 ? ` · item ${(s.iter as number) + 1}` : ''}</span>
              </span>
              <StatusPill status={s.status} />
              <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
            </button>
            {isOpen && (
              <div className="mb-3 ml-2 flex flex-col gap-2">
                {s.error && <p className="rounded-lg bg-destructive/10 p-2.5 text-sm text-destructive">{s.error}</p>}
                <div><p className="mb-1 text-meta font-medium text-muted-foreground">Went in</p><Json value={s.input} /></div>
                <div><p className="mb-1 text-meta font-medium text-muted-foreground">Came out</p><Json value={s.output} /></div>
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function RunDrawer({ runId, onClose, onShowOnGraph }: { runId: string | null; onClose: () => void; onShowOnGraph?: (r: Run) => void }) {
  const { data, loading, error, reload } = useAuto<{ run: Run }>(runId ? `runs/${runId}` : null, ['run.updated', 'run.step'])
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const run = data?.run
  useEffect(() => setMsg(null), [runId])
  // A hung GET used to spin on "Loading…" forever with no error and no way
  // out. After 15 s with no run and no error, say so and offer a retry.
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (!runId) return
    const t = setTimeout(() => setSlow(true), 15_000)
    return () => clearTimeout(t)
  }, [runId])
  const timedOut = slow && loading && !run && !error
  const act = useCallback(async (a: string) => {
    if (!runId) return
    setBusy(a)
    setMsg(null)
    try {
      const d = await auto<{ run_id?: string }>(`runs/${runId}/${a}`, { method: 'POST', body: {} })
      setMsg(a === 'replay' ? 'Replaying now. It is dry-run safe: nothing is sent while the service is not live.' : a === 'retry' ? 'Retrying from the failed step.' : 'Done.')
      void d
      void reload()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(null)
    }
  }, [runId, reload])
  return (
    <Sheet open={!!runId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <div className="border-b border-border px-5 py-4">
          <SheetTitle className="flex items-center gap-2 text-base">{run ? contactLabel(run) : 'Run'}{run && <StatusPill status={run.status} />}{run?.is_test && <span className="rounded bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground">Test</span>}</SheetTitle>
          <SheetDescription className="mt-1">{run ? `${run.automation_name} · started ${when(run.created_at)}` : error ? error : 'Loading…'}</SheetDescription>
        </div>
        <div className="flex flex-col gap-4 px-5 py-4">
          {loading && !run && !error && <div className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>}
          {error && (
            <div className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3">
              <p className="text-sm text-destructive">Couldn’t load this run: {error}</p>
              <Button size="sm" variant="outline" onClick={() => void reload()} className="max-md:h-11">Try again</Button>
            </div>
          )}
          {timedOut && (
            <div className="flex flex-col items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 p-3">
              <p className="text-sm text-warning-foreground">This run is taking a while to load. The request may have stalled.</p>
              <Button size="sm" variant="outline" onClick={() => void reload()} className="max-md:h-11">Try again</Button>
            </div>
          )}
          {run?.last_error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{run.last_error}</p>}
          {run?.stop_reason && <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">Stopped: {run.stop_reason}</p>}
          {run?.status === 'waiting' && run.next_run_at && !isApprovalWait(run) && <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">Waiting until {when(run.next_run_at)}.</p>}
          {run && isApprovalWait(run) && <ApprovalBar run={run} onDone={() => void reload()} />}
          {run && (
            <div className="flex flex-wrap gap-2">
              {onShowOnGraph && <Button size="sm" variant="outline" onClick={() => onShowOnGraph(run)} className="max-md:h-11"><Network className="size-3.5" />Show on the flow</Button>}
              {!onShowOnGraph && <Button size="sm" variant="outline" className="max-md:h-11" nativeButton={false} render={<a href={`/app/agent-lab/automations/${run.automation_id}?run=${run.id}`} />}><Network className="size-3.5" />Show on the flow</Button>}
              {run.status === 'failed' && <Button size="sm" onClick={() => void act('retry')} disabled={!!busy} className="max-md:h-11">{busy === 'retry' ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}Retry from failed step</Button>}
              {run.status === 'waiting' && <Button size="sm" variant="outline" onClick={() => void act('advance')} disabled={!!busy} className="max-md:h-11"><SkipForward className="size-3.5" />Skip the wait</Button>}
              {['active', 'waiting'].includes(run.status) && <Button size="sm" variant="outline" onClick={() => void act('stop')} disabled={!!busy} className="max-md:h-11"><Square className="size-3.5" />Stop</Button>}
              <Button size="sm" variant="outline" onClick={() => void act('replay')} disabled={!!busy} className="max-md:h-11">{busy === 'replay' ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}Replay</Button>
            </div>
          )}
          {msg && <p className="text-sm text-muted-foreground" aria-live="polite">{msg}</p>}
          {run && <RunSteps run={run} />}
        </div>
      </SheetContent>
    </Sheet>
  )
}
