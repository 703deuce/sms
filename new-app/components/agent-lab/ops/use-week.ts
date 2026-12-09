'use client'

import { useMemo } from 'react'
import { gbUrl } from './gb14'
import { dayKey, lastDays } from './ops-kit'
import { usePolled } from './use-ops-data'

export type CalItem = {
  at: number
  end?: number | null
  title: string
  kind: 'upcoming' | 'completed' | 'failed' | 'warning' | 'stopped' | string
  source?: string | null
  channel?: string | null
  agent_id?: string | null
  responsibility_id?: string | null
  run_id?: string | null
}

export type WeekStats = {
  days: { key: string; label: string }[]
  done: number[]
  warning: number[]
  failed: number[]
  totals: { done: number; warning: number; failed: number; all: number }
}

/**
 * Last 7 days of work from GET /gb14/calendar (one-time tasks included), counted per local day.
 * `keep` scopes the counts (Dec 9 follow-up: "Handled without you" and the Responsibilities week counts counted every
 * agent's work under every agent). Pass the page's ownership test, e.g. calItemOwned with the agent scope.
 */
export function useWeekStats(keep?: (i: CalItem) => boolean): { stats: WeekStats | null; items: CalItem[] | null; loading: boolean } {
  const from = useMemo(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - 6)
    return Math.floor(d.getTime() / 1000)
  }, [])
  const q = usePolled<{ items: CalItem[] }>(gbUrl(`calendar?from=${from}&to=${from + 8 * 86400}&tasks=1`), 60_000)
  const scoped = q.data?.items ? (keep ? q.data.items.filter(keep) : q.data.items) : null
  const stats = (() => {
    if (!scoped) return null
    const days = lastDays(7)
    const idx = new Map(days.map((d, i) => [d.key, i]))
    const done = days.map(() => 0)
    const warning = days.map(() => 0)
    const failed = days.map(() => 0)
    for (const it of scoped) {
      if (it.channel === 'phone') continue // call follow-ups are counted on the Calls page, not as tasks
      const i = idx.get(dayKey(new Date(it.at * 1000)))
      if (i === undefined) continue
      if (it.kind === 'completed') done[i]++
      else if (it.kind === 'warning') warning[i]++
      else if (it.kind === 'failed') failed[i]++
    }
    const sum = (a: number[]) => a.reduce((s, x) => s + x, 0)
    const t = { done: sum(done), warning: sum(warning), failed: sum(failed), all: 0 }
    t.all = t.done + t.warning + t.failed
    return { days, done, warning, failed, totals: t } as WeekStats
  })()
  return { stats, items: scoped ? scoped.filter((i) => i.channel !== 'phone') : null, loading: q.loading }
}

export type GbOverview = {
  agent?: { online?: boolean; connected_apps?: number }
  needs_you_count?: number
  completed_this_week?: number
  responsibilities_count?: number
  responsibilities_total?: number
}

export function useGbOverview() {
  return usePolled<GbOverview>(gbUrl('overview'), 30_000)
}

export type RunFlags = {
  /** Runs the server marks as video or test work. */
  hiddenRuns: Set<string>
  hiddenConversations: Set<string>
  hiddenRoutines: Set<string>
  runAgent: Map<string, string>
  routineAgent: Map<string, string>
  /** Chat (conversation) -> agent, from the runs that carry both. Used for items that only name a chat. */
  convAgent: Map<string, string>
  ready: boolean
}

type FlagsDoc = {
  runs?: { id: string; conversation_id?: string | null; hidden?: boolean; agent_id?: string | null }[]
  routines?: { id: string; hidden?: boolean; agent_id?: string | null }[]
}

/** Which runs and responsibilities to hide (video or test work) and which agent owns each, from GET /gb14/run-flags. */
export function useRunFlags(): RunFlags {
  const q = usePolled<FlagsDoc>(gbUrl('run-flags'), 60_000)
  return useMemo<RunFlags>(() => {
    const hiddenRuns = new Set<string>()
    const hiddenConversations = new Set<string>()
    const hiddenRoutines = new Set<string>()
    const runAgent = new Map<string, string>()
    const routineAgent = new Map<string, string>()
    const convAgent = new Map<string, string>()
    for (const r of q.data?.runs ?? []) {
      if (r.agent_id && r.conversation_id) convAgent.set(r.conversation_id, r.agent_id)
      if (r.hidden) {
        hiddenRuns.add(r.id)
        if (r.conversation_id) hiddenConversations.add(r.conversation_id)
      }
      if (r.agent_id) runAgent.set(r.id, r.agent_id)
    }
    for (const r of q.data?.routines ?? []) {
      if (r.hidden) hiddenRoutines.add(r.id)
      if (r.agent_id) routineAgent.set(r.id, r.agent_id)
    }
    return { hiddenRuns, hiddenConversations, hiddenRoutines, runAgent, routineAgent, convAgent, ready: !!q.data }
  }, [q.data])
}

/**
 * The one ownership rule for a calendar/work item (U37-02): hidden video/test work is left out, and the owner is the
 * item's own agent_id, else its run's or responsibility's agent; work with no recorded owner is the default agent's.
 */
export function calItemOwned(i: CalItem, flags: RunFlags, agentId: string | null, defaultId: string | null): boolean {
  if (i.run_id && flags.hiddenRuns.has(i.run_id)) return false
  if (i.responsibility_id && flags.hiddenRoutines.has(i.responsibility_id)) return false
  if (!agentId) return true
  const owner = i.agent_id || (i.run_id ? flags.runAgent.get(i.run_id) : undefined) || (i.responsibility_id ? flags.routineAgent.get(i.responsibility_id) : undefined)
  return (owner || defaultId) === agentId
}
