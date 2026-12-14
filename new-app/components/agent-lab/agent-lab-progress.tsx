'use client'
/**
 * Customer progress UI (ui-lessons, Dec 2 2026). One status line that overwrites itself, a short plan above it, and a
 * "What I did" summary once the answer is in. Never tool calls, never a growing list. Admin can switch the detailed view on.
 * The data comes from lib/agent-lab/progress.ts (plain labels made on the server from the engine's tool events).
 */
import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronRight, Circle, Loader2, Sparkles, Terminal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { deriveProgress, fmtClock, type PlanStep, type ProgressItem } from '@/lib/agent-lab/progress'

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
}) {
  const p = useMemo(() => deriveProgress(items, live, { needsYou }), [items, live, needsYou])
  const now = useNow(live)
  if (!live && !backgroundActive) return null
  const line = lineOverride || p.line || (backgroundActive ? 'Working in the background' : 'Thinking about your request')
  const secs = p.startedAt ? Math.max(0, now - p.startedAt) : 0
  const win = planWindow(p.plan)
  return (
    <div className="shrink-0 border-t border-border bg-background px-3 py-2 sm:px-4" data-testid="progress-dock" aria-live="polite">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-1.5">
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
        <div className="flex items-center gap-2 px-2 text-sm text-foreground" data-testid="status-line">
          {p.waiting ? <Circle className="size-3.5 shrink-0 text-warning" /> : <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />}
          {/* key = the words, so each new line fades in over the old one: one line that overwrites itself */}
          <span key={line} className="min-w-0 flex-1 truncate animate-in fade-in duration-300">{line}…</span>
          {/* The running clock: the step count and how long this turn has been going — "6 steps · 3:12", from the turn's first message.
              Always shown while live (even at 0 steps, while the agent is still getting ready), so the count never silently vanishes. */}
          {live && p.startedAt ? (
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground" data-testid="elapsed">
              {p.steps} step{p.steps === 1 ? '' : 's'} · {fmtClock(secs)}
            </span>
          ) : null}
        </div>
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
    </div>
  )
}

/** "What I did": a short plain-English summary under a finished answer. Closed by default. */
export function TurnSummary({ lines, onMakeReusable }: { lines: string[]; onMakeReusable?: () => void }) {
  const [open, setOpen] = useState(false)
  if (!lines.length) return null
  return (
    <div className="max-w-full text-xs text-muted-foreground md:ml-9 md:max-w-[80%]" data-testid="turn-summary">
      <button type="button" className="flex items-center gap-1 hover:text-foreground" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <ChevronRight className={cn('size-3 transition-transform', open && 'rotate-90')} /> What I did
      </button>
      {open ? (
        <ul className="mt-1 flex flex-col gap-0.5 border-l border-border pl-3">
          {lines.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      ) : null}
      {onMakeReusable ? (
        <button type="button" className="mt-1.5 flex items-center gap-1 hover:text-foreground" onClick={onMakeReusable} title="Ask the agent to save this job as a skill it can run again">
          <Sparkles className="size-3" /> Turn this into a reusable skill
        </button>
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
