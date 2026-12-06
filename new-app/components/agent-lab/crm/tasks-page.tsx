'use client'

import { useMemo, useState } from 'react'
import { CheckCircle2, CheckSquare, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useCrm } from '@/lib/customers/client'
import type { Task } from '@/lib/customers/types'
import { NewTaskDrawer } from './forms'
import { TaskRow } from './task-row'
import { CrmFrame, Empty, ErrorLine, RowsSkeleton, Segmented } from './ui'

type Who = 'all' | 'owner' | 'agent'

function endOfToday() {
  const d = new Date()
  d.setHours(23, 59, 59, 999)
  return d.getTime()
}

export function TasksPage() {
  const [who, setWho] = useState<Who>('all')
  const [showDone, setShowDone] = useState(false)
  const [when, setWhen] = useState<'all' | 'overdue' | 'today' | 'upcoming'>('all')
  const [open, setOpen] = useState(false)
  const { data, error, loading, reload } = useCrm<{ items: Task[] }>(`tasks?filter=${showDone ? 'all' : 'open'}`, ['task', 'contact', 'deal'])

  const groups = useMemo(() => {
    const eod = endOfToday()
    const sod = eod - 86_400_000 + 1
    const items = (data?.items ?? []).filter((t) => who === 'all' || t.assignee === who)
    const g = { overdue: [] as Task[], today: [] as Task[], upcoming: [] as Task[], someday: [] as Task[], done: [] as Task[] }
    for (const t of items) {
      if (t.done_at) g.done.push(t)
      else if (!t.due_at) g.someday.push(t)
      else {
        const at = new Date(t.due_at).getTime()
        if (at < sod) g.overdue.push(t)
        else if (at <= eod) g.today.push(t)
        else g.upcoming.push(t)
      }
    }
    g.done.sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''))
    return g
  }, [data, who])
  const openCount = groups.overdue.length + groups.today.length + groups.upcoming.length + groups.someday.length

  return (
    <CrmFrame
      title="Tasks"
      subtitle="Follow-ups for you and your agent, in the order they're due."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus className="size-4" />
          New task
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-3 pb-2">
        <Segmented
          label="Assigned to"
          value={who}
          onChange={setWho}
          options={[
            { value: 'all', label: 'Everyone' },
            { value: 'owner', label: 'Me' },
            { value: 'agent', label: 'My agent' },
          ]}
        />
        <Segmented
          label="Due"
          value={when}
          onChange={setWhen}
          options={[
            { value: 'all', label: 'Any time' },
            { value: 'overdue', label: 'Overdue', count: groups.overdue.length },
            { value: 'today', label: 'Today', count: groups.today.length },
            { value: 'upcoming', label: 'Upcoming', count: groups.upcoming.length },
          ]}
        />
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-[13px] text-muted-foreground">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="size-3.5 accent-primary" />
          Show completed
        </label>
      </div>
      {error ? <ErrorLine message={error} onRetry={reload} /> : null}
      {loading && !data ? (
        <RowsSkeleton rows={5} />
      ) : openCount === 0 && !groups.done.length ? (
        <Empty
          icon={CheckSquare}
          title={who === 'agent' ? 'Nothing assigned to your agent' : 'You\u2019re all caught up'}
          body="Add a follow-up here or from any contact. Give one to your agent and it will handle it, like texting a lead back tomorrow at 9."
          action={
            <Button variant="outline" onClick={() => setOpen(true)}>
              <Plus className="size-4" />
              Add a task
            </Button>
          }
        />
      ) : (
        <div className="max-w-[860px]">
          {openCount === 0 ? (
            <p className="flex items-center gap-2 py-6 text-[14px] text-muted-foreground">
              <CheckCircle2 className="size-4 text-success" />
              Nothing open. Nice work.
            </p>
          ) : null}
          {when === 'all' || when === 'overdue' ? <Group title="Overdue" tone="text-destructive" items={groups.overdue} /> : null}
          {when === 'all' || when === 'today' ? <Group title="Today" items={groups.today} /> : null}
          {when === 'all' || when === 'upcoming' ? <Group title="Upcoming" items={groups.upcoming} /> : null}
          {when === 'all' ? <Group title="No due date" items={groups.someday} /> : null}
          {showDone && when === 'all' ? <Group title="Completed" items={groups.done} /> : null}
        </div>
      )}
      <NewTaskDrawer open={open} onClose={() => setOpen(false)} />
    </CrmFrame>
  )
}

function Group({ title, items, tone }: { title: string; items: Task[]; tone?: string }) {
  if (!items.length) return null
  return (
    <section className="mt-6 first:mt-2">
      <h2 className={`flex items-baseline gap-2 border-b border-border pb-2 text-section-title font-semibold ${tone ?? 'text-foreground'}`}>
        {title}
        <span className="text-[12px] font-normal tabular-nums text-muted-foreground">{items.length}</span>
      </h2>
      <div className="divide-y divide-border">
        {items.map((t) => (
          <TaskRow key={t.id} task={t} />
        ))}
      </div>
    </section>
  )
}
