'use client'

/**
 * Transovo Security: site address setting + live progress panel for a project page.
 *
 * Nothing here starts a run. The only thing that starts a run is the existing "Assess now" button. This file:
 *  - saves the site address a project scans (POST projects/<id>/target), used by the next run the user starts;
 *  - shows the recorded scan events (GET projects/<id>/events), and while a run is in progress follows it live over
 *    server-sent events (projects/<id>/events/stream). If the stream is unavailable it falls back to a plain refresh
 *    that only runs while a run is active and stops the moment it ends.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, Globe, LoaderCircle, Radio, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { Panel } from '@/components/agent-lab/ops/ops-kit'
import { Pill } from '@/components/agent-lab/ops/ops-ui'
import { fmtET } from './security-kit'

const API = '/api/agent-lab/security'

export type ScanEvent = {
  id: number
  project_id: number
  run_id: number | null
  at: string
  kind: string
  phase: string
  title: string
  detail: string
  payload: Record<string, unknown>
}
type EventsReply = { run_id?: number | null; run_state?: string; items?: ScanEvent[] }
export type LiveStatus = 'idle' | 'running' | 'done' | 'failed' | 'stopped'

/** The backend sends Postgres-style timestamps ("2026-12-15 05:55:17.19+00"); make them parseable everywhere. */
export function eventTime(at: string): string {
  const s = at.trim().replace(' ', 'T')
  return /[+-]\d\d$/.test(s) ? s + ':00' : /(Z|[+-]\d\d:\d\d)$/.test(s) ? s : s + 'Z'
}

/** http/https only, with a host. Returns the cleaned address or an error message. */
export function validateSiteUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const value = raw.trim()
  if (!value) return { ok: false, error: 'Enter the site address.' }
  let u: URL
  try {
    u = new URL(value)
  } catch {
    return { ok: false, error: 'Enter a full address that starts with http:// or https://.' }
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: 'The address must start with http:// or https://.' }
  if (!u.hostname) return { ok: false, error: 'The address needs a site name.' }
  return { ok: true, url: value }
}

function withDemo(path: string, demo: string, extra: Record<string, string> = {}) {
  const q = new URLSearchParams(extra)
  if (demo) q.set('demo', '1')
  const s = q.toString()
  return `${API}/${path}${s ? `?${s}` : ''}`
}

const isFinished = (e: ScanEvent) => e.kind === 'run_finished' || e.kind === 'run_failed' || e.kind === 'run_stopped'
const finishedAs = (e: ScanEvent): LiveStatus => (e.kind === 'run_failed' ? 'failed' : e.kind === 'run_stopped' ? 'stopped' : 'done')

function mergeEvents(prev: ScanEvent[], incoming: ScanEvent[]): ScanEvent[] {
  if (!incoming.length) return prev
  const seen = new Set(prev.map((e) => e.id))
  const fresh = incoming.filter((e) => !seen.has(e.id))
  if (!fresh.length) return prev
  return [...prev, ...fresh].sort((a, b) => a.id - b.id)
}

/* ------------------------------------------------------------------------------------------------ Live hook */

export function useLiveRun(id: string, demo: string, onFinished?: () => void) {
  const [events, setEvents] = useState<ScanEvent[]>([])
  const [status, setStatus] = useState<LiveStatus>('idle')
  const [runId, setRunId] = useState<number | null>(null)
  const [mode, setMode] = useState<'live' | 'refreshing' | 'off'>('off')
  const [loaded, setLoaded] = useState(false)
  const [attach, setAttach] = useState(0)
  const lastId = useRef(0)
  const finishedCb = useRef(onFinished)
  finishedCb.current = onFinished

  const apply = useCallback((reply: EventsReply, replace: boolean) => {
    const items = reply.items ?? []
    if (items.length) lastId.current = Math.max(lastId.current, ...items.map((e) => e.id))
    setEvents((prev) => (replace ? mergeEvents([], items) : mergeEvents(prev, items)))
    if (reply.run_id !== undefined) setRunId(reply.run_id)
    const s = reply.run_state
    setStatus(s === 'assessing' ? 'running' : s === 'failed' ? 'failed' : s === 'stopped' ? 'stopped' : s === 'done' ? 'done' : 'idle')
    return s
  }, [])

  const snapshot = useCallback(
    async (replace: boolean) => {
      try {
        const res = await fetch(withDemo(`projects/${id}/events`, demo, { limit: '300' }), { cache: 'no-store' })
        if (!res.ok) return null
        const reply = (await res.json()) as EventsReply
        return apply(reply, replace)
      } catch {
        return null
      }
    },
    [id, demo, apply],
  )

  // Load what was recorded once when the page opens, and again whenever the user's own run starts (attach bumps).
  useEffect(() => {
    let alive = true
    void snapshot(true).finally(() => alive && setLoaded(true))
    return () => {
      alive = false
    }
  }, [snapshot, attach])

  // Follow the run only while it is in progress.
  const running = status === 'running'
  useEffect(() => {
    if (!running) {
      setMode('off')
      return
    }
    let closed = false
    const startedAfter = lastId.current // events up to here belong to earlier runs and must not end this one
    let es: EventSource | null = null
    let poll: ReturnType<typeof setInterval> | null = null

    const stop = () => {
      closed = true
      es?.close()
      es = null
      if (poll) clearInterval(poll)
      poll = null
      setMode('off')
    }
    const finish = (final: LiveStatus) => {
      if (closed) return
      stop()
      setStatus(final)
      finishedCb.current?.()
      // Read the authoritative final state (done or failed) shortly after the last event.
      setTimeout(() => void snapshot(false), 1200)
    }
    const startRefresh = () => {
      if (closed || poll) return
      setMode('refreshing')
      poll = setInterval(async () => {
        try {
          const res = await fetch(withDemo(`projects/${id}/events`, demo, { after_id: String(lastId.current) }), { cache: 'no-store' })
          if (!res.ok) return
          const reply = (await res.json()) as EventsReply
          const s = apply(reply, false)
          if (s !== 'assessing') finish(s === 'failed' ? 'failed' : s === 'stopped' ? 'stopped' : 'done')
        } catch {
          /* keep trying while the run is active */
        }
      }, 2000)
    }

    if (typeof EventSource === 'undefined' || demo) {
      startRefresh()
    } else {
      es = new EventSource(withDemo(`projects/${id}/events/stream`, demo, { after_id: String(lastId.current) }))
      es.onopen = () => !closed && setMode('live')
      es.addEventListener('scan', (m) => {
        try {
          const ev = JSON.parse((m as MessageEvent).data) as ScanEvent
          lastId.current = Math.max(lastId.current, ev.id)
          if (ev.run_id != null) setRunId((cur) => (cur !== ev.run_id ? ev.run_id : cur))
          setEvents((prev) => mergeEvents(prev, [ev]))
          if (ev.id > startedAfter && isFinished(ev)) finish(finishedAs(ev))
        } catch {
          /* ignore a malformed frame */
        }
      })
      es.addEventListener('end', () => finish('done'))
      es.onerror = () => {
        // Stream not available (proxy buffering, network): fall back to refreshing only while the run is active.
        es?.close()
        es = null
        startRefresh()
      }
    }
    return stop
  }, [running, id, demo, snapshot, apply])

  /** Call after the user's own run was started: show the panel and follow the run. */
  const watch = useCallback(() => {
    setStatus('running')
    setAttach((n) => n + 1)
  }, [])

  const runEvents = useMemo(() => {
    const withRun = events.filter((e) => e.run_id != null)
    const current = runId ?? (withRun.length ? withRun[withRun.length - 1].run_id : null)
    return events.filter((e) => e.run_id != null && e.run_id === current)
  }, [events, runId])
  const savedUrl = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      const u = events[i].payload?.url
      if ((events[i].kind === 'target_updated' || events[i].kind === 'run_started') && typeof u === 'string') return u
    }
    return null
  }, [events])

  const refresh = useCallback(() => void snapshot(false), [snapshot])

  return { events: runEvents, status, mode, loaded, watch, refresh, savedUrl }
}

/* ------------------------------------------------------------------------------------------------ Site address */

export function SiteAddress({
  id, demo, project, eventUrl, onSaved,
}: {
  id: string
  demo: string
  project: { target: string; url?: string | null } | null | undefined
  eventUrl: string | null
  onSaved?: () => void
}) {
  // Prefer the address the backend returns; otherwise the last saved one in the run log; otherwise the host it scans.
  const [saved, setSaved] = useState<string | null>(null)
  const current = project ? saved || project.url || eventUrl || (project.target ? `https://${project.target}` : '') : ''
  const [value, setValue] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    if (!dirty) setValue(current)
  }, [current, dirty])

  async function save() {
    const v = validateSiteUrl(value)
    if (!v.ok) return setNote({ tone: 'error', text: v.error })
    setSaving(true)
    setNote(null)
    try {
      const res = await fetch(withDemo(`projects/${id}/target`, demo), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: v.url }),
      })
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string; project?: { url?: string } }
      if (!res.ok) throw new Error(json.error || 'Could not save the address.')
      const next = json.project?.url ?? v.url
      setSaved(next)
      setValue(next)
      setDirty(false)
      setNote({ tone: 'ok', text: json.message || 'Saved. The next run will use this address.' })
      onSaved?.()
    } catch (e) {
      setNote({ tone: 'error', text: e instanceof Error ? e.message : 'Could not save the address.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className="flex w-full min-w-0 flex-col gap-1.5 sm:min-w-[18rem] sm:flex-1"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Globe className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setDirty(true)
              setNote(null)
            }}
            placeholder="https://your-site.com"
            aria-label="Site address to scan"
            aria-invalid={note?.tone === 'error' || undefined}
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            className="pl-8 font-mono text-xs"
          />
        </div>
        <Button type="submit" variant="outline" className="gap-1.5" disabled={saving || !dirty}>
          {saving ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save
        </Button>
      </div>
      {note && (
        <p className={cn('text-xs', note.tone === 'ok' ? 'text-success' : 'text-destructive')} role="status">
          {note.text}
        </p>
      )}
    </form>
  )
}

/* ------------------------------------------------------------------------------------------------ Progress panel */

const PHASE_LABEL: Record<string, string> = {
  setup: 'Setup', start: 'Start', context: 'Context', plan: 'Planning', attack: 'Attack', engine: 'Engine', ingest: 'Verify', critic: 'Critic', recon: 'Recon', surface: 'Surface map', probe: 'Probes', confirm: 'Confirm', done: 'Done',
}
const phaseLabel = (p: string) => PHASE_LABEL[p] ?? (p ? p.charAt(0).toUpperCase() + p.slice(1) : 'Step')

function rowTone(e: ScanEvent): { dot: string; text: string } {
  const k = e.kind
  if (k === 'finding') return { dot: 'bg-destructive', text: 'text-foreground' }
  if (k === 'probe_error' || k === 'run_failed') return { dot: 'bg-destructive', text: 'text-destructive' }
  if (k === 'run_stopped') return { dot: 'bg-warning', text: 'text-foreground' }
  if (k === 'run_finished') return { dot: 'bg-success', text: 'text-foreground' }
  if (k === 'probe_result') {
    const s = e.payload?.status
    const code = typeof s === 'number' ? s : Number((e.detail.match(/\b([1-5]\d\d)\b/) ?? [])[1])
    if (code >= 500 || code === 0) return { dot: 'bg-warning', text: 'text-foreground' }
    return { dot: 'bg-primary', text: 'text-foreground' }
  }
  if (k === 'probe') return { dot: 'bg-primary/50', text: 'text-foreground' }
  return { dot: 'bg-muted-foreground/50', text: 'text-foreground' }
}

export function LiveProgress({ live }: { live: ReturnType<typeof useLiveRun> }) {
  const { events, status, mode, loaded } = live
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  useEffect(() => {
    const el = scroller.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [events.length])

  const phases = useMemo(() => {
    const seen: string[] = []
    for (const e of events) if (e.phase && e.phase !== 'setup' && !seen.includes(e.phase)) seen.push(e.phase)
    return seen
  }, [events])
  const currentPhase = phases[phases.length - 1]

  if (!loaded || (status === 'idle' && !events.length)) return null

  const pill =
    status === 'running' ? <Pill tone="info">Running</Pill> : status === 'failed' ? <Pill tone="danger">Failed</Pill> : status === 'stopped' ? <Pill tone="warning">Stopped</Pill> : <Pill tone="success">Done</Pill>
  const started = events[0]?.at
  const findingCount = events.filter((e) => e.kind === 'finding').length

  return (
    <Panel
      title={
        <span className="inline-flex items-center gap-2">
          {status === 'running' ? <Radio className="size-4 animate-pulse text-primary" aria-hidden /> : status === 'failed' || status === 'stopped' ? <CircleAlert className="size-4 text-destructive" aria-hidden /> : <CheckCircle2 className="size-4 text-success" aria-hidden />}
          {status === 'running' ? 'Live progress' : 'Last run'}
        </span>
      }
      action={
        <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
          {status === 'running' && <span>{mode === 'live' ? 'Live' : mode === 'refreshing' ? 'Refreshing' : 'Connecting\u2026'}</span>}
          {pill}
        </span>
      }
    >
      <div className="flex flex-col gap-3 p-4" data-testid="live-progress" data-status={status}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {currentPhase && (
            <span>
              Phase: <span className="font-medium text-foreground">{phaseLabel(currentPhase)}</span>
            </span>
          )}
          <span>{events.length} {events.length === 1 ? 'step' : 'steps'}</span>
          {findingCount > 0 && <span className="font-medium text-destructive">{findingCount} {findingCount === 1 ? 'finding' : 'findings'} so far</span>}
          {started && <span>Started {fmtET(eventTime(started), false)}</span>}
        </div>
        {phases.length > 0 && (
          <ol className="flex flex-wrap gap-1.5" aria-label="Phases">
            {phases.map((p) => (
              <li
                key={p}
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-xs',
                  p === currentPhase && status === 'running' ? 'border-primary/40 bg-primary/10 font-medium text-primary' : 'border-border text-muted-foreground',
                )}
              >
                {phaseLabel(p)}
              </li>
            ))}
          </ol>
        )}
        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
          }}
          className="max-h-80 overflow-y-auto rounded-md border border-border bg-muted/20"
          role="log"
          aria-live="polite"
          aria-label="Run activity"
        >
          <ol className="divide-y divide-border/60">
            {events.map((e) => {
              const t = rowTone(e)
              return (
                <li key={e.id} className="grid grid-cols-[4.75rem_0.75rem_1fr] gap-3 px-3 py-2">
                  <span className="pt-0.5 text-xs tabular-nums text-muted-foreground">{fmtET(eventTime(e.at), false)}</span>
                  <span className={cn('mt-1.5 size-2.5 rounded-full', t.dot)} aria-hidden />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className={cn('text-sm font-medium', t.text)}>{e.title}</span>
                      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{phaseLabel(e.phase)}</span>
                    </div>
                    {e.detail && <div className="break-words text-xs text-muted-foreground">{e.detail}</div>}
                  </div>
                </li>
              )
            })}
            {status === 'running' && (
              <li className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Waiting for the next step…
              </li>
            )}
          </ol>
        </div>
      </div>
    </Panel>
  )
}
