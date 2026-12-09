'use client'

import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { ChevronDown, ChevronUp, Pause, Play, Plus, Repeat, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { relTime } from '@/lib/customers/format'
import type { Sequence, SequenceEnrollment, SequenceStep } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { CrmFrame, Drawer, Empty, ErrorLine, inputCls } from './ui'

type StepDraft = {
  type: 'wait' | 'text' | 'email' | 'task'
  days: string
  hours: string
  body: string
  subject: string
  goal: string
  title: string
  assignee: 'owner' | 'agent'
  due_in_days: string
}

const blankStep = (type: StepDraft['type']): StepDraft => ({
  type,
  days: type === 'wait' ? '1' : '',
  hours: '',
  body: '',
  subject: '',
  goal: '',
  title: '',
  assignee: 'owner',
  due_in_days: '1',
})

function draftToStep(d: StepDraft): SequenceStep {
  switch (d.type) {
    case 'wait':
      return { type: 'wait', days: Math.max(0, Number(d.days) || 0), hours: Math.max(0, Number(d.hours) || 0) }
    case 'text':
      return { type: 'text', body: d.body.trim(), ...(d.goal.trim() ? { goal: d.goal.trim() } : {}) }
    case 'email':
      return { type: 'email', subject: d.subject.trim(), body: d.body.trim(), ...(d.goal.trim() ? { goal: d.goal.trim() } : {}) }
    case 'task':
      return { type: 'task', title: d.title.trim(), assignee: d.assignee, due_in_days: Math.max(0, Number(d.due_in_days) || 1) }
  }
}

function stepSummary(s: SequenceStep): string {
  switch (s.type) {
    case 'wait':
      return s.days > 0 && s.hours > 0 ? `Wait ${s.days}d ${s.hours}h` : s.days > 0 ? `Wait ${s.days} day${s.days === 1 ? '' : 's'}` : `Wait ${s.hours}h`
    case 'text':
      return `Text${s.body ? `: “${s.body.length > 60 ? `${s.body.slice(0, 60)}…` : s.body}”` : ' (AI drafts it when it sends)'}`
    case 'email':
      return `Email: ${s.subject}${s.body ? '' : ' (AI drafts the body when it sends)'}`
    case 'task':
      return `Task: ${s.title} (${s.assignee === 'agent' ? 'Agent' : 'You'})`
  }
}

function statusPill(status: SequenceEnrollment['status']) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11.5px] font-medium capitalize',
        status === 'active' && 'bg-success/10 text-success',
        status === 'paused' && 'bg-warning/10 text-warning',
        status === 'completed' && 'bg-muted text-muted-foreground',
        status === 'cancelled' && 'bg-muted text-muted-foreground line-through',
      )}
    >
      {status}
    </span>
  )
}

export function SequencesPage() {
  const { data, error, loading, reload } = useCrm<{ items: Sequence[] }>('sequences?archived=true', ['sequence', 'bus'])
  const enr = useCrm<{ items: SequenceEnrollment[] }>('sequences/enrollments', ['sequence', 'bus'])
  const [createOpen, setCreateOpen] = useState(false)
  const [detail, setDetail] = useState<Sequence | null>(null)
  const [enrDetail, setEnrDetail] = useState<SequenceEnrollment | null>(null)

  const setStatus = async (id: string, action: 'pause' | 'resume' | 'cancel') => {
    try {
      await crm(`sequences/enrollments/${id}/${action}`, { method: 'POST', body: {} })
      toast.success(action === 'pause' ? 'Sequence paused' : action === 'resume' ? 'Sequence resumed' : 'Enrollment cancelled')
      enr.reload()
      setEnrDetail(null)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not update this enrollment')
    }
  }

  const archive = async (s: Sequence) => {
    try {
      await crm(`sequences/${s.id}/archive`, { method: 'POST', body: {} })
      toast.success('Sequence archived — running enrollments finish, no new ones start')
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not archive this sequence')
    }
  }

  return (
    <CrmFrame
      title="Sequences"
      subtitle="Follow-up cadences: a text, an email, a task, a wait — in order, fired automatically. A reply pauses the run."
      actions={
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="size-4" />
          New sequence
        </Button>
      }
    >
      {loading && !data ? (
        <div className="h-40 animate-pulse rounded bg-muted/50" />
      ) : error || !data ? (
        <ErrorLine message={error ?? 'Could not load sequences.'} onRetry={reload} />
      ) : !data.items.length ? (
        <Empty
          icon={Repeat}
          title="No sequences yet"
          body="A sequence is a follow-up cadence: day 1 a text, day 3 an email, day 5 a call task. Enroll a lead and the CRM runs it — a reply pauses it automatically."
        />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {data.items.map((s) => (
            <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
              <button type="button" onClick={() => setDetail(s)} className="min-w-0 flex-1 text-left">
                <span className="flex items-center gap-2 text-[15px] font-medium">
                  {s.name}
                  {!s.active ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-medium text-muted-foreground">Archived</span> : null}
                </span>
                {s.description ? <span className="mt-0.5 block text-[13px] text-muted-foreground">{s.description}</span> : null}
                <span className="mt-1.5 block text-[12.5px] text-muted-foreground">
                  {s.steps.map(stepSummary).join(' → ')}
                </span>
                <span className="mt-1 block text-[12px] text-muted-foreground">
                  {s.enrolled_active ?? 0} running · {s.enrolled_total ?? 0} enrolled all time
                </span>
              </button>
              {s.active ? (
                <Button variant="ghost" size="sm" onClick={() => void archive(s)}>
                  Archive
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-10 border-b border-border pb-2 text-section-title font-semibold text-foreground">Enrollments</h2>
      {enr.loading && !enr.data ? (
        <div className="mt-4 h-24 animate-pulse rounded bg-muted/50" />
      ) : enr.error || !enr.data ? (
        <ErrorLine message={enr.error ?? 'Could not load enrollments.'} onRetry={enr.reload} />
      ) : !enr.data.items.length ? (
        <p className="mt-4 text-[13px] text-muted-foreground">Nobody is in a sequence yet. Enroll a lead from their contact record or a deal.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {enr.data.items.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => setEnrDetail(e)} className="flex w-full flex-wrap items-center justify-between gap-3 py-3 text-left">
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-medium">
                    {e.contact_name ?? 'Unnamed contact'}
                    <span className="ml-2 font-normal text-muted-foreground">in “{e.sequence_name}”</span>
                  </span>
                  <span className="mt-0.5 block text-[12.5px] text-muted-foreground">
                    {e.status === 'active' && e.current_step ? `Next: ${e.current_step}` : ''}
                    {e.status === 'active' && e.next_step_at ? ` · runs ${relTime(e.next_step_at)}` : ''}
                    {e.status !== 'active' ? ` · started ${relTime(e.started_at)}` : ''}
                    {e.last_error ? ` · ${e.last_error}` : ''}
                  </span>
                </span>
                {statusPill(e.status)}
              </button>
            </li>
          ))}
        </ul>
      )}

      <SequenceEditor open={createOpen} onClose={() => setCreateOpen(false)} onSaved={reload} />
      {detail ? <SequenceDetail sequence={detail} onClose={() => setDetail(null)} onChanged={reload} /> : null}
      {enrDetail ? <EnrollmentDetail enrollment={enrDetail} onClose={() => setEnrDetail(null)} onAction={setStatus} /> : null}
    </CrmFrame>
  )
}

function SequenceEditor({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [steps, setSteps] = useState<StepDraft[]>([blankStep('wait'), blankStep('text')])
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      await crm('sequences', { method: 'POST', body: { name, description, steps: steps.map(draftToStep) } })
      toast.success('Sequence created')
      setName('')
      setDescription('')
      setSteps([blankStep('wait'), blankStep('text')])
      onSaved()
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create this sequence')
    } finally {
      setSaving(false)
    }
  }

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= steps.length) return
    const next = [...steps]
    ;[next[i], next[j]] = [next[j], next[i]]
    setSteps(next)
  }

  return (
    <Drawer open={open} onClose={onClose} title="New sequence" description="Steps run in order. A wait holds the run until its time comes; a reply from the contact pauses it." width={560}>
      <label className="block text-[13px] font-medium">
        Name
        <input className={cn(inputCls, 'mt-1.5')} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. New estimate follow-up" maxLength={120} />
      </label>
      <label className="mt-4 block text-[13px] font-medium">
        Description <span className="font-normal text-muted-foreground">(what this sequence is for — the AI reads it when suggesting a sequence)</span>
        <input className={cn(inputCls, 'mt-1.5')} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Follows up an estimate that has gone quiet" maxLength={500} />
      </label>
      <div className="mt-6 space-y-4">
        {steps.map((d, i) => (
          <div key={i} className="rounded-card border border-border p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold text-muted-foreground">Step {i + 1}</span>
              <span className="flex items-center gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move step up" className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30">
                  <ChevronUp className="size-4" />
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === steps.length - 1} aria-label="Move step down" className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30">
                  <ChevronDown className="size-4" />
                </button>
                <button type="button" onClick={() => setSteps(steps.filter((_, j) => j !== i))} disabled={steps.length <= 1} aria-label="Remove step" className="rounded p-1 text-muted-foreground hover:text-destructive disabled:opacity-30">
                  <Trash2 className="size-4" />
                </button>
              </span>
            </div>
            <select
              className={cn(inputCls, 'mt-2')}
              value={d.type}
              onChange={(e) => {
                const next = [...steps]
                next[i] = blankStep(e.target.value as StepDraft['type'])
                setSteps(next)
              }}
            >
              <option value="wait">Wait</option>
              <option value="text">Send a text</option>
              <option value="email">Send an email</option>
              <option value="task">Create a task</option>
            </select>
            {d.type === 'wait' ? (
              <div className="mt-2 flex gap-2">
                <label className="flex-1 text-[12.5px] text-muted-foreground">
                  Days
                  <input type="number" min={0} max={30} className={cn(inputCls, 'mt-1')} value={d.days} onChange={(e) => { const next = [...steps]; next[i] = { ...d, days: e.target.value }; setSteps(next) }} />
                </label>
                <label className="flex-1 text-[12.5px] text-muted-foreground">
                  Hours
                  <input type="number" min={0} max={23} className={cn(inputCls, 'mt-1')} value={d.hours} onChange={(e) => { const next = [...steps]; next[i] = { ...d, hours: e.target.value }; setSteps(next) }} />
                </label>
              </div>
            ) : null}
            {d.type === 'text' ? (
              <>
                <textarea className={cn(inputCls, 'mt-2 min-h-20')} value={d.body} onChange={(e) => { const next = [...steps]; next[i] = { ...d, body: e.target.value }; setSteps(next) }} placeholder="Hi {first_name}, … — leave blank and the AI drafts it when it sends" maxLength={1000} />
                <input className={cn(inputCls, 'mt-2')} value={d.goal} onChange={(e) => { const next = [...steps]; next[i] = { ...d, goal: e.target.value }; setSteps(next) }} placeholder="Goal for the AI draft (optional): e.g. remind them the estimate expires Friday" maxLength={300} />
                <p className="mt-1.5 text-[12px] text-muted-foreground">Use {'{first_name}'}, {'{name}'}, {'{deal}'}, {'{amount}'} — they fill in per contact.</p>
              </>
            ) : null}
            {d.type === 'email' ? (
              <>
                <input className={cn(inputCls, 'mt-2')} value={d.subject} onChange={(e) => { const next = [...steps]; next[i] = { ...d, subject: e.target.value }; setSteps(next) }} placeholder="Subject (required)" maxLength={200} />
                <textarea className={cn(inputCls, 'mt-2 min-h-20')} value={d.body} onChange={(e) => { const next = [...steps]; next[i] = { ...d, body: e.target.value }; setSteps(next) }} placeholder="Body — leave blank and the AI drafts it when it sends" maxLength={5000} />
                <input className={cn(inputCls, 'mt-2')} value={d.goal} onChange={(e) => { const next = [...steps]; next[i] = { ...d, goal: e.target.value }; setSteps(next) }} placeholder="Goal for the AI draft (optional)" maxLength={300} />
              </>
            ) : null}
            {d.type === 'task' ? (
              <>
                <input className={cn(inputCls, 'mt-2')} value={d.title} onChange={(e) => { const next = [...steps]; next[i] = { ...d, title: e.target.value }; setSteps(next) }} placeholder="Task title, e.g. Call to follow up on the estimate" maxLength={200} />
                <div className="mt-2 flex gap-2">
                  <select className={cn(inputCls, 'flex-1')} value={d.assignee} onChange={(e) => { const next = [...steps]; next[i] = { ...d, assignee: e.target.value as 'owner' | 'agent' }; setSteps(next) }}>
                    <option value="owner">Assign to you</option>
                    <option value="agent">Assign to the agent</option>
                  </select>
                  <label className="flex-1 text-[12.5px] text-muted-foreground">
                    Due in (days)
                    <input type="number" min={0} max={30} className={cn(inputCls, 'mt-1')} value={d.due_in_days} onChange={(e) => { const next = [...steps]; next[i] = { ...d, due_in_days: e.target.value }; setSteps(next) }} />
                  </label>
                </div>
              </>
            ) : null}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {(['wait', 'text', 'email', 'task'] as StepDraft['type'][]).map((t) => (
            <Button key={t} variant="outline" size="sm" disabled={steps.length >= 12} onClick={() => setSteps([...steps, blankStep(t)])}>
              <Plus className="size-3.5" />
              {t === 'wait' ? 'Wait' : t === 'text' ? 'Text' : t === 'email' ? 'Email' : 'Task'}
            </Button>
          ))}
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => void save()} disabled={saving || !name.trim() || steps.length === 0}>
          {saving ? 'Creating…' : 'Create sequence'}
        </Button>
      </div>
    </Drawer>
  )
}

function SequenceDetail({ sequence, onClose, onChanged }: { sequence: Sequence; onClose: () => void; onChanged: () => void }) {
  const { data } = useCrm<{ sequence: Sequence; enrollments: SequenceEnrollment[] }>(`sequences/${sequence.id}`, ['sequence', 'bus'])
  const seq = data?.sequence ?? sequence
  return (
    <Drawer open onClose={onClose} title={seq.name} description={seq.description || 'Sequence'} width={560}>
      <ol className="space-y-2.5">
        {seq.steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-[13.5px]">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[12px] font-medium tabular-nums">{i + 1}</span>
            <span className="min-w-0 pt-0.5">{stepSummary(s)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">
        Editing a sequence never rewrites a run already in flight — enrollments keep the steps they started with.
      </p>
      <h3 className="mt-6 border-t border-border pt-5 text-section-title font-semibold">Enrollments</h3>
      {data?.enrollments.length ? (
        <ul className="mt-2 divide-y divide-border">
          {data.enrollments.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
              <Link href={`/app/agent-lab/contacts/${e.contact_id}`} className="min-w-0 truncate font-medium hover:text-primary">
                {e.contact_name ?? 'Unnamed contact'}
              </Link>
              {statusPill(e.status)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] text-muted-foreground">Nobody enrolled yet.</p>
      )}
      <div className="mt-6 flex justify-end border-t border-border pt-4">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </div>
      <span className="hidden">{String(!!onChanged)}</span>
    </Drawer>
  )
}

function EnrollmentDetail({ enrollment, onClose, onAction }: { enrollment: SequenceEnrollment; onClose: () => void; onAction: (id: string, action: 'pause' | 'resume' | 'cancel') => Promise<void> }) {
  const { data } = useCrm<{ enrollment: SequenceEnrollment; history: { id: string; summary: string; at: string; data?: Record<string, unknown> }[] }>(
    `sequences/enrollments/${enrollment.id}`,
    ['sequence', 'bus'],
  )
  const e = data?.enrollment ?? enrollment
  return (
    <Drawer open onClose={onClose} title={`${e.contact_name ?? 'Contact'} — ${e.sequence_name ?? ''}`} description={`Enrolled ${relTime(e.started_at)}`} width={560}>
      <div className="flex flex-wrap items-center gap-2">
        {statusPill(e.status)}
        {e.last_error ? <span className="text-[12.5px] text-destructive">{e.last_error}</span> : null}
        {/* SQ-10: the contact was plain text here; link to their record. */}
        {e.contact_id ? (
          <Link href={`/app/agent-lab/contacts/${e.contact_id}`} className="ml-auto text-[13px] text-primary hover:underline" data-testid="enrollment-contact">
            Open {e.contact_name ?? 'contact'}
          </Link>
        ) : null}
      </div>
      <ol className="mt-4 space-y-2.5">
        {e.steps.map((s, i) => {
          const done = i < e.step_index || e.status === 'completed'
          const current = i === e.step_index && e.status === 'active'
          return (
            <li key={i} className="flex gap-3 text-[13.5px]">
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-medium tabular-nums',
                  done ? 'bg-success/10 text-success' : current ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                )}
              >
                {i + 1}
              </span>
              <span className={cn('min-w-0 pt-0.5', done && 'text-muted-foreground')}>
                {stepSummary(s)}
                {current && e.next_step_at ? <span className="block text-[12px] text-muted-foreground">Runs {relTime(e.next_step_at)}</span> : null}
              </span>
            </li>
          )
        })}
      </ol>
      {data?.history.length ? (
        <>
          <h3 className="mt-6 border-t border-border pt-5 text-section-title font-semibold">What happened</h3>
          <ol className="mt-3 space-y-2.5">
            {data.history.map((h) => (
              <li key={h.id} className="flex gap-2 text-[13px]">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-border" />
                <span className="min-w-0 flex-1 text-foreground/85">{h.summary}</span>
                <span className="shrink-0 text-[12px] text-muted-foreground">{relTime(h.at)}</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
        {e.status === 'active' ? (
          <Button variant="outline" onClick={() => void onAction(e.id, 'pause')}>
            <Pause className="size-4" />
            Pause
          </Button>
        ) : null}
        {e.status === 'paused' ? (
          <Button variant="outline" onClick={() => void onAction(e.id, 'resume')}>
            <Play className="size-4" />
            Resume
          </Button>
        ) : null}
        {e.status === 'active' || e.status === 'paused' ? (
          <Button variant="outline" onClick={() => void onAction(e.id, 'cancel')}>
            <X className="size-4" />
            Cancel
          </Button>
        ) : null}
        <Button onClick={onClose}>Close</Button>
      </div>
    </Drawer>
  )
}
