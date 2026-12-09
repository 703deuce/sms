'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Archive, ArchiveRestore, ArrowUpRight, Bot, KanbanSquare, Plus, Rows3, Search, Settings2, SlidersHorizontal, Timer, X } from 'lucide-react'
import { PipelineSettingsDrawer } from './pipeline-settings'
import { ConfirmDialog } from '@/components/app/confirm-dialog'
import { Button } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { daysSince, fullTime, money, relTime } from '@/lib/customers/format'
import type { Deal, Pipeline, Stage, Task } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { DealFocus, dueWording } from './deal-focus'
import { EditableRow } from './editable'
import { NewDealDrawer, NewTaskDrawer } from './forms'
import { TaskRow } from './task-row'
import { NoteComposer } from './timeline'
import { ScoreBadge } from './score'
import { SequencePicker } from './sequence-picker'
import { Avatar, CrmFrame, Drawer, Empty, ErrorLine, inputCls, Segmented } from './ui'

type Stats = { pipeline_cents: number; weighted_cents: number; won_month_cents: number; open_deals: number }

export type DealSort = 'manual' | 'next' | 'value' | 'newest'

/** Board/table ordering. 'manual' keeps the incoming (drag) order untouched. */
export function sortDeals(list: Deal[], sort: DealSort): Deal[] {
  const arr = [...list]
  switch (sort) {
    case 'value':
      return arr.sort((a, b) => b.amount_cents - a.amount_cents || a.position - b.position)
    case 'newest':
      return arr.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
    case 'next':
      return arr.sort((a, b) => {
        const ka = a.next_task_due_at ?? null
        const kb = b.next_task_due_at ?? null
        if (ka && kb) return ka < kb ? -1 : ka > kb ? 1 : a.position - b.position
        if (ka) return -1
        if (kb) return 1
        const ta = a.next_task_title ? 0 : 1
        const tb = b.next_task_title ? 0 : 1
        return ta - tb || a.position - b.position
      })
    default:
      return arr
  }
}

export function DealsPage() {
  const router = useRouter()
  const sp = useSearchParams()
  const [mode, setMode] = useState<'board' | 'table'>('board')
  const [sort, setSort] = useState<DealSort>('manual')
  const [q, setQ] = useState('')
  const [newIn, setNewIn] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [f, setF] = useState({ stage: '', min: '', max: '', owner: '', from: '', to: '' })
  const activeFilters = Object.values(f).filter(Boolean).length
  const pipes = useCrm<{ items: Pipeline[] }>('pipelines', ['deal'])
  const deals = useCrm<{ items: Deal[] }>('deals', ['deal', 'contact'])
  const archivedDeals = useCrm<{ items: Deal[] }>('deals?archived=only', ['deal'])
  const stats = useCrm<Stats>('stats', ['deal'])
  const pipeline = pipes.data?.items[0] ?? null
  const openId = sp?.get('deal') ?? null
  const items = useMemo(() => {
    const all = deals.data?.items ?? []
    const t = q.trim().toLowerCase()
    const min = f.min ? Math.round(Number(f.min) * 100) : null
    const max = f.max ? Math.round(Number(f.max) * 100) : null
    return all.filter((d) => {
      if (t && ![d.name, d.contact_name, d.company_name].some((x) => x?.toLowerCase().includes(t))) return false
      if (f.stage && d.stage_id !== f.stage) return false
      if (min !== null && d.amount_cents < min) return false
      if (max !== null && d.amount_cents > max) return false
      if (f.owner === 'agent' && d.owner !== 'agent') return false
      if (f.owner === 'me' && d.owner === 'agent') return false
      const close = d.expected_close?.slice(0, 10) ?? ''
      if (f.from && (!close || close < f.from)) return false
      if (f.to && (!close || close > f.to)) return false
      return true
    })
  }, [deals.data, q, f])
  const setOpen = (id: string | null) => router.replace(id ? `/app/agent-lab/deals?deal=${id}` : '/app/agent-lab/deals', { scroll: false })
  const restoreDeal = async (deal: Deal) => {
    try {
      await crm(`deals/${deal.id}/archive`, { method: 'POST', body: { archived: false } })
      toast.success(`“${deal.name}” restored`, { description: 'It is back on the board.' })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not restore the deal')
    }
  }

  return (
    <CrmFrame
      title="Deals"
      subtitle="Every job you're quoting or working, from first call to paid."
      wide={mode === 'board'}
      actions={
        <>
          <Button variant="outline" onClick={() => setSettingsOpen(true)}>
            <Settings2 className="size-4" />
            Pipeline settings
          </Button>
          <Button onClick={() => setNewIn(pipeline?.stages[0]?.id ?? '')}>
            <Plus className="size-4" />
            New deal
          </Button>
        </>
      }
    >
      {/* The pipeline totals travel with the board toolbar as one summary line (CRM study, fix 6). */}
      <p className="pb-3 text-[13px] tabular-nums text-muted-foreground" aria-label="Pipeline summary">
        {stats.data ? (
          <>
            Open pipeline <span className="font-medium text-foreground">{money(stats.data.pipeline_cents)}</span>
            {' · '}Weighted <span className="font-medium text-foreground">{money(stats.data.weighted_cents)}</span>
            {' · '}
            {stats.data.open_deals} open deals
            {' · '}Won this month <span className="font-medium text-foreground">{money(stats.data.won_month_cents)}</span>
          </>
        ) : (
          'Loading pipeline totals…'
        )}
      </p>
      <div className="flex flex-wrap items-center gap-3 pb-5">
        <Segmented
          label="View"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'board', label: 'Board', icon: KanbanSquare },
            { value: 'table', label: 'Table', icon: Rows3 },
          ]}
        />
        <select value={sort} onChange={(e) => setSort(e.target.value as DealSort)} className={cn(inputCls, 'w-auto')} aria-label="Sort deals">
          <option value="manual">Manual order</option>
          <option value="next">Next activity</option>
          <option value="value">Value</option>
          <option value="newest">Newest</option>
        </select>
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search deals" className={`${inputCls} pl-9`} aria-label="Search deals" />
        </div>
        <Button variant={activeFilters ? 'default' : 'outline'} size="sm" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
          <SlidersHorizontal className="size-3.5" />
          Filters{activeFilters ? ` · ${activeFilters}` : ''}
        </Button>
        <Button variant={showArchived ? 'default' : 'outline'} size="sm" onClick={() => setShowArchived((v) => !v)} aria-pressed={showArchived}>
          <Archive className="size-3.5" />
          Archived{archivedDeals.data?.items.length ? ` · ${archivedDeals.data.items.length}` : ''}
        </Button>
      </div>
      {showFilters ? (
        <div className="mb-5 grid grid-cols-2 gap-3 rounded-xl border border-border bg-gradient-to-br from-primary/[0.04] via-transparent to-chart-2/[0.05] p-4 sm:grid-cols-3 lg:grid-cols-6">
          <label className="text-[12px] font-medium text-muted-foreground">
            Stage
            <select value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value })} className={cn(inputCls, 'mt-1')}>
              <option value="">Any stage</option>
              {pipeline?.stages.map((st) => (
                <option key={st.id} value={st.id}>{st.name}</option>
              ))}
            </select>
          </label>
          <label className="text-[12px] font-medium text-muted-foreground">
            Value from ($)
            <input type="number" min={0} value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} className={cn(inputCls, 'mt-1')} placeholder="0" />
          </label>
          <label className="text-[12px] font-medium text-muted-foreground">
            Value to ($)
            <input type="number" min={0} value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} className={cn(inputCls, 'mt-1')} placeholder="Any" />
          </label>
          <label className="text-[12px] font-medium text-muted-foreground">
            Owner
            <select value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} className={cn(inputCls, 'mt-1')}>
              <option value="">Anyone</option>
              <option value="me">Me</option>
              <option value="agent">My agent</option>
            </select>
          </label>
          <label className="text-[12px] font-medium text-muted-foreground">
            Closes after
            <input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={cn(inputCls, 'mt-1')} />
          </label>
          <label className="text-[12px] font-medium text-muted-foreground">
            Closes before
            <input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={cn(inputCls, 'mt-1')} />
          </label>
          {activeFilters ? (
            <button type="button" onClick={() => setF({ stage: '', min: '', max: '', owner: '', from: '', to: '' })} className="col-span-full inline-flex items-center gap-1 justify-self-start text-[12.5px] text-muted-foreground hover:text-foreground">
              <X className="size-3" />
              Clear filters ({items.length} of {deals.data?.items.length ?? 0} deals shown)
            </button>
          ) : null}
        </div>
      ) : null}
      {pipes.error || deals.error ? <ErrorLine message={pipes.error ?? deals.error ?? ''} onRetry={() => (void pipes.reload(), void deals.reload())} /> : null}
      {showArchived ? (
        <ArchivedDeals items={archivedDeals.data?.items ?? []} loading={!archivedDeals.data && !archivedDeals.error} onOpen={setOpen} onRestore={(d) => void restoreDeal(d)} />
      ) : !pipeline ? (
        <div className="flex gap-4">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-72 w-[280px] shrink-0 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : (deals.data?.items.length ?? 0) === 0 ? (
        <Empty
          icon={KanbanSquare}
          title="No deals yet"
          body="A deal is a job you're trying to win: a quote, an install, a contract. Add one here, or ask your agent to create deals from new leads."
          action={
            <Button onClick={() => setNewIn(pipeline.stages[0]?.id ?? '')}>
              <Plus className="size-4" />
              Add your first deal
            </Button>
          }
        />
      ) : mode === 'board' ? (
        <Board pipeline={pipeline} deals={items} sort={sort} onOpen={setOpen} onNew={setNewIn} onMoved={() => void pipes.reload()} />
      ) : (
        <DealTable deals={sortDeals(items, sort)} onOpen={setOpen} />
      )}
      <NewDealDrawer open={newIn !== null} onClose={() => setNewIn(null)} pipeline={pipeline} stageId={newIn ?? undefined} />
      <DealDrawer id={openId} pipeline={pipeline} onClose={() => setOpen(null)} />
      <PipelineSettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} pipeline={pipeline} onChanged={() => void pipes.reload()} />
    </CrmFrame>
  )
}

function Board({ pipeline, deals, sort, onOpen, onNew, onMoved }: { pipeline: Pipeline; deals: Deal[]; sort: DealSort; onOpen: (id: string) => void; onNew: (stage: string) => void; onMoved: () => void }) {
  const [local, setLocal] = useState<Record<string, { stage_id: string; position: number }>>({})
  const [over, setOver] = useState<string | null>(null)
  const [drag, setDrag] = useState<string | null>(null)
  const view = deals.map((d) => (local[d.id] ? { ...d, ...local[d.id] } : d))
  const byStage = (s: Stage) => {
    const col = view.filter((d) => d.stage_id === s.id)
    return sort === 'manual' ? col.sort((a, b) => a.position - b.position) : sortDeals(col, sort)
  }

  async function drop(stage: Stage, beforeId: string | null) {
    const id = drag
    setDrag(null)
    setOver(null)
    if (!id) return
    // Drop positions are always computed in manual (position) order, whatever the display sort.
    const col = view.filter((d) => d.stage_id === stage.id && d.id !== id).sort((a, b) => a.position - b.position)
    const idx = beforeId ? col.findIndex((d) => d.id === beforeId) : col.length
    const prev = col[idx - 1]?.position
    const next = col[idx]?.position
    const position = prev === undefined && next === undefined ? 0 : prev === undefined ? (next as number) - 1 : next === undefined ? prev + 1 : (prev + next) / 2
    const deal = view.find((d) => d.id === id)
    setLocal((l) => ({ ...l, [id]: { stage_id: stage.id, position } }))
    try {
      await crm(`deals/${id}/move`, { method: 'POST', body: { stage_id: stage.id, position } })
      if (deal && deal.stage_id !== stage.id) toast.success(`Moved to ${stage.name}`, { description: stage.kind === 'won' ? 'Nice. The contact is now a customer.' : undefined })
      onMoved()
    } catch (e) {
      setLocal((l) => {
        const n = { ...l }
        delete n[id]
        return n
      })
      toast.error(e instanceof Error ? e.message : 'Could not move the deal')
    }
  }

  return (
    <div className="-mx-5 overflow-x-auto px-5 pb-4 md:-mx-10 md:px-10">
      <div className="flex min-w-max gap-3">
        {pipeline.stages.map((s) => {
          const col = byStage(s)
          const total = col.reduce((sum, d) => sum + d.amount_cents, 0)
          return (
            <section
              key={s.id}
              aria-label={s.name}
              onDragOver={(e) => {
                e.preventDefault()
                setOver(s.id)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                void drop(s, null)
              }}
              className={cn('flex w-[284px] shrink-0 flex-col rounded-card transition-colors duration-300', over === s.id ? 'bg-accent' : 'bg-muted')}
            >
              <header className="px-3.5 pb-2 pt-3">
                <div className="flex items-center gap-2">
                  <span className={cn('size-2 rounded-full', stageDot(s, pipeline.stages))} />
                  <h3 className="text-sm font-medium text-foreground">{s.name}</h3>
                  <span className="text-[12px] tabular-nums text-muted-foreground">{col.length}</span>
                  <button type="button" onClick={() => onNew(s.id)} aria-label={`Add deal in ${s.name}`} className="ml-auto rounded p-0.5 text-muted-foreground hover:bg-white hover:text-foreground">
                    <Plus className="size-3.5" />
                  </button>
                </div>
                <p className="mt-1 text-[12px] tabular-nums text-muted-foreground">
                  {money(total)}
                  {s.kind === 'open' && total ? <span className="text-muted-foreground/70">, {money((total * s.probability) / 100)} weighted</span> : null}
                </p>
              </header>
              <div className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
                {col.map((d) => {
                  const days = daysSince(d.stage_changed_at)
                  const rotting = s.kind === 'open' && s.rot_days != null && days > s.rot_days
                  const due = dueWording(d.next_task_due_at)
                  return (
                    <article
                      key={d.id}
                      draggable
                      onDragStart={(e) => {
                        setDrag(d.id)
                        e.dataTransfer.effectAllowed = 'move'
                      }}
                      onDragEnd={() => setDrag(null)}
                      onDragOver={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        setOver(s.id)
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        void drop(s, d.id)
                      }}
                      onClick={() => onOpen(d.id)}
                      onKeyDown={(e) => e.key === 'Enter' && onOpen(d.id)}
                      tabIndex={0}
                      className={cn(
                        'cursor-pointer rounded-panel border border-border bg-card px-3.5 py-3 shadow-xs outline-none transition-[border-color,box-shadow,transform] duration-300 ease-(--ease-out-soft) hover:-translate-y-px hover:border-primary/25 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50',
                        drag === d.id && 'opacity-40',
                      )}
                    >
                      <p className="text-[13.5px] font-medium leading-snug text-foreground">{d.name}</p>
                      <div className="mt-2 flex items-center gap-2 text-[12.5px] text-muted-foreground">
                        {d.contact_name ? <Avatar name={d.contact_name} seed={d.contact_id ?? d.id} size={18} /> : null}
                        <span className="truncate">{d.company_name ?? d.contact_name ?? 'No contact'}</span>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between">
                        <span className="flex items-center gap-2">
                          <span className={cn('text-[13.5px] font-semibold tabular-nums', s.kind === 'lost' ? 'text-muted-foreground line-through' : 'text-foreground')}>{money(d.amount_cents)}</span>
                          {d.contact_score !== null && d.contact_score !== undefined ? <ScoreBadge score={d.contact_score} band={d.contact_score_band} /> : null}
                        </span>
                        {s.kind === 'open' ? (
                          <span className={cn('inline-flex items-center gap-1 text-[11.5px] tabular-nums', rotting ? 'font-medium text-destructive' : 'text-muted-foreground')} title={rotting ? `No movement for ${days} days` : `${days} days in stage`}>
                            <Timer className="size-3" />
                            {days}d
                          </span>
                        ) : (
                          <span className="text-[11.5px] text-muted-foreground">{relTime(d.updated_at)}</span>
                        )}
                      </div>
                      {s.kind === 'open' ? (
                        d.next_task_title ? (
                          <p className="mt-2 truncate text-[12px] text-muted-foreground" title={`Next: ${d.next_task_title} — ${due.text}`}>
                            Next: <span className="text-foreground/85">{d.next_task_title}</span>
                            {' · '}
                            <span className={cn(due.overdue && 'font-medium text-destructive')}>{due.text}</span>
                          </p>
                        ) : (
                          <p className={cn('mt-2 text-[12px]', rotting ? 'font-medium text-warning' : 'text-muted-foreground')}>Next: — nothing booked</p>
                        )
                      ) : null}
                    </article>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

/** Stage dots from Harbor tokens (S1/S2): open stages step from sky to accent ink; won success; lost muted. */
const OPEN_DOTS = ['bg-chart-4', 'bg-chart-5', 'bg-chart-2', 'bg-primary', 'bg-accent-foreground']
function stageDot(s: Stage, all: Stage[]) {
  if (s.kind === 'won') return 'bg-success'
  if (s.kind === 'lost') return 'bg-muted-foreground/40'
  const i = all.filter((x) => x.kind === 'open').findIndex((x) => x.id === s.id)
  return OPEN_DOTS[Math.min(Math.max(i, 0), OPEN_DOTS.length - 1)]
}

function DealTable({ deals, onOpen }: { deals: Deal[]; onOpen: (id: string) => void }) {
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[820px] border-separate border-spacing-0 text-[13.5px]">
        <thead>
          <tr className="text-left text-[12px] text-muted-foreground">
            {['Deal', 'Stage', 'Contact', 'Value', 'Expected close', 'In stage', 'Updated'].map((h, i) => (
              <th key={h} className={cn('border-b border-border px-2 py-2.5 font-medium', i === 3 && 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {deals.map((d) => (
            <tr key={d.id} onClick={() => onOpen(d.id)} className="cursor-pointer hover:bg-muted/50">
              <td className="border-b border-border px-2 py-3 font-medium">{d.name}</td>
              <td className="border-b border-border px-2 py-3">{d.stage_name}</td>
              <td className="border-b border-border px-2 py-3 text-muted-foreground">{[d.contact_name, d.company_name].filter(Boolean).join(', ') || '—'}</td>
              <td className="border-b border-border px-2 py-3 text-right tabular-nums">{money(d.amount_cents)}</td>
              <td className="border-b border-border px-2 py-3 text-muted-foreground">{d.expected_close ? new Date(`${d.expected_close}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}</td>
              <td className="border-b border-border px-2 py-3 tabular-nums text-muted-foreground">{d.status === 'open' ? `${daysSince(d.stage_changed_at)}d` : d.status === 'won' ? 'Won' : 'Lost'}</td>
              <td className="border-b border-border px-2 py-3 text-muted-foreground">{relTime(d.updated_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The Archived view: deals filed away from the board, lists and reports — never deleted, one click back. */
function ArchivedDeals({ items, loading, onOpen, onRestore }: { items: Deal[]; loading: boolean; onOpen: (id: string) => void; onRestore: (d: Deal) => void }) {
  if (loading) return <div className="h-40 animate-pulse rounded bg-muted/50" />
  if (!items.length) {
    return (
      <Empty
        icon={Archive}
        title="Nothing archived"
        body="Archived deals land here — off the board and out of the reports, but never deleted. Restore one and it goes straight back on the board."
      />
    )
  }
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[820px] border-separate border-spacing-0 text-[13.5px]">
        <thead>
          <tr className="text-left text-[12px] text-muted-foreground">
            {['Deal', 'Stage', 'Contact', 'Value', 'Archived', ''].map((h, i) => (
              <th key={i} className={cn('border-b border-border px-2 py-2.5 font-medium', i === 3 && 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((d) => (
            <tr key={d.id} onClick={() => onOpen(d.id)} className="cursor-pointer hover:bg-muted/50">
              <td className="border-b border-border px-2 py-3 font-medium">{d.name}</td>
              <td className="border-b border-border px-2 py-3">{d.stage_name}</td>
              <td className="border-b border-border px-2 py-3 text-muted-foreground">{[d.contact_name, d.company_name].filter(Boolean).join(', ') || '—'}</td>
              <td className="border-b border-border px-2 py-3 text-right tabular-nums">{money(d.amount_cents)}</td>
              <td className="border-b border-border px-2 py-3 text-muted-foreground">{d.archived_at ? relTime(d.archived_at) : '—'}</td>
              <td className="border-b border-border px-2 py-3 text-right">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    onRestore(d)
                  }}
                >
                  <ArchiveRestore className="size-3.5" />
                  Restore
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

type DealDetail = { deal: Deal; activities: { id: string; title: string; actor: string; at: string }[]; notes: { id: string; body: string; author: string; created_at: string }[]; tasks: Task[] }

function DealDrawer({ id, pipeline, onClose }: { id: string | null; pipeline: Pipeline | null; onClose: () => void }) {
  const { data } = useCrm<DealDetail>(id ? `deals/${id}` : null, ['deal', 'note', 'task'])
  const [taskOpen, setTaskOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archiveBusy, setArchiveBusy] = useState(false)
  const d = data?.deal && data.deal.id === id ? data.deal : null
  const save = (field: string) => async (v: string) => {
    await crm(`deals/${id}`, { method: 'PATCH', body: { [field]: v } })
  }
  const doArchive = async (restore: boolean) => {
    if (!id) return
    setArchiveBusy(true)
    try {
      await crm(`deals/${id}/archive`, { method: 'POST', body: { archived: !restore } })
      toast.success(restore ? 'Deal restored' : 'Deal archived', {
        description: restore ? 'It is back on the board.' : 'Find it any time in the Archived view on this page.',
      })
      setArchiveOpen(false)
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : restore ? 'Could not restore the deal' : 'Could not archive the deal')
    } finally {
      setArchiveBusy(false)
    }
  }
  return (
    <Drawer open={!!id} onClose={onClose} title={d?.name ?? 'Deal'} description={d ? `${money(d.amount_cents)} in ${d.stage_name}` : undefined} width={520}>
      {!d ? (
        <div className="h-40 animate-pulse rounded bg-muted/50" />
      ) : (
        <div>
          <div className="mb-4 flex items-center justify-between gap-3">
            {d.archived_at ? (
              <button
                type="button"
                onClick={() => void doArchive(true)}
                disabled={archiveBusy}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline disabled:opacity-50"
              >
                <ArchiveRestore className="size-3.5" />
                Restore deal
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setArchiveOpen(true)}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <Archive className="size-3.5" />
                Archive deal
              </button>
            )}
            <Link href={`/app/agent-lab/deals/${d.id}`} className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline">
              Open full record
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
          {d.archived_at ? (
            <p className="mb-4 border-y border-warning/25 bg-warning/5 px-3 py-2 text-[12.5px] text-muted-foreground">
              Archived {fullTime(d.archived_at)} — off the board and out of the reports until you restore it.
            </p>
          ) : null}
          <DealFocus tasks={data?.tasks ?? []} notes={data?.notes ?? []} />
          <dl className="mt-5">
            <EditableRow label="Name" value={d.name} onSave={save('name')} />
            <EditableRow label="Value" kind="number" value={String(d.amount_cents / 100)} display={money(d.amount_cents)} onSave={save('amount')} />
            <EditableRow label="Stage" kind="select" value={d.stage_id} display={d.stage_name ?? ''} options={pipeline?.stages.map((s) => ({ value: s.id, label: s.name })) ?? []} onSave={save('stage_id')} />
            <EditableRow label="Expected close" kind="date" value={d.expected_close ?? ''} display={d.expected_close ? new Date(`${d.expected_close}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : undefined} onSave={save('expected_close')} />
            <EditableRow
              label="Contact"
              value={d.contact_name ?? ''}
              readOnly
              display={d.contact_id ? <Link href={`/app/agent-lab/contacts/${d.contact_id}`} className="text-primary hover:underline">{d.contact_name}</Link> : undefined}
            />
            {d.company_name ? <EditableRow label="Company" value={d.company_name} readOnly display={<Link href={`/app/agent-lab/companies/${d.company_id}`} className="text-primary hover:underline">{d.company_name}</Link>} /> : null}
            <EditableRow label="Probability" value={`${d.probability ?? 0}%`} readOnly />
            {d.contact_id ? (
              <EditableRow
                label="Lead score"
                value={d.contact_score !== null && d.contact_score !== undefined ? String(d.contact_score) : ''}
                readOnly
                display={
                  d.contact_score !== null && d.contact_score !== undefined ? (
                    <span className="inline-flex items-center gap-2">
                      <ScoreBadge score={d.contact_score} band={d.contact_score_band} />
                      {d.contact_scored_at ? <span className="text-[12px] text-muted-foreground">scored {relTime(d.contact_scored_at)}</span> : null}
                    </span>
                  ) : (
                    <Link href={`/app/agent-lab/contacts/${d.contact_id}`} className="text-primary hover:underline">
                      Score this lead
                    </Link>
                  )
                }
              />
            ) : (
              // CR-71: with no contact there was no score row at all, so nothing said how to get a score.
              <EditableRow label="Lead score" value="" readOnly display={<span className="text-muted-foreground">Link a contact to this deal to score the lead.</span>} />
            )}
          </dl>
          {d.contact_id ? (
            <div className="mt-4">
              <SequencePicker contactId={d.contact_id} dealId={d.id} contactName={d.contact_name} />
            </div>
          ) : null}
          <div className="mt-6 flex items-center justify-between border-t border-border pt-5">
            <h3 className="text-section-title font-semibold">Tasks</h3>
            <button type="button" onClick={() => setTaskOpen(true)} aria-label="Add task" className="text-muted-foreground hover:text-primary">
              <Plus className="size-4" />
            </button>
          </div>
          <div className="divide-y divide-border">
            {data?.tasks.length ? data.tasks.map((t) => <TaskRow key={t.id} task={t} showContact={false} />) : <p className="py-3 text-[13px] text-muted-foreground">No tasks on this deal.</p>}
          </div>
          <h3 className="mt-6 border-t border-border pt-5 text-section-title font-semibold">Notes</h3>
          <div className="mt-3">
            <NoteComposer target={{ deal_id: d.id }} />
          </div>
          <ul className="mt-4 space-y-3">
            {data?.notes.map((n) => (
              <li key={n.id} className="border-l-2 border-warning/40 pl-3 text-[13.5px] leading-relaxed">
                {n.body}
                <span className="mt-0.5 block text-[12px] text-muted-foreground">
                  {n.author === 'agent' ? 'Agent' : 'You'}, {fullTime(n.created_at)}
                </span>
              </li>
            ))}
          </ul>
          <h3 className="mt-6 border-t border-border pt-5 text-section-title font-semibold">History</h3>
          <ol className="mt-3 space-y-2.5">
            {data?.activities.map((a) => (
              <li key={a.id} className="flex gap-2 text-[13px]">
                {a.actor === 'agent' ? <Bot className="mt-0.5 size-3.5 shrink-0 text-primary" /> : <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-border" />}
                <span className="min-w-0 flex-1 text-foreground/85">{a.title}</span>
                <span className="shrink-0 text-[12px] text-muted-foreground">{relTime(a.at)}</span>
              </li>
            ))}
          </ol>
          <NewTaskDrawer open={taskOpen} onClose={() => setTaskOpen(false)} contact={d.contact_id ? { id: d.contact_id, name: d.contact_name } : null} dealId={d.id} />
          <ConfirmDialog
            open={archiveOpen}
            title={`Archive “${d.name}”?`}
            description="It leaves the board, the lists and the reports. Nothing is deleted — restore it any time from the Archived view on the Deals page."
            confirmLabel="Archive"
            busy={archiveBusy}
            onConfirm={() => void doArchive(false)}
            onClose={() => setArchiveOpen(false)}
          />
        </div>
      )}
    </Drawer>
  )
}
