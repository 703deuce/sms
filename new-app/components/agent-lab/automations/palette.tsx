'use client'

import { useMemo, useState } from 'react'
import { Blocks, Clock, GitFork, MousePointerClick, Move, Play, Search, Zap, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Catalog, StepDef, TriggerDef } from './types'
import { KIND_CHIP, STEP_ICON, stepKind, triggerIcon } from './ui'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

export type DragItem = { kind: 'step' | 'trigger'; type: string }

export type LibraryTabKey = 'starts' | 'actions' | 'logic' | 'timing'

/**
 * The library's tabs (the SlickText pattern): one tab per kind of block,
 * each opening with a one-line plain-English explainer of what that kind IS,
 * so a first-time builder learns the vocabulary while they pick. The same
 * tabs drive the persistent palette and the in-flow picker panel.
 */
export const LIBRARY_TABS: { key: LibraryTabKey; label: string; icon: LucideIcon; explainer: string }[] = [
  { key: 'starts', label: 'Starts', icon: Zap, explainer: 'Starts decide who enters this automation and when. Pick one and it becomes the start of the flow — you set its details right after.' },
  { key: 'actions', label: 'Actions', icon: Play, explainer: 'Actions do the work as each person moves through: send a message, update a record, book a time, or hand the job to your agent.' },
  { key: 'logic', label: 'Logic', icon: GitFork, explainer: 'Logic decides which way each person goes: check a condition and split into paths, run every match, split-test, wait for your OK, or end the run.' },
  { key: 'timing', label: 'Timing', icon: Clock, explainer: 'Timing pauses the run: for a set time, until a time of day, until a date on the record, until something happens, or until a condition turns true.' },
]

export function tabOfStep(s: StepDef): LibraryTabKey {
  if (s.group === 'Logic') return 'logic'
  if (s.group === 'Timing') return 'timing'
  return 'actions'
}

export const ACTION_GROUP_ORDER = ['Messages', 'Contact', 'Alerts', 'Calendar', 'Connect', 'Agent', 'Data']

/** One block as a tile: a big icon in its kind's tinted shape, name under it. Click adds; drag drops onto the canvas. */
export function StepTile({ s, onAdd, onDragItem }: {
  s: StepDef
  onAdd: (type: string) => void
  onDragItem?: (d: DragItem | null) => void
}) {
  const Icon = STEP_ICON[s.type] ?? Blocks
  return (
    <div
      role="button"
      tabIndex={0}
      draggable={!!onDragItem}
      onDragStart={onDragItem ? (e) => { e.dataTransfer.setData('text/plain', s.type); e.dataTransfer.effectAllowed = 'copy'; onDragItem({ kind: 'step', type: s.type }) } : undefined}
      onDragEnd={onDragItem ? () => onDragItem(null) : undefined}
      onClick={() => onAdd(s.type)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onAdd(s.type))}
      title={`${s.label} — ${s.description}`}
      className="group flex cursor-grab flex-col items-center gap-1.5 rounded-lg px-1 py-2 text-center transition-colors duration-200 hover:bg-muted/70 active:cursor-grabbing"
    >
      <span className={cn('grid size-11 shrink-0 place-items-center transition-transform duration-200 group-hover:scale-105', KIND_CHIP[stepKind(s.type)])}>
        <Icon className="size-5" />
      </span>
      <span className="line-clamp-2 text-[11.5px] leading-tight font-medium">{s.label}</span>
    </div>
  )
}

/** One start (trigger) as a tile, same treatment as a step tile. */
export function TriggerTile({ t, onPick, onDragItem }: {
  t: TriggerDef
  onPick: (type: string) => void
  onDragItem?: (d: DragItem | null) => void
}) {
  const Icon = triggerIcon(t.type)
  return (
    <div
      role="button"
      tabIndex={0}
      draggable={!!onDragItem}
      onDragStart={onDragItem ? (e) => { e.dataTransfer.setData('text/plain', t.type); e.dataTransfer.effectAllowed = 'copy'; onDragItem({ kind: 'trigger', type: t.type }) } : undefined}
      onDragEnd={onDragItem ? () => onDragItem(null) : undefined}
      onClick={() => onPick(t.type)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(t.type))}
      title={`${t.label} — ${t.description}`}
      className="group flex cursor-grab flex-col items-center gap-1.5 rounded-lg px-1 py-2 text-center transition-colors duration-200 hover:bg-muted/70 active:cursor-grabbing"
    >
      <span className={cn('grid size-11 shrink-0 place-items-center transition-transform duration-200 group-hover:scale-105', KIND_CHIP.start)}>
        <Icon className="size-5" />
      </span>
      <span className="line-clamp-2 text-[11.5px] leading-tight font-medium">{t.label}</span>
    </div>
  )
}

/** Tiles grouped by their catalog group, in the order given (appearance order for groups not listed). */
export function GroupedStepTiles({ list, order, onAdd, onDragItem }: {
  list: StepDef[]
  order?: string[]
  onAdd: (type: string) => void
  onDragItem?: (d: DragItem | null) => void
}) {
  const groups = useMemo(() => {
    const m = new Map<string, StepDef[]>()
    for (const s of list) m.set(s.group, [...(m.get(s.group) ?? []), s])
    const entries = [...m.entries()]
    if (order) entries.sort((a, b) => {
      const ia = order.indexOf(a[0]); const ib = order.indexOf(b[0])
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
    })
    return entries
  }, [list, order])
  return (
    <>
      {groups.map(([g, items]) => (
        <div key={g} className="py-1">
          <p className="px-2 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{g}</p>
          <div className="grid grid-cols-3 gap-0.5">
            {items.map((s) => <StepTile key={s.type} s={s} onAdd={onAdd} onDragItem={onDragItem} />)}
          </div>
        </div>
      ))}
    </>
  )
}

export function GroupedTriggerTiles({ list, onPick, onDragItem }: {
  list: TriggerDef[]
  onPick: (type: string) => void
  onDragItem?: (d: DragItem | null) => void
}) {
  const groups = useMemo(() => {
    const m = new Map<string, TriggerDef[]>()
    for (const t of list) m.set(t.group, [...(m.get(t.group) ?? []), t])
    return [...m.entries()]
  }, [list])
  return (
    <>
      {groups.map(([g, items]) => (
        <div key={g} className="py-1">
          <p className="px-2 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{g}</p>
          <div className="grid grid-cols-3 gap-0.5">
            {items.map((t) => <TriggerTile key={t.type} t={t} onPick={onPick} onDragItem={onDragItem} />)}
          </div>
        </div>
      ))}
    </>
  )
}

/**
 * The persistent components panel — the builder's block library, always on
 * screen next to the canvas, organised the way SlickText organises theirs:
 * tabs by kind (Starts / Actions / Logic / Timing), a teaching line at the
 * top of each tab, then a grid of icon tiles you can scan at a glance.
 *
 * - Click a tile to add it after the step you have selected (or at the end);
 *   click-to-add is the equal of dragging, not a fallback.
 * - Drag a tile onto the canvas: the step under the drop point lights up and
 *   the block lands right after it. Dragging a Start onto the canvas makes
 *   it the automation's start.
 * - App actions live one tap away in the footer: the full picker, which
 *   drills into the apps this customer has connected (and only those).
 */
export function Palette({ cat, onAdd, onPickTrigger, onOpenApps, onDragItem }: {
  cat: Catalog | null
  onAdd: (type: string) => void
  onPickTrigger: (type: string) => void
  onOpenApps: () => void
  onDragItem: (d: DragItem | null) => void
}) {
  const [tab, setTab] = useState<LibraryTabKey>('actions')
  const [q, setQ] = useState('')
  const ql = q.trim().toLowerCase()
  const searching = ql.length > 0
  const steps = useMemo(() => (cat?.steps ?? []).filter((s) => s.type !== 'app_action'), [cat])
  const triggers = useMemo(() => cat?.triggers ?? [], [cat])
  const match = (label: string, desc: string) => label.toLowerCase().includes(ql) || desc.toLowerCase().includes(ql)
  const stepResults = searching ? steps.filter((s) => match(s.label, s.description)) : []
  const trigResults = searching ? triggers.filter((t) => match(t.label, t.description)) : []
  const active = LIBRARY_TABS.find((t) => t.key === tab) ?? LIBRARY_TABS[1]
  return (
    <aside className="sticky top-3 hidden max-h-[calc(100vh-14rem)] w-72 shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs lg:flex" aria-label="Steps you can add">
      <div className="border-b border-border px-3.5 pt-3.5 pb-3">
        <p className="flex items-center gap-2 text-sm font-semibold"><Blocks className="size-4 text-primary" />Add steps</p>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] leading-snug text-muted-foreground">
          <span className="inline-flex items-center gap-1"><MousePointerClick className="size-3" />Click to add</span>
          <span className="inline-flex items-center gap-1"><Move className="size-3" />or drag onto the flow</span>
        </p>
        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-border bg-background px-2.5">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search steps and starts…" className="border-0 shadow-none dark:bg-transparent px-0 py-0 h-8 w-full bg-transparent text-[13px] outline-none placeholder:text-muted-foreground" aria-label="Search the library" />
        </div>
      </div>
      {!searching && (
        <div role="tablist" aria-label="Kinds of blocks" className="flex border-b border-border px-1.5">
          {LIBRARY_TABS.map((t) => (
            <Button variant="custom"
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                '-mb-px flex flex-1 items-center justify-center gap-1 border-b-2 px-1 py-2 text-[12px] font-medium transition-colors',
                tab === t.key ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              <t.icon className={cn('size-3.5', tab === t.key && 'text-primary')} />
              {t.label}
            </Button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
        {!cat && [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="mx-1.5 my-1 h-16 animate-pulse rounded-lg bg-muted" />)}
        {cat && searching && (
          <>
            {stepResults.length > 0 && (
              <div className="py-1">
                <p className="px-2 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Steps · {stepResults.length}</p>
                <div className="grid grid-cols-3 gap-0.5">
                  {stepResults.map((s) => <StepTile key={s.type} s={s} onAdd={onAdd} onDragItem={onDragItem} />)}
                </div>
              </div>
            )}
            {trigResults.length > 0 && (
              <div className="py-1">
                <p className="px-2 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Starts · {trigResults.length}</p>
                <div className="grid grid-cols-3 gap-0.5">
                  {trigResults.map((t) => <TriggerTile key={t.type} t={t} onPick={onPickTrigger} onDragItem={onDragItem} />)}
                </div>
              </div>
            )}
            {stepResults.length === 0 && trigResults.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">Nothing matches “{q}”.</p>}
          </>
        )}
        {cat && !searching && (
          <>
            <div className="px-2 pt-2 pb-1">
              <p className="flex items-center gap-2 text-[13px] font-semibold">
                <span className={cn('grid size-6 place-items-center', KIND_CHIP[tab === 'starts' ? 'start' : tab === 'logic' ? 'logic' : tab === 'timing' ? 'timing' : 'action'])}><active.icon className="size-3.5" /></span>
                {active.label}
              </p>
              <p className="mt-1.5 text-[12px] leading-snug text-muted-foreground">{active.explainer}</p>
            </div>
            {tab === 'starts' && <GroupedTriggerTiles list={triggers} onPick={onPickTrigger} onDragItem={onDragItem} />}
            {tab === 'actions' && <GroupedStepTiles list={steps.filter((s) => tabOfStep(s) === 'actions')} order={ACTION_GROUP_ORDER} onAdd={onAdd} onDragItem={onDragItem} />}
            {tab === 'logic' && <GroupedStepTiles list={steps.filter((s) => tabOfStep(s) === 'logic')} onAdd={onAdd} onDragItem={onDragItem} />}
            {tab === 'timing' && <GroupedStepTiles list={steps.filter((s) => tabOfStep(s) === 'timing')} onAdd={onAdd} onDragItem={onDragItem} />}
          </>
        )}
      </div>
      <Button variant="custom"
        type="button"
        onClick={onOpenApps}
        className="border-t border-border bg-muted/40 px-3.5 py-3 text-left transition-colors hover:bg-accent/60"
      >
        <span className="block text-[13px] font-medium">Use one of your apps</span>
        <span className="block text-[11.5px] leading-snug text-muted-foreground">Gmail, Slack, your CRM and every other app you have connected — pick an action or a lookup.</span>
      </Button>
    </aside>
  )
}
