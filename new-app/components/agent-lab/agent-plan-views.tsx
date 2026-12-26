'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, CalendarClock, CheckCircle2, Clock, ListChecks, Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { loadAgentSchedule, type ScheduleAutomation, type ScheduleRoutine } from '@/lib/agent-lab/schedule'
import { formatActivityTime } from '@/lib/agent-lab/activity-time'
import { subscribeAgentsEvents } from '@/lib/agent-lab-agents-events'
import { LIVE_ACTIVITY } from '@/components/agent-lab/ops/use-ops-data'
import type { DockTaskEntry } from '@/components/agent-lab/agent-workspace-dock'

export function AllTasksView({ tasks, agentName }: { tasks: DockTaskEntry[]; agentName: string }) {
  const [filter, setFilter] = useState<'all' | 'open' | 'done'>('all')
  const shown = tasks.filter((t) => filter === 'all' || (filter === 'done' ? t.status === 'done' : t.status !== 'done'))
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="dock-all-tasks">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <div>
          <p className="text-xs font-semibold text-foreground">All tasks</p>
          <p className="text-[10.5px] text-muted-foreground">{tasks.length} in this conversation</p>
        </div>
        <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
          <TabsList className="h-7 max-md:h-11">
            <TabsTrigger value="all" className="px-2 text-[11px]">All</TabsTrigger>
            <TabsTrigger value="open" className="px-2 text-[11px]">Open</TabsTrigger>
            <TabsTrigger value="done" className="px-2 text-[11px]">Done</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        {shown.length ? (
          <ul className="space-y-1.5 p-3">
            {shown.map((t) => (
              <li key={t.id} className="flex items-start gap-2 rounded-lg border border-border/80 bg-card p-2.5">
                {t.status === 'done' ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" /> : <Clock className="mt-0.5 size-3.5 shrink-0 text-blue-600" />}
                <span className="min-w-0 flex-1 break-words text-xs text-foreground">{t.title}</span>
                <Badge variant="secondary" className="shrink-0 text-[10px] capitalize">{t.status}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center px-4 py-10 text-center">
            <ListChecks className="mb-2 size-5 text-muted-foreground" />
            <p className="text-xs font-medium text-foreground">{tasks.length ? 'No tasks match this filter' : 'No tasks yet'}</p>
            <p className="mt-1 max-w-xs text-[11px] text-muted-foreground">Ask {agentName} to start something, and every step and background task will appear here.</p>
          </div>
        )}
      </ScrollArea>
    </div>
  )
}

export function ScheduleView({ agentId, agentName, onManage }: { agentId?: string | null; agentName: string; onManage?: () => void }) {
  const [state, setState] = useState<{ loading: boolean; failed: boolean; responsibilities: ScheduleRoutine[]; automations: ScheduleAutomation[] }>({
    loading: true, failed: false, responsibilities: [], automations: [],
  })
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!agentId) {
      setState({ loading: false, failed: false, responsibilities: [], automations: [] })
      return
    }
    const ac = new AbortController()
    let seq = 0
    const load = () => {
      const mine = ++seq
      void loadAgentSchedule(agentId, ac.signal).then((d) => {
        if (!ac.signal.aborted && mine === seq) setState({ loading: false, ...d })
      })
    }
    setState((s) => ({ ...s, loading: true }))
    load()
    const off = subscribeAgentsEvents(load)
    window.addEventListener(LIVE_ACTIVITY, load)
    return () => {
      ac.abort()
      off()
      window.removeEventListener(LIVE_ACTIVITY, load)
    }
  }, [agentId, retry])

  const calendar = agentId ? '/app/agent-lab/agent-calendar?agent=' + encodeURIComponent(agentId) : '/app/agent-lab/agent-calendar'
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="dock-schedule">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground">Schedule</p>
          <p className="truncate text-[10.5px] text-muted-foreground">Recurring work for {agentName}</p>
        </div>
        {onManage ? (
          <Button size="xs" variant="outline" onClick={onManage} className="max-md:h-11">
            <Plus className="size-3" /> New schedule
          </Button>
        ) : null}
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-3 p-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" render={<Link href={calendar} />} className="max-md:h-11">
              <CalendarClock className="size-3.5" /> Open agent calendar <ArrowUpRight className="size-3" />
            </Button>
          </div>
          {state.loading ? <p className="text-xs text-muted-foreground">Loading scheduled work…</p> : null}
          {!state.loading && state.failed ? (
            <div className="rounded-lg border border-border p-3 text-xs text-muted-foreground" role="alert">
              Some scheduled work could not be loaded.
              <Button size="xs" variant="link" onClick={() => setRetry((n) => n + 1)}>Try again</Button>
            </div>
          ) : null}
          {!state.loading ? (
            <>
              <section className="space-y-1.5">
                <p className="text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">Routines</p>
                {state.responsibilities.length ? state.responsibilities.map((r) => {
                  const next = r.next_run ? formatActivityTime(r.next_run) : ''
                  return (
                    <div key={r.id} className="flex items-start gap-2 rounded-lg border border-border/80 bg-card p-2.5">
                      <CalendarClock className="mt-0.5 size-3.5 shrink-0 text-blue-600" />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-xs font-medium text-foreground">{r.title || r.name || 'Scheduled routine'}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{r.schedule || r.cron || 'Recurring'}{next ? ' · Next: ' + next : ''}</p>
                      </div>
                      {r.paused ? <Badge variant="secondary" className="text-[10px]">Paused</Badge> : null}
                    </div>
                  )
                }) : <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">No routines scheduled yet.</p>}
              </section>
              <section className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">Automations</p>
                  <Link href="/app/agent-lab/automations" className="text-[11px] font-medium text-primary hover:underline">Manage</Link>
                </div>
                {state.automations.length ? state.automations.map((a) => (
                  <div key={a.id} className="flex items-start gap-2 rounded-lg border border-border/80 bg-card p-2.5">
                    <Clock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-xs font-medium text-foreground">{a.name || 'Automation'}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{a.schedule || a.trigger_type || 'Trigger'}</p>
                    </div>
                    <Badge variant="secondary" className="text-[10px]">{a.enabled === false ? 'Paused' : 'Active'}</Badge>
                  </div>
                )) : <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">No automations yet.</p>}
              </section>
            </>
          ) : null}
        </div>
      </ScrollArea>
    </div>
  )
}
