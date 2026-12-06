'use client'

import { useMemo, useState } from 'react'
import { Blocks, MousePointerClick, Move, Plus, Search } from 'lucide-react'
import type { Catalog } from './types'
import { STEP_ICON } from './ui'

/**
 * The persistent components panel — the builder's block library, always on
 * screen next to the canvas (the pattern every serious builder uses:
 * SlickText's left palette, GoHighLevel's Triggers & Actions sidebar).
 *
 * - Every built-in block, grouped the way the catalog groups it, each row
 *   self-explaining: icon + name + one-line description (GHL/SlickText rows).
 * - Click adds the block after the step you have selected (or at the end) —
 *   click-to-add is the equal of dragging, not a fallback (Zapier's lesson:
 *   the add affordance must be obvious, so ours is also always visible on
 *   every connector on the canvas itself).
 * - Drag a row onto the canvas: the step under the drop point lights up and
 *   the block lands right after it (GHL's highlighted-placeholder drop).
 * - App actions live one tap away in the footer: the full picker, which
 *   drills into the apps this customer has connected (and only those).
 */
export function Palette({ cat, onAdd, onOpenApps, onDragType }: {
  cat: Catalog | null
  onAdd: (type: string) => void
  onOpenApps: () => void
  onDragType: (type: string | null) => void
}) {
  const [q, setQ] = useState('')
  const groups = useMemo(() => {
    const ql = q.trim().toLowerCase()
    const list = (cat?.steps ?? []).filter((s) => s.type !== 'app_action' && (!ql || s.label.toLowerCase().includes(ql) || s.description.toLowerCase().includes(ql)))
    const m = new Map<string, typeof list>()
    for (const s of list) m.set(s.group, [...(m.get(s.group) ?? []), s])
    return [...m.entries()]
  }, [cat, q])
  return (
    <aside className="sticky top-3 hidden max-h-[calc(100vh-14rem)] w-64 shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs lg:flex" aria-label="Steps you can add">
      <div className="border-b border-border px-3.5 pt-3.5 pb-3">
        <p className="flex items-center gap-2 text-sm font-semibold"><Blocks className="size-4 text-primary" />Add steps</p>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] leading-snug text-muted-foreground">
          <span className="inline-flex items-center gap-1"><MousePointerClick className="size-3" />Click to add</span>
          <span className="inline-flex items-center gap-1"><Move className="size-3" />or drag onto the flow</span>
        </p>
        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-border bg-background px-2.5">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search steps…" className="h-8 w-full bg-transparent text-[13px] outline-none placeholder:text-muted-foreground" aria-label="Search steps" />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
        {!cat && [0, 1, 2, 3, 4].map((i) => <div key={i} className="mx-1.5 my-1 h-11 animate-pulse rounded-lg bg-muted" />)}
        {groups.map(([g, list]) => (
          <div key={g} className="py-1">
            <p className="px-2 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{g}</p>
            {list.map((s) => {
              const Icon = STEP_ICON[s.type] ?? Blocks
              return (
                <div
                  key={s.type}
                  role="button"
                  tabIndex={0}
                  draggable
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', s.type); e.dataTransfer.effectAllowed = 'copy'; onDragType(s.type) }}
                  onDragEnd={() => onDragType(null)}
                  onClick={() => onAdd(s.type)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onAdd(s.type))}
                  title={`${s.label} — click to add, or drag it onto the flow`}
                  className="group mx-0.5 flex cursor-grab items-center gap-2.5 rounded-lg px-2 py-2 transition-colors duration-200 hover:bg-muted/70 active:cursor-grabbing"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground"><Icon className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{s.label}</span>
                    <span className="block truncate text-[11.5px] text-muted-foreground">{s.description}</span>
                  </span>
                  <Plus className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:text-primary group-hover:opacity-100" />
                </div>
              )
            })}
          </div>
        ))}
        {cat && groups.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">No step matches “{q}”.</p>}
      </div>
      <button
        type="button"
        onClick={onOpenApps}
        className="border-t border-border bg-muted/40 px-3.5 py-3 text-left transition-colors hover:bg-accent/60"
      >
        <span className="block text-[13px] font-medium">Use one of your apps</span>
        <span className="block text-[11.5px] leading-snug text-muted-foreground">Gmail, Slack, your CRM and every other app you have connected — pick an action or a lookup.</span>
      </button>
    </aside>
  )
}
