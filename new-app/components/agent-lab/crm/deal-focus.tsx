'use client'

import { AlarmClock, ArrowRight, StickyNote } from 'lucide-react'
import { dueLabel, fullTime } from '@/lib/customers/format'
import type { Task } from '@/lib/customers/types'
import { cn } from '@/lib/utils'

type FocusNote = { id: string; body: string; author: string; created_at: string }

/** "Due tomorrow" / "overdue" / "Fri, Dec 12" for a next-activity line, from the shared dueLabel. */
export function dueWording(dueAt: string | null | undefined): { text: string; overdue: boolean } {
  const d = dueLabel(dueAt)
  switch (d.tone) {
    case 'overdue':
      return { text: d.text.replace(/^Overdue since /, 'overdue · '), overdue: true }
    case 'today':
      return { text: 'due today', overdue: false }
    case 'soon':
      return { text: 'due tomorrow', overdue: false }
    case 'later':
      return { text: `due ${d.text}`, overdue: false }
    default:
      return { text: 'no date set', overdue: false }
  }
}

/**
 * Fix 1 of the CRM competitor study: the deal record opens by answering "what now?" —
 * overdue work in words first, then the next booked step, then the latest note pinned.
 * Shared by the board quick-peek drawer and the full deal record page.
 */
export function DealFocus({ tasks, notes }: { tasks: Task[]; notes: FocusNote[] }) {
  const open = tasks.filter((t) => !t.done_at)
  const overdue = open.filter((t) => dueLabel(t.due_at).tone === 'overdue')
  const next = open
    .filter((t) => dueLabel(t.due_at).tone !== 'overdue')
    .sort((a, b) => ((a.due_at ?? '9999') < (b.due_at ?? '9999') ? -1 : 1))[0] ?? null
  const latestNote = notes[0] ?? null

  return (
    <section aria-label="What needs attention" className="rounded-xl border border-border bg-gradient-to-br from-primary/[0.05] via-transparent to-chart-2/[0.05] px-4 py-3.5">
      <h3 className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">What needs attention</h3>
      <ul className="mt-2 space-y-1.5 text-[13.5px] leading-relaxed">
        {overdue.slice(0, 2).map((t) => (
          <li key={t.id} className="flex items-start gap-2">
            <AlarmClock className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span>
              <span className="font-medium text-destructive">Overdue:</span> {t.title}
              <span className="text-muted-foreground"> — {dueWording(t.due_at).text}</span>
            </span>
          </li>
        ))}
        {next ? (
          <li className="flex items-start gap-2">
            <ArrowRight className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              <span className="font-medium">Next:</span> {next.title}
              <span className="text-muted-foreground"> — {dueWording(next.due_at).text}</span>
            </span>
          </li>
        ) : null}
        {!open.length ? (
          <li className="flex items-start gap-2 text-muted-foreground">
            <ArrowRight className="mt-0.5 size-4 shrink-0" />
            <span>Nothing booked on this deal — add a task below so it doesn&apos;t go quiet.</span>
          </li>
        ) : null}
        {latestNote ? (
          <li className="flex items-start gap-2">
            <StickyNote className="mt-0.5 size-4 shrink-0 text-warning" />
            <span className="min-w-0">
              <span className="font-medium">Latest note:</span>{' '}
              <span className={cn(latestNote.body.length > 160 && 'line-clamp-2')}>{latestNote.body}</span>
              <span className="block text-[12px] text-muted-foreground">
                {latestNote.author === 'agent' ? 'Agent' : 'You'}, {fullTime(latestNote.created_at)}
              </span>
            </span>
          </li>
        ) : null}
      </ul>
    </section>
  )
}
