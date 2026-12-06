'use client'

import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { Bot, Check, Flag } from 'lucide-react'
import { crm } from '@/lib/customers/client'
import { dueLabel } from '@/lib/customers/format'
import type { Task } from '@/lib/customers/types'
import { cn } from '@/lib/utils'

export function TaskCheck({ task, onDone }: { task: Task; onDone?: () => void }) {
  const [busy, setBusy] = useState(false)
  const done = !!task.done_at
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Mark "${task.title}" not done` : `Complete "${task.title}"`}
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await crm(`tasks/${task.id}`, { method: 'PATCH', body: { done: !done } })
          if (!done) toast.success('Task completed')
          onDone?.()
        } catch (e) {
          toast.error(e instanceof Error ? e.message : 'Could not update the task')
        } finally {
          setBusy(false)
        }
      }}
      className={cn(
        'grid size-[18px] shrink-0 place-items-center rounded-full border transition-all',
        done ? 'border-success bg-success text-white' : 'border-input hover:border-primary hover:bg-accent',
      )}
    >
      {done ? <Check className="size-3" strokeWidth={3} /> : null}
    </button>
  )
}

export function TaskRow({ task, showContact = true, onChange }: { task: Task; showContact?: boolean; onChange?: () => void }) {
  const due = dueLabel(task.due_at)
  const done = !!task.done_at
  return (
    <div className="group flex items-start gap-3 py-3">
      <div className="pt-0.5">
        <TaskCheck task={task} onDone={onChange} />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('text-[13.5px] leading-snug', done ? 'text-muted-foreground line-through decoration-muted-foreground/40' : 'text-foreground')}>{task.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
          <span className={cn(!done && due.tone === 'overdue' && 'font-medium text-destructive', !done && due.tone === 'today' && 'font-medium text-warning')}>{due.text}</span>
          {task.priority === 'high' && !done ? (
            <span className="inline-flex items-center gap-1 text-destructive/90">
              <Flag className="size-3" />
              High
            </span>
          ) : null}
          {task.assignee === 'agent' ? (
            <span className="inline-flex items-center gap-1 text-primary">
              <Bot className="size-3" />
              Agent
            </span>
          ) : null}
          {showContact && task.contact_id ? (
            <Link href={`/app/agent-lab/contacts/${task.contact_id}`} className="hover:text-foreground">
              {task.contact_name}
            </Link>
          ) : null}
          {task.deal_name ? <span className="truncate">{task.deal_name}</span> : null}
        </div>
      </div>
    </div>
  )
}
