'use client'
/**
 * Customer progress UI (ui-lessons, Dec 2 2026). One status line that overwrites itself, a short plan above it, and a
 * "What I did" summary once the answer is in. Never tool calls, never a growing list. Admin can switch the detailed view on.
 * The data comes from lib/agent-lab/progress.ts (plain labels made on the server from the engine's tool events).
 */
import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronRight, Circle, Loader2, Sparkles, Square, Terminal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { deriveProgress, fmtClock, narrationLine, parseEventTime, type PlanStep, type ProgressItem } from '@/lib/agent-lab/progress'
import { AgentAvatar } from '@/components/agent-lab/team/agent-avatar'

const ADMIN_KEY = 'agentlab.admin'

/**
 * Admin detail switch. Admin opens the chat once with ?admin=1 (remembered in this browser; ?admin=0 forgets it). Real admin
 * identity comes with the login work that is out of scope for now; until then this only switches the page's own view of its own run.
 */
export function useAdminDetail(): { isAdmin: boolean; detail: boolean; setDetail: (v: boolean) => void } {
  const [isAdmin, setIsAdmin] = useState(false)
  const [detail, setDetailState] = useState(true)
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('admin')
      if (q === '1') window.localStorage.setItem(ADMIN_KEY, '1')
      if (q === '0') window.localStorage.removeItem(ADMIN_KEY)
      setIsAdmin(window.localStorage.getItem(ADMIN_KEY) === '1')
      setDetailState(window.localStorage.getItem(`${ADMIN_KEY}.detail`) !== '0')
    } catch {
      /* storage blocked: customer view */
    }
  }, [])
  const setDetail = (v: boolean) => {
    setDetailState(v)
    try {
      window.localStorage.setItem(`${ADMIN_KEY}.detail`, v ? '1' : '0')
    } catch {
      /* ignore */
    }
  }
  return { isAdmin, detail, setDetail }
}

export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [active])
  return now
}

/** Short elapsed time beside the live status words: "12s", "2m", "1h 5m". */
export function fmtElapsedShort(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

/**
 * Top-header working subtitle (John, Dec 18 2026): a compact 2-3 word live phrase, e.g. "Searching the web".
 * Generic openers ("Getting started…", "Working on it") read as plain "is working".
 */
export function shortWorkingSubtitle(line: string | null | undefined): string {
  const raw = (line ?? '').split('…').join(' ').trim()
  if (!raw) return 'is working'
  const words = raw.split(' ').filter(Boolean)
  const first = (words[0] ?? '').toLowerCase()
  if (first === 'getting' || first === 'starting' || first === 'working' || first === 'thinking') return 'is working'
  const take = words.slice(0, 3).map((w, i, arr) => (i === arr.length - 1 ? w.replace(/[,.;:]+$/, '') : w))
  // drop a dangling connector at the end ("Searching the web for" -> "Searching the web")
  while (take.length > 1 && ['for', 'the', 'a', 'an', 'to', 'of', 'on', 'in', 'at', 'and', 'with', 'your'].includes(take[take.length - 1].toLowerCase())) take.pop()
  return take.join(' ') || 'is working'
}

const PLAN_ROWS = 5

/** Up to five plan rows around the current one; the rest fold into "+N more" / "N done". */
function planWindow(plan: PlanStep[]): { rows: PlanStep[]; before: number; after: number } {
  if (plan.length <= PLAN_ROWS) return { rows: plan, before: 0, after: 0 }
  const at = Math.max(0, plan.findIndex((p) => p.status === 'active'))
  const from = Math.min(Math.max(0, at - 1), plan.length - PLAN_ROWS)
  return { rows: plan.slice(from, from + PLAN_ROWS), before: from, after: plan.length - from - PLAN_ROWS }
}

function PlanRow({ step }: { step: PlanStep }) {
  return (
    <li
      className={cn(
        'flex items-start gap-2 rounded-md px-2 py-0.5 text-xs leading-snug transition-colors',
        step.status === 'active' && 'bg-primary/10 font-medium text-foreground',
        step.status === 'done' && 'text-muted-foreground',
        step.status === 'pending' && 'text-muted-foreground/80',
      )}
      data-plan-status={step.status}
    >
      <span className="mt-[3px] shrink-0">
        {step.status === 'done' ? (
          <Check className="size-3 text-primary" aria-label="Done" />
        ) : step.status === 'active' ? (
          <Loader2 className="size-3 animate-spin text-primary" aria-label="Working on this now" />
        ) : (
          <Circle className="size-3" aria-label="Not started yet" />
        )}
      </span>
      <span className="min-w-0">{step.text}</span>
    </li>
  )
}

/**
 * Plain-language activity history for the current turn (COS-156, Dec 18 2026): the agent's own step labels and short
 * narration lines, in order, with repeats folded. Only the plain `label` is used, never the raw `detail`.
 */
export function activityHistory(items: ProgressItem[]): string[] {
  let start = 0
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].type === 'message' && items[i].role === 'user' && !items[i].systemNote) { start = i; break }
  }
  const out: string[] = []
  const push = (t: string) => {
    const v = t.replace(/\s+/g, ' ').trim()
    if (v && out[out.length - 1] !== v) out.push(v)
  }
  for (const it of items.slice(start)) {
    if (it.step) {
      if (!it.step.quiet && it.step.label) push(it.step.label)
    } else if (it.type === 'message' && it.role === 'agent' && it.text) {
      const n = narrationLine(it.text)
      if (n) push(n)
    }
  }
  return out.slice(-40)
}

/**
 * Pinned above the message box while the agent works: the plan (when it made one) and ONE status line. It is a fixed spot, so thirty
 * tool calls mean one line changing thirty times, not thirty rows. It disappears when the answer arrives.
 */
export function ProgressDock({
  items,
  live,
  backgroundActive = false,
  needsYou = false,
  need = null,
  stats = false,
  line: lineOverride = null,
  freshSince = null,
  agent = null,
  workerLine = null,
  workerStartedAt = null,
  onStopWorker,
  stoppingWorker = false,
}: {
  items: ProgressItem[]
  live: boolean
  backgroundActive?: boolean
  needsYou?: boolean
  /** The agent's own sentence for what it needs from the user, shown under the waiting line (the needs-you card's mirror). */
  need?: string | null
  /** LC11: a platform status that replaces the derived line (e.g. "Checking your website" while the finish check runs). */
  line?: string | null
  /** Admin detail: show counts of calls by kind. Never for customers. */
  stats?: boolean
  /**
   * COS-156 follow-up: when the customer just sent a message (ms), until that message shows up in the thread the status
   * still belongs to the previous turn. Show a clean opener timed from the send instead of the old turn's line and clock.
   */
  freshSince?: number | null
  /** The active agent, so the status line shows its own Tovo Cube colorway. */
  agent?: { id?: string | null; name?: string | null; avatar?: string | null; color?: string | null; is_default?: boolean } | null
  /** Live plain-English label from an active non-blocking background worker. */
  workerLine?: string | null
  /** Epoch ms when the active background worker started (drives live elapsed timer). */
  workerStartedAt?: number | null
  /** Instant 1-click stop handler for an active background worker. */
  onStopWorker?: () => void
  /** True while a worker abort request is in flight. */
  stoppingWorker?: boolean
}) {
  const derived = useMemo(() => deriveProgress(items, live, { needsYou }), [items, live, needsYou])
  const awaitingNewTurn = useMemo(() => {
    if (!freshSince) return false
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]
      if (it.type === 'message' && it.role === 'user' && !it.systemNote) {
        if (it.pending) return false
        const at = parseEventTime(it.ts)
        return at == null ? false : at < freshSince - 5000
      }
    }
    return true
  }, [items, freshSince])
  const p = useMemo(
    () => (awaitingNewTurn ? { ...derived, line: 'Starting on your request', plan: [], planStep: 0, steps: 0, startedAt: freshSince, waiting: false } : derived),
    [derived, awaitingNewTurn, freshSince],
  )
  const workerActive = Boolean(workerLine)
  const now = useNow(live || workerActive)
  const [historyOpen, setHistoryOpen] = useState(false)
  const history = useMemo(() => (historyOpen && !awaitingNewTurn ? activityHistory(items) : []), [items, historyOpen, awaitingNewTurn])
  if (!live && !backgroundActive && !workerActive) return null
  const line = lineOverride || (live ? p.line : workerLine) || workerLine || p.line || (backgroundActive ? 'Working in the background' : 'Getting started')
  const shownLine = awaitingNewTurn && !lineOverride ? 'Getting started' : line
  const clockFrom = (live ? (p.startedAt ?? freshSince) : (workerStartedAt ?? p.startedAt)) ?? workerStartedAt ?? freshSince ?? null
  const secs = clockFrom ? Math.max(0, now - clockFrom) : 0
  const win = planWindow(p.plan)
  return (
    <div className="shrink-0 bg-background px-2 pt-1.5 sm:px-4" data-testid="progress-dock" aria-live="polite">
      <div className="mx-auto flex w-full max-w-5xl flex-col">
        {/* Grok-Bot-style single status line (John, Dec 18 2026): animated mini Tovo Cube + plain words with a live shimmer + elapsed timer. */}
        <div className="flex min-w-0 items-center gap-2 px-1.5 py-1 text-[13px] leading-5 text-muted-foreground md:ml-9" data-testid="status-line">
          {p.waiting ? (
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-warning/15"><Circle className="size-2.5 text-warning" /></span>
          ) : agent ? (
            <AgentAvatar avatar={agent.avatar} name={agent.name ?? 'Agent'} color={agent.color} agentId={agent.id} isDefault={agent.is_default} working className="size-5" />
          ) : (
            <AgentAvatar name="Agent" working className="size-5" />
          )}
          <span className="flex min-w-0 items-baseline gap-1.5">
            {/* key = the words, so each new line fades in over the old one: one line that overwrites itself */}
            <span
              key={shownLine}
              className={cn('min-w-0 truncate font-medium tracking-[-0.005em] animate-in fade-in duration-300', !p.waiting && 'live-status-shimmer')}
              data-testid="status-text"
            >
              {shownLine}
            </span>
            {(live || workerActive) && clockFrom ? (
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground/80" data-testid="elapsed">
                · {fmtElapsedShort(secs)}
              </span>
            ) : null}
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {onStopWorker ? (
              <button
                type="button"
                disabled={stoppingWorker}
                onClick={onStopWorker}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-[#dbe4ef] bg-card px-2.5 text-[11px] font-medium text-muted-foreground transition hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive disabled:opacity-50 dark:border-border"
                aria-label="Stop background worker"
                title="Stop background worker immediately"
                data-testid="worker-status-stop"
              >
                {stoppingWorker ? <Loader2 className="size-3 animate-spin" /> : <Square className="size-2.5 fill-current" />}
                <span>Stop</span>
              </button>
            ) : null}
            <button
              type="button"
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground/70 transition hover:bg-primary/10 hover:text-foreground max-md:size-9"
            aria-expanded={historyOpen}
            aria-label={historyOpen ? 'Hide activity history' : 'Show activity history'}
            title={historyOpen ? 'Hide activity history' : 'Show activity history'}
            data-testid="progress-history-toggle"
            onClick={() => setHistoryOpen((v) => !v)}
          >
              <ChevronRight className={cn('size-3.5 transition-transform', historyOpen && 'rotate-90')} />
            </button>
          </div>
        </div>
        {historyOpen ? (
          <div className="mx-1.5 mb-1.5 flex flex-col gap-1.5 rounded-2xl border border-[#dbe4ef] bg-gradient-to-b from-[#f7faff] to-card px-2 py-2 shadow-[0_1px_2px_rgba(11,31,51,0.03),0_8px_24px_-18px_rgba(15,63,196,0.35)] md:ml-9 dark:border-border dark:from-card" data-testid="progress-history-panel">
            {p.plan.length ? (
              <div className="flex flex-col gap-0.5">
                <div className="flex items-baseline justify-between px-2 text-[11px] font-medium text-muted-foreground">
                  <span>Plan</span>
                  <span data-testid="plan-count">
                    {p.plan.filter((s) => s.status === 'done').length}/{p.plan.length} done
                    {p.planStep ? <> · Step {p.planStep} of {p.plan.length}</> : null}
                  </span>
                </div>
                <ul className="flex flex-col">
                  {win.before ? <li className="px-2 py-0.5 text-[11px] text-muted-foreground">{win.before} earlier step{win.before === 1 ? '' : 's'} done</li> : null}
                  {win.rows.map((s, i) => <PlanRow key={`${win.before + i}-${s.text}`} step={s} />)}
                  {win.after ? <li className="px-2 py-0.5 text-[11px] text-muted-foreground">+{win.after} more</li> : null}
                </ul>
              </div>
            ) : null}
            <ol className="mx-2 flex max-h-40 flex-col gap-1 overflow-y-auto rounded-xl border border-[#e1e8f0] bg-card/80 px-3 py-2 text-xs text-muted-foreground dark:border-border" data-testid="progress-history" aria-live="off">
              {history.length ? history.map((h, i) => (
                <li key={`${i}-${h}`} className="flex items-start gap-2">
                  {i === history.length - 1 && !p.waiting ? <Loader2 className="mt-[3px] size-3 shrink-0 animate-spin text-primary" /> : <Check className="mt-[3px] size-3 shrink-0 text-primary/70" />}
                  <span className="min-w-0">{h}</span>
                </li>
              )) : <li>Getting started…</li>}
            </ol>
            {needsYou && need ? <p className="px-2 text-xs leading-snug text-muted-foreground">{need}</p> : null}
            <p className="px-2 text-[11px] text-muted-foreground">
              You can add to this while it works. To cancel, just type <span className="font-medium">stop</span>.
            </p>
            {stats ? (
              <p className="px-2 font-mono text-[10px] text-muted-foreground" data-testid="admin-stats">
                Admin · {p.steps} step{p.steps === 1 ? '' : 's'}
                {p.failed ? ` (${p.failed} failed)` : ''}
                {Object.entries(p.byKind).map(([k, n]) => ` · ${k} ${n}`).join('')}
              </p>
            ) : null}
          </div>
        ) : needsYou && need ? (
          <p className="px-1.5 pb-1 text-xs leading-snug text-muted-foreground md:ml-9">{need}</p>
        ) : null}
      </div>
    </div>
  )
}

export function TurnSummary({ lines, onMakeReusable }: { lines: string[]; onMakeReusable?: () => void }) {
  const [open, setOpen] = useState(false)
  if (!lines.length) return null
  return (
    <div className="-mt-2 flex max-w-full flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground/90 md:ml-9 md:max-w-[80%]" data-testid="turn-summary">
      <Button variant="ghost" type="button" className="flex h-auto items-center gap-1 rounded-none border-0 bg-transparent p-0 text-xs font-normal text-muted-foreground/90 shadow-none hover:bg-transparent hover:text-foreground" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <ChevronRight className={cn('size-3 transition-transform', open && 'rotate-90')} /> What I did
      </Button>
      {open ? (
        <ul className="mt-1 flex basis-full flex-col gap-0.5 border-l border-border pl-3">
          {lines.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      ) : null}
      {onMakeReusable ? (
        <Button variant="ghost" type="button" className="flex h-auto items-center gap-1 rounded-none border-0 bg-transparent p-0 text-xs font-normal text-muted-foreground/90 shadow-none transition-colors hover:bg-transparent hover:text-foreground" onClick={onMakeReusable} title="Ask the agent to save this job as a skill it can run again">
          <Sparkles className="size-3" /> Turn this into a reusable skill
        </Button>
      ) : null}
    </div>
  )
}

export function DetailToggle({ detail, onChange }: { detail: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      className={cn('flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs', detail ? 'bg-primary/10 text-foreground' : 'text-muted-foreground')}
      title="Admin only: show every step the agent took"
      onClick={() => onChange(!detail)}
    >
      <Terminal className="size-3" /> Details
    </button>
  )
}
