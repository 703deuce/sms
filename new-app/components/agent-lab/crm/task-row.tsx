'use client'

import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { Bot, Check, Flag, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Drawer, FieldLabel, inputCls } from './ui'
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
        // 24px visual with a 44px touch target (the ::after overhang), per the
        // target-size sweep (audit W15) — same pattern as the shared Switch.
        'relative grid size-6 shrink-0 place-items-center rounded-full border transition-all after:absolute after:-inset-[10px] after:content-[\'\']',
        done ? 'border-success bg-success text-white' : 'border-input hover:border-primary hover:bg-accent',
      )}
    >
      {done ? <Check className="size-3.5" strokeWidth={3} /> : null}
    </button>
  )
}

export function TaskRow({ task, showContact = true, onChange }: { task: Task; showContact?: boolean; onChange?: () => void }) {
  const due = dueLabel(task.due_at)
  const done = !!task.done_at
  const [editing, setEditing] = useState(false)
  return (
    <div className="group flex items-start gap-3 py-3">
      <EditTaskDrawer task={task} open={editing} onClose={() => setEditing(false)} onSaved={onChange} />
      <div className="pt-0.5">
        <TaskCheck task={task} onDone={onChange} />
      </div>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => setEditing(true)}
          title="Edit task"
          className={cn('group/t inline-flex max-w-full items-center gap-1.5 text-left text-[13.5px] leading-snug hover:text-primary', done ? 'text-muted-foreground line-through decoration-muted-foreground/40' : 'text-foreground')}
        >
          <span className="min-w-0">{task.title}</span>
          <Pencil className="size-3 shrink-0 opacity-0 transition-opacity group-hover/t:opacity-60" />
        </button>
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

/** ISO -> value for <input type="datetime-local"> in the browser's own time zone. */
function toLocalInput(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Edit a task: title, notes, due, priority, who does it (test pass Dec 6 2026, T1). Agent twin: `crm task set <id> ...`. */
export function EditTaskDrawer({ task, open, onClose, onSaved }: { task: Task; open: boolean; onClose: () => void; onSaved?: () => void }) {
  const [title, setTitle] = useState(task.title)
  const [notes, setNotes] = useState(task.notes ?? '')
  const [due, setDue] = useState(toLocalInput(task.due_at))
  const [priority, setPriority] = useState(task.priority ?? 'normal')
  const [assignee, setAssignee] = useState<Task['assignee']>(task.assignee)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [seen, setSeen] = useState(false)
  if (open && !seen) {
    setSeen(true)
    setTitle(task.title)
    setNotes(task.notes ?? '')
    setDue(toLocalInput(task.due_at))
    setPriority(task.priority ?? 'normal')
    setAssignee(task.assignee)
    setErr(null)
  }
  if (!open && seen) setSeen(false)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return setErr('Title can\'t be empty.')
    setBusy(true)
    setErr(null)
    try {
      await crm(`tasks/${task.id}`, {
        method: 'PATCH',
        body: { title: title.trim(), notes: notes.trim() || null, due_at: due ? new Date(due).toISOString() : null, priority, assignee },
      })
      toast.success('Task saved')
      onSaved?.()
      onClose()
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Could not save the task')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Edit task"
      description={task.contact_name ? `For ${task.contact_name}${task.deal_name ? `, ${task.deal_name}` : ''}` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form={`edit-task-${task.id}`} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </>
      }
    >
      <form id={`edit-task-${task.id}`} onSubmit={save} className="space-y-4">
        <div>
          <FieldLabel htmlFor={`et-title-${task.id}`}>Title</FieldLabel>
          <input id={`et-title-${task.id}`} value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor={`et-due-${task.id}`} hint="Optional">Due</FieldLabel>
            <input id={`et-due-${task.id}`} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className={inputCls} />
          </div>
          <div>
            <FieldLabel htmlFor={`et-pri-${task.id}`}>Priority</FieldLabel>
            <select id={`et-pri-${task.id}`} value={priority} onChange={(e) => setPriority(e.target.value as Task['priority'])} className={inputCls}>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
          </div>
        </div>
        <div>
          <FieldLabel>Who does it</FieldLabel>
          <div className="flex gap-1.5">
            {(
              [
                ['owner', 'Me'],
                ['agent', 'My agent'],
              ] as const
            ).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={assignee === v} onClick={() => setAssignee(v)} className={cn('inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[13px]', assignee === v ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground')}>
                {v === 'agent' ? <Bot className="size-3" /> : null}
                {l}
              </button>
            ))}
          </div>
        </div>
        <div>
          <FieldLabel htmlFor={`et-notes-${task.id}`} hint="Optional">Notes</FieldLabel>
          <textarea id={`et-notes-${task.id}`} value={notes} onChange={(e) => setNotes(e.target.value)} className={cn(inputCls, 'h-auto min-h-24 resize-y py-2')} />
        </div>
        {err ? <p className="text-sm text-destructive">{err}</p> : null}
      </form>
    </Drawer>
  )
}
