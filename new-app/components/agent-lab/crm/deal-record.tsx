'use client'

import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { Archive, ArchiveRestore, Bot, Building2, ChevronRight, CircleDollarSign, KanbanSquare, Plus } from 'lucide-react'
import { ConfirmDialog } from '@/components/app/confirm-dialog'
import { Button } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { fullTime, money, prettyPhone, relTime } from '@/lib/customers/format'
import type { Deal, Pipeline, StageHistoryEntry, Task } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { DealFocus } from './deal-focus'
import { EditableRow } from './editable'
import { NewTaskDrawer } from './forms'
import { ScoreBadge } from './score'
import { SequencePicker } from './sequence-picker'
import { StageProgress } from './stage-progress'
import { TaskRow } from './task-row'
import { NoteComposer } from './timeline'
import { Avatar, CrmPage, Empty, ErrorLine } from './ui'

type DealDetail = {
  deal: Deal
  activities: { id: string; title: string; actor: string; at: string }[]
  notes: { id: string; body: string; author: string; created_at: string }[]
  tasks: Task[]
  stage_history: StageHistoryEntry[]
}

/**
 * The full deal record (CRM competitor study, fix 2): the board Sheet stays the
 * quick-peek; this page is the record — stage progress under the header, Won / Lost
 * as header actions, Focus first in the centre column.
 */
export function DealRecord({ id }: { id: string }) {
  const { data, error, loading, reload } = useCrm<DealDetail>(`deals/${id}`, ['deal', 'note', 'task'])
  const pipes = useCrm<{ items: Pipeline[] }>('pipelines', ['deal'])
  const [taskOpen, setTaskOpen] = useState(false)
  const [lostOpen, setLostOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  if (loading && !data) {
    return (
      <CrmPage>
        <div className="h-4 w-24 animate-pulse rounded bg-muted" />
        <div className="mt-6 h-8 w-72 animate-pulse rounded bg-muted" />
        <div className="mt-8 h-40 animate-pulse rounded bg-muted/60" />
      </CrmPage>
    )
  }
  if (error || !data) {
    return (
      <CrmPage>
        <BackLink />
        <div className="mt-6">
          {error?.includes('not found') ? (
            <Empty icon={KanbanSquare} title="This deal doesn't exist" body="It may have been archived, or the link is wrong." />
          ) : (
            <ErrorLine message={error ?? 'Could not load this deal.'} onRetry={reload} />
          )}
        </div>
      </CrmPage>
    )
  }

  const d = data.deal
  const pipeline = pipes.data?.items.find((p) => p.id === d.pipeline_id) ?? pipes.data?.items[0] ?? null
  const wonStage = pipeline?.stages.find((s) => s.kind === 'won')
  const lostStage = pipeline?.stages.find((s) => s.kind === 'lost')
  const save = (field: string) => async (v: string) => {
    await crm(`deals/${d.id}`, { method: 'PATCH', body: { [field]: v } })
  }
  const move = async (stageId: string, kind: 'won' | 'lost') => {
    setBusy(true)
    try {
      await crm(`deals/${d.id}/move`, { method: 'POST', body: { stage_id: stageId } })
      toast.success(kind === 'won' ? `“${d.name}” won` : `“${d.name}” marked lost`, {
        description: kind === 'won' ? 'Nice. The contact is now a customer.' : undefined,
      })
      setLostOpen(false)
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not update the deal')
    } finally {
      setBusy(false)
    }
  }
  const doArchive = async (restore: boolean) => {
    setBusy(true)
    try {
      await crm(`deals/${d.id}/archive`, { method: 'POST', body: { archived: !restore } })
      toast.success(restore ? `“${d.name}” restored` : `“${d.name}” archived`, {
        description: restore ? 'It is back on the board.' : 'Find it any time in the Archived view on the Deals page.',
      })
      setArchiveOpen(false)
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : restore ? 'Could not restore the deal' : 'Could not archive the deal')
    } finally {
      setBusy(false)
    }
  }

  return (
    <CrmPage>
      <BackLink name={d.name} />

      <header className="mt-5 flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0">
          <h1 className="truncate text-page-title tracking-tight">{d.name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <CircleDollarSign className="size-4 text-primary" />
              {money(d.amount_cents)}
            </span>
            <span>{d.stage_name}</span>
            {d.contact_id ? (
              <Link href={`/app/agent-lab/contacts/${d.contact_id}`} className="hover:text-foreground">
                {d.contact_name}
              </Link>
            ) : null}
            {d.expected_close ? (
              <span>
                Expected close{' '}
                {new Date(`${d.expected_close}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
            ) : null}
            {d.status !== 'open' ? (
              <span className={cn('font-medium', d.status === 'won' ? 'text-success' : 'text-muted-foreground')}>
                {d.status === 'won' ? 'Won' : 'Lost'}
                {d.closed_at ? ` ${relTime(d.closed_at)}` : ''}
              </span>
            ) : null}
            {d.archived_at ? <span className="font-medium text-warning">Archived</span> : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {d.archived_at ? (
            <Button variant="outline" onClick={() => void doArchive(true)} disabled={busy}>
              <ArchiveRestore className="size-4" />
              Restore
            </Button>
          ) : (
            <>
              {d.status === 'open' && wonStage ? (
                <Button onClick={() => void move(wonStage.id, 'won')} disabled={busy}>
                  Mark won
                </Button>
              ) : null}
              {d.status === 'open' && lostStage ? (
                <Button variant="outline" onClick={() => setLostOpen(true)} disabled={busy}>
                  Mark lost
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="icon"
                aria-label="Archive deal"
                title="Archive"
                disabled={busy}
                onClick={() => setArchiveOpen(true)}
              >
                <Archive className="size-4" />
              </Button>
            </>
          )}
        </div>
      </header>

      {pipeline ? (
        <div className="mt-6 border-y border-border py-4">
          <StageProgress deal={d} stages={pipeline.stages} history={data.stage_history} />
        </div>
      ) : null}

      <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* Left rail: Summary / Person / Organization as ruled groups */}
        <aside className="min-w-0">
          <SectionTitle>Summary</SectionTitle>
          <dl className="mt-1">
            <EditableRow label="Name" value={d.name} onSave={save('name')} />
            <EditableRow label="Value" kind="number" value={String(d.amount_cents / 100)} display={money(d.amount_cents)} onSave={save('amount')} />
            <EditableRow
              label="Stage"
              kind="select"
              value={d.stage_id}
              display={d.stage_name ?? ''}
              options={pipeline?.stages.map((s) => ({ value: s.id, label: s.name })) ?? []}
              onSave={save('stage_id')}
            />
            <EditableRow
              label="Expected close"
              kind="date"
              value={d.expected_close ?? ''}
              display={d.expected_close ? new Date(`${d.expected_close}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : undefined}
              onSave={save('expected_close')}
            />
            <EditableRow label="Probability" value={`${d.probability ?? 0}%`} readOnly />
          </dl>

          {d.contact_id ? (
            <>
              <SectionTitle className="mt-6">Person</SectionTitle>
              <div className="mt-2">
                <Link href={`/app/agent-lab/contacts/${d.contact_id}`} className="group flex items-center gap-3 py-1">
                  <Avatar name={d.contact_name} seed={d.contact_id} size={36} />
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-medium group-hover:text-primary">{d.contact_name ?? 'Contact'}</span>
                    {d.contact_phone ? <span className="block text-[12.5px] tabular-nums text-muted-foreground">{prettyPhone(d.contact_phone)}</span> : null}
                  </span>
                  <ChevronRight className="ml-auto size-3.5 text-muted-foreground/50" />
                </Link>
                {d.contact_score !== null && d.contact_score !== undefined ? (
                  <p className="mt-2 flex items-center gap-2 text-[12.5px] text-muted-foreground">
                    Lead score <ScoreBadge score={d.contact_score} band={d.contact_score_band} />
                    {d.contact_scored_at ? <span>scored {relTime(d.contact_scored_at)}</span> : null}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}

          {d.company_id ? (
            <>
              <SectionTitle className="mt-6">Organization</SectionTitle>
              <div className="mt-2">
                <Link href={`/app/agent-lab/companies/${d.company_id}`} className="group flex items-center gap-3 py-1">
                  <Building2 className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate text-[13.5px] font-medium group-hover:text-primary">{d.company_name}</span>
                  <ChevronRight className="ml-auto size-3.5 text-muted-foreground/50" />
                </Link>
              </div>
            </>
          ) : null}

          <div className="mt-6 border-t border-border pt-4 text-[12px] leading-relaxed text-muted-foreground">
            <p>Added {fullTime(d.created_at)}</p>
            {d.status !== 'open' && d.closed_at ? <p>{d.status === 'won' ? 'Won' : 'Lost'} {fullTime(d.closed_at)}</p> : null}
          </div>
        </aside>

        {/* Centre: Focus → composer → Tasks → History */}
        <main className="min-w-0">
          <DealFocus tasks={data.tasks} notes={data.notes} />
          {d.contact_id ? (
            <div className="mt-5">
              <SequencePicker contactId={d.contact_id} dealId={d.id} contactName={d.contact_name} />
            </div>
          ) : null}

          <div className="mt-7 flex items-center justify-between">
            <SectionTitle>Tasks</SectionTitle>
            <button type="button" onClick={() => setTaskOpen(true)} aria-label="Add task" className="text-muted-foreground hover:text-primary">
              <Plus className="size-4" />
            </button>
          </div>
          <div className="divide-y divide-border">
            {data.tasks.length ? data.tasks.map((t) => <TaskRow key={t.id} task={t} showContact={false} />) : <p className="py-3 text-[13px] text-muted-foreground">No tasks on this deal.</p>}
          </div>

          <SectionTitle className="mt-7">Notes</SectionTitle>
          <div className="mt-3">
            <NoteComposer target={{ deal_id: d.id }} />
          </div>
          <ul className="mt-4 space-y-3">
            {data.notes.map((n) => (
              <li key={n.id} className="border-l-2 border-warning/40 pl-3 text-[13.5px] leading-relaxed">
                {n.body}
                <span className="mt-0.5 block text-[12px] text-muted-foreground">
                  {n.author === 'agent' ? 'Agent' : 'You'}, {fullTime(n.created_at)}
                </span>
              </li>
            ))}
          </ul>

          <SectionTitle className="mt-7">History</SectionTitle>
          <ol className="mt-3 space-y-2.5">
            {data.activities.map((a) => (
              <li key={a.id} className="flex gap-2 text-[13px]">
                {a.actor === 'agent' ? <Bot className="mt-0.5 size-3.5 shrink-0 text-primary" /> : <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-border" />}
                <span className="min-w-0 flex-1 text-foreground/85">{a.title}</span>
                <span className="shrink-0 text-[12px] text-muted-foreground">{relTime(a.at)}</span>
              </li>
            ))}
          </ol>
        </main>
      </div>

      <NewTaskDrawer open={taskOpen} onClose={() => setTaskOpen(false)} contact={d.contact_id ? { id: d.contact_id, name: d.contact_name } : null} dealId={d.id} />
      <ConfirmDialog
        open={lostOpen}
        title={`Mark “${d.name}” lost?`}
        description="The deal leaves the open pipeline. You can move it back to an open stage any time from the board or the stage field here."
        confirmLabel="Mark lost"
        busy={busy}
        onConfirm={() => lostStage && void move(lostStage.id, 'lost')}
        onClose={() => setLostOpen(false)}
      />
      <ConfirmDialog
        open={archiveOpen}
        title={`Archive “${d.name}”?`}
        description="It leaves the board, the lists and the reports. Nothing is deleted — restore it any time from the Archived view on the Deals page."
        confirmLabel="Archive"
        busy={busy}
        onConfirm={() => void doArchive(false)}
        onClose={() => setArchiveOpen(false)}
      />
    </CrmPage>
  )
}

function SectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn('text-section-title font-semibold text-foreground', className)}>{children}</h3>
}

function BackLink({ name }: { name?: string }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <li>
          <Link href="/app/agent-lab/deals" className="transition-colors hover:text-foreground">
            Deals
          </Link>
        </li>
        {name ? (
          <li className="flex items-center gap-1">
            <ChevronRight className="size-3 opacity-60" aria-hidden />
            <span aria-current="page" className="max-w-64 truncate font-medium text-foreground">
              {name}
            </span>
          </li>
        ) : null}
      </ol>
    </nav>
  )
}
