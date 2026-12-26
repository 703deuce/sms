'use client'

import { useCallback, useEffect, useState } from 'react'
import { LIVE_ACTIVITY } from '@/components/agent-lab/ops/use-ops-data'
import { Button } from '@/components/ui/button'

/**
 * Phase 4 (platformfix4): the pinned "Working on" card — one row per concurrent agent
 * job in this conversation (registry-backed, /api/agent-lab/conversations/[id]/working-on).
 * Consumer language only: job names are the coordinator's plain titles, states are
 * plain labels, and no tool names, paths or error codes ever render here. Queued jobs
 * sit below a divider with their line position. Results themselves post into the
 * thread as messages; this card is the control plane (state + Stop/View).
 */
type WorkingJob = {
  id: string
  name: string
  state: string
  stateLabel: string
  activity: string
  summary: string
  finishCheck: string | null
  spend: number
  ceiling: number | null
  queuePosition: number | null
  elapsed: string
  artefacts: unknown[]
}

type Payload = { jobs: WorkingJob[]; active: number; cap: number; spendTotal: number }

const TERMINAL = new Set(['done', 'failed', 'cancelled'])

export function WorkingOnCard({ conversationId }: { conversationId: string | null }) {
  const [data, setData] = useState<Payload | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/agent-lab/conversations/${encodeURIComponent(id)}/working-on`, { cache: 'no-store' })
      if (!res.ok) return
      setData((await res.json()) as Payload)
    } catch { /* card hides on failure rather than erroring the chat */ }
  }, [])

  // Dec 16 2026 (no polling): loaded when the chat opens, when a turn starts or ends (the chat's live stream announces
  // LIVE_ACTIVITY), and when the tab comes back; no more 4 s timer while the chat is open.
  useEffect(() => {
    setData(null)
    if (!conversationId) return
    void load(conversationId)
    const refresh = () => {
      if (document.visibilityState === 'visible') void load(conversationId)
    }
    window.addEventListener(LIVE_ACTIVITY, refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener(LIVE_ACTIVITY, refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [conversationId, load])

  const act = useCallback(async (jobId: string, action: 'cancel' | 'next') => {
    if (!conversationId) return
    setBusyId(jobId)
    try {
      await fetch(`/api/agent-lab/conversations/${encodeURIComponent(conversationId)}/working-on`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, action }),
      })
      await load(conversationId)
    } finally { setBusyId(null) }
  }, [conversationId, load])

  if (!conversationId || !data || data.jobs.length === 0) return null
  const running = data.jobs.filter((j) => !TERMINAL.has(j.state) && j.state !== 'queued')
  const queued = data.jobs.filter((j) => j.state === 'queued')
  if (running.length === 0 && queued.length === 0) return null

  const row = (j: WorkingJob) => (
    <div key={j.id} className="flex flex-col gap-0.5 py-1.5" data-testid="working-on-row" data-job-state={j.state}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        {j.state === 'queued' && j.queuePosition ? <span className="text-xs font-medium text-muted-foreground">#{j.queuePosition}</span> : null}
        <span className="text-sm font-medium text-foreground">{j.name}</span>
        <span className="text-xs text-muted-foreground">{j.stateLabel}</span>
        {j.elapsed ? <span className="text-xs text-muted-foreground">{j.elapsed}</span> : null}
        {j.spend > 0 ? <span className="text-xs text-muted-foreground">${j.spend.toFixed(2)}{j.ceiling ? ` of $${j.ceiling.toFixed(2)}` : ''}</span> : null}
        <span className="ml-auto flex gap-1">
          {j.summary ? (
            <Button variant="custom" type="button" className="rounded-md border border-border px-2 py-0.5 text-xs hover:bg-muted/60" onClick={() => setOpenId(openId === j.id ? null : j.id)}>
              {openId === j.id ? 'Hide' : 'View'}
            </Button>
          ) : null}
          {!TERMINAL.has(j.state) ? (
            <Button variant="custom" type="button" disabled={busyId === j.id} className="rounded-md border border-border px-2 py-0.5 text-xs hover:bg-muted/60 disabled:opacity-50" onClick={() => void act(j.id, 'cancel')}>
              Stop
            </Button>
          ) : null}
          {j.state === 'queued' ? (
            <Button variant="custom" type="button" disabled={busyId === j.id} className="rounded-md border border-border px-2 py-0.5 text-xs hover:bg-muted/60 disabled:opacity-50" onClick={() => void act(j.id, 'next')}>
              Run next
            </Button>
          ) : null}
        </span>
      </div>
      {j.activity ? <p className="truncate text-xs text-muted-foreground">{j.activity}</p> : null}
      {openId === j.id && j.summary ? <p className="whitespace-pre-wrap text-xs text-foreground/80">{j.summary}</p> : null}
    </div>
  )

  return (
    <section className="shrink-0 border-b border-border bg-card px-4 py-2" data-testid="working-on-card" aria-label="Working on">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Working on</h3>
        <span className="text-xs text-muted-foreground">
          {running.length} of {data.cap} running{data.spendTotal > 0 ? ` · $${data.spendTotal.toFixed(2)} so far` : ''}
        </span>
      </div>
      <div className="divide-y divide-border/60">{running.map(row)}</div>
      {queued.length ? (
        <>
          <div className="mt-1 border-t border-dashed border-border pt-1 text-[11px] text-muted-foreground">
            In line — these start on their own as jobs finish
          </div>
          <div className="divide-y divide-border/60">{queued.map(row)}</div>
        </>
      ) : null}
    </section>
  )
}
