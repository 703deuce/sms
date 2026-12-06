'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Bot, Search, Zap } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { auto } from './api'
import { appsBySlug, ConnectedBadge, useConnected, type AppRow } from './connect'
import type { Catalog, StepDef, Trigger, TriggerDef } from './types'
import { APP_ICON, STEP_ICON } from './ui'

export type Pick =
  | { kind: 'step'; type: string; config?: Record<string, unknown>; name?: string }
  | { kind: 'trigger'; trigger: Trigger }

type Tool = { slug: string; name: string; description: string; read: boolean }
type Trig = { slug: string; name: string; description: string; config_fields?: unknown[] }

function Row({ icon: Icon, title, desc, right, onClick, letter }: { icon?: React.ComponentType<{ className?: string }>; title: string; desc?: string; right?: React.ReactNode; onClick?: () => void; letter?: string }) {
  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => onClick && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick())}
      className={cn('flex items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-300 max-md:min-h-11', onClick && 'cursor-pointer hover:bg-muted/70')}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">
        {Icon ? <Icon className="size-4" /> : <span className="text-xs font-semibold uppercase">{letter ?? title[0]}</span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        {desc && <span className="block truncate text-meta text-muted-foreground">{desc}</span>}
      </span>
      {right}
    </div>
  )
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="py-1.5">
      <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      {hint && <p className="px-2.5 pb-1.5 text-meta text-muted-foreground">{hint}</p>}
      {children}
    </div>
  )
}

function GroupRows({ g, list, mode, pick }: { g: string; list: (StepDef | TriggerDef)[]; mode: 'step' | 'trigger'; pick: (p: Pick) => void }) {
  return (
    <Section title={g}>
      {list.map((d) => (
        <Row
          key={d.type}
          icon={mode === 'step' ? STEP_ICON[d.type] ?? Zap : Zap}
          title={d.label}
          desc={d.description}
          onClick={() => pick(mode === 'step' ? { kind: 'step', type: d.type } : { kind: 'trigger', trigger: { type: d.type } })}
        />
      ))}
    </Section>
  )
}

/** "sales & crm" → "Sales & CRM"-ish display label: plain title case, kept stable so groups don't reshuffle. */
function categoryLabel(c: string): string {
  return c.replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function primaryCategory(a: AppRow): string {
  return categoryLabel(a.categories?.[0] ?? 'Other apps')
}

/**
 * One of the customer's top connected apps, as a tile: accent icon tile,
 * name, and what kind of app it is. The top group is the connected list in
 * the order the service returns it (the customer's own apps, most relevant
 * first) — never the full catalog.
 */
function TopTile({ a, onClick }: { a: AppRow; onClick: () => void }) {
  const Icon = APP_ICON[a.slug]
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 items-center gap-3 rounded-lg border border-border bg-card p-3 text-left transition-all duration-300 hover:border-primary/40 hover:shadow-glow max-md:min-h-11"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
        {Icon ? <Icon className="size-5" /> : <span className="text-sm font-semibold uppercase">{a.name[0]}</span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{a.name}</span>
        <span className="block truncate text-meta text-muted-foreground">{primaryCategory(a)}</span>
      </span>
    </button>
  )
}

/**
 * The step / trigger picker. Built-in steps first, then the apps THIS
 * customer has connected — and only those. Connecting happens once, on the
 * Connections page; there is deliberately no connect button or connect CTA
 * anywhere in here, and an app that isn't connected simply does not appear.
 *
 * The connected apps are organized, never a raw flat list: the customer's
 * top apps (the connected list in the order the service returns it) as
 * tiles first, then every connected app grouped by the category the apps
 * endpoint returns for it. Search filters across name, slug, description
 * and category, over the connected apps only.
 * The footer always offers "Ask your agent", because it can do more than any list.
 */
export function Picker({ open, onOpenChange, mode, cat, onPick, onAsk }: {
  open: boolean; onOpenChange: (o: boolean) => void; mode: 'step' | 'trigger'; cat: Catalog | null; onPick: (p: Pick) => void; onAsk: (q: string) => void
}) {
  const [q, setQ] = useState('')
  const [app, setApp] = useState<AppRow | null>(null)
  const conn = useConnected()
  const [connectedRows, setConnectedRows] = useState<AppRow[]>([])

  useEffect(() => {
    if (!open) {
      setQ('')
      setApp(null)
    }
  }, [open])

  // The customer's usable apps: connected accounts (plus no-auth toolkits the
  // service reports as usable), in the service's own order. Expired
  // connections are not usable, so they don't appear. Catalog rows are
  // fetched for exactly those slugs and re-ordered back to the service's
  // order — appsBySlug returns catalog order, which is not the customer's.
  const usableSlugs = useMemo(() => [...new Set([...conn.connected, ...conn.no_auth].map((s) => s.toLowerCase()))], [conn.connected, conn.no_auth])
  useEffect(() => {
    if (!open || !usableSlugs.length) {
      if (conn.ready) setConnectedRows([])
      return
    }
    let live = true
    void appsBySlug(usableSlugs).then((rows) => {
      if (!live) return
      const bySlug = new Map(rows.map((r) => [r.slug.toLowerCase(), r]))
      setConnectedRows(usableSlugs.map((s) => bySlug.get(s)).filter((r): r is AppRow => !!r))
    })
    return () => {
      live = false
    }
  }, [open, usableSlugs, conn.ready])

  const ql = q.trim().toLowerCase()
  const steps = useMemo(() => {
    const list = (cat?.steps ?? []).filter((s) => s.type !== 'app_action')
    return ql ? list.filter((s) => s.label.toLowerCase().includes(ql) || s.description.toLowerCase().includes(ql) || s.type.includes(ql)) : list
  }, [cat, ql])
  const stepGroups = useMemo(() => {
    const m = new Map<string, StepDef[]>()
    for (const s of steps) m.set(s.group, [...(m.get(s.group) ?? []), s])
    return [...m.entries()]
  }, [steps])
  const triggers = useMemo(() => {
    const list = (cat?.triggers ?? []).filter((t) => t.type !== 'app_event')
    return ql ? list.filter((t) => t.label.toLowerCase().includes(ql) || t.description.toLowerCase().includes(ql) || t.group.toLowerCase().includes(ql)) : list
  }, [cat, ql])
  const trigGroups = useMemo(() => {
    const m = new Map<string, TriggerDef[]>()
    for (const t of triggers) m.set(t.group, [...(m.get(t.group) ?? []), t])
    return [...m.entries()]
  }, [triggers])

  // Search runs over the connected apps only: name, slug, description, category.
  const matchedApps = useMemo(() => {
    if (!ql) return connectedRows
    return connectedRows.filter(
      (a) =>
        a.name.toLowerCase().includes(ql) ||
        a.slug.toLowerCase().includes(ql) ||
        (a.description ?? '').toLowerCase().includes(ql) ||
        (a.categories ?? []).some((c) => c.toLowerCase().includes(ql)),
    )
  }, [connectedRows, ql])

  const topApps = useMemo(() => connectedRows.slice(0, 6), [connectedRows])
  // Every connected app, grouped by its primary category (the first category
  // the endpoint returns). Groups are ordered by how many of the customer's
  // apps they hold, then by name, so the order is stable between opens.
  const appGroups = useMemo(() => {
    const m = new Map<string, AppRow[]>()
    for (const a of connectedRows) m.set(primaryCategory(a), [...(m.get(primaryCategory(a)) ?? []), a])
    return [...m.entries()].sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0]))
  }, [connectedRows])

  const nothing = ql && !stepGroups.length && !trigGroups.length && !matchedApps.length && conn.ready
  const pick = (p: Pick) => {
    onPick(p)
    onOpenChange(false)
  }

  const appsSection = app ? null : !conn.ready ? (
    <Section title="Your apps">
      <div className="space-y-2 px-2.5 py-1">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
    </Section>
  ) : connectedRows.length === 0 ? (
    <Section title="Your apps">
      <p className="mx-2.5 rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
        No apps are connected yet, so there are no app {mode === 'trigger' ? 'events' : 'actions'} to pick. Apps you connect on the Connections page appear here automatically.
      </p>
    </Section>
  ) : ql ? (
    matchedApps.length > 0 && (
      <Section title={`Your apps · ${matchedApps.length} ${matchedApps.length === 1 ? 'match' : 'matches'}`}>
        {matchedApps.map((a) => (
          <Row key={a.slug} title={a.name} desc={a.description || primaryCategory(a)} onClick={() => setApp(a)} right={<ConnectedBadge />} />
        ))}
      </Section>
    )
  ) : (
    <>
      <Section title="Your top apps" hint="The apps you have connected, most relevant first.">
        <div className="grid grid-cols-1 gap-2 px-2.5 sm:grid-cols-2">
          {topApps.map((a) => (
            <TopTile key={a.slug} a={a} onClick={() => setApp(a)} />
          ))}
        </div>
      </Section>
      {appGroups.map(([g, list]) => (
        <Section key={g} title={g}>
          {list.map((a) => (
            <Row key={a.slug} title={a.name} desc={a.description || (a.categories ?? []).slice(1).map(categoryLabel).join(', ')} onClick={() => setApp(a)} right={<ConnectedBadge />} />
          ))}
        </Section>
      ))}
    </>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(40rem,88vh)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">{mode === 'trigger' ? 'Choose what starts this' : 'Add a step'}</DialogTitle>
        <DialogDescription className="sr-only">Search built-in steps and the apps you have connected.</DialogDescription>
        {app ? (
          <AppView app={app} mode={mode} onBack={() => setApp(null)} onPick={pick} />
        ) : (
          <>
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <Search className="size-4 text-muted-foreground" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === 'trigger' ? 'What should start this? Search events and your apps…' : 'Search steps and your apps (Gmail, Slack, HubSpot…)'} className="h-8 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm" />
            </div>
            <div className="flex-1 overflow-y-auto px-2 py-1">
              {(mode === 'trigger' ? trigGroups : stepGroups).slice(0, 2).map(([g, list]) => <GroupRows key={g} g={g} list={list as never} mode={mode} pick={pick} />)}
              {appsSection}
              {(mode === 'trigger' ? trigGroups : stepGroups).slice(2).map(([g, list]) => <GroupRows key={g} g={g} list={list as never} mode={mode} pick={pick} />)}
              {nothing && <p className="px-3 py-8 text-center text-sm text-muted-foreground">Nothing you have matches “{q}”.</p>}
            </div>
            <button
              type="button"
              onClick={() => {
                onOpenChange(false)
                onAsk(q.trim())
              }}
              className="flex items-center gap-3 border-t border-border bg-muted/40 px-4 py-3 text-left transition-colors hover:bg-accent/60 max-md:min-h-11"
            >
              <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
                <Bot className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{ql ? `Ask your agent to do “${q.trim()}”` : 'Ask your agent to do this'}</span>
                <span className="block text-meta text-muted-foreground">It can use the web, your apps, a terminal and more. It adds the right step for you.</span>
              </span>
            </button>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function AppView({ app, mode, onBack, onPick }: { app: AppRow; mode: 'step' | 'trigger'; onBack: () => void; onPick: (p: Pick) => void }) {
  const [tools, setTools] = useState<Tool[] | null>(null)
  const [trigs, setTrigs] = useState<{ items: Trig[]; native: boolean; fallback: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => {
    setErr(null)
    auto<{ tools: Tool[] }>(`composio/tools?toolkit=${encodeURIComponent(app.slug)}`).then((d) => setTools(d.tools)).catch((e) => setErr(e.message))
    if (mode === 'trigger') auto<{ items: Trig[]; native: boolean; fallback: string }>(`composio/triggers?toolkit=${encodeURIComponent(app.slug)}`).then(setTrigs).catch(() => setTrigs({ items: [], native: false, fallback: '' }))
  }, [app.slug, mode])
  const ql = q.trim().toLowerCase()
  const list = (tools ?? []).filter((t) => !t.slug.includes('DEPRECATED') && (!ql || t.name.toLowerCase().includes(ql) || t.description.toLowerCase().includes(ql)))
  const reads = list.filter((t) => t.read)
  const writes = list.filter((t) => !t.read)
  const Icon = APP_ICON[app.slug]
  return (
    <>
      <div className="flex items-center gap-3 border-b border-border px-3 py-3">
        <button type="button" onClick={onBack} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11" aria-label="Back">
          <ArrowLeft className="size-4" />
        </button>
        <span className="grid size-8 place-items-center rounded-md bg-accent text-accent-foreground">{Icon ? <Icon className="size-4" /> : <span className="text-xs font-semibold uppercase">{app.name[0]}</span>}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{app.name}</p>
          <p className="truncate text-meta text-muted-foreground">{app.description}</p>
        </div>
        <ConnectedBadge />
      </div>
      <div className="border-b border-border px-4 py-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${app.name} actions…`} className="h-8 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm" />
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-1">
        {err && <p className="px-3 py-6 text-sm text-destructive">{err}</p>}
        {!tools && !err && <div className="space-y-2 p-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />)}</div>}
        {mode === 'trigger' && trigs && (
          <Section title={trigs.native ? 'When this happens in the app' : 'No event trigger in this app'}>
            {trigs.items.map((t) => (
              <Row key={t.slug} icon={Zap} title={t.name} desc={t.description} onClick={() => onPick({ kind: 'trigger', trigger: { type: 'app_event', toolkit: app.slug, mode: 'native', trigger_slug: t.slug, trigger_config: {} } })} />
            ))}
            {!trigs.items.length && <p className="px-2.5 pb-1 text-meta text-muted-foreground">{app.name} has no event trigger of its own, so I check for new items every few minutes instead. Pick the list to watch:</p>}
            {trigs.items.length > 0 && <p className="px-2.5 pt-2 pb-1 text-meta text-muted-foreground">Or check for new items every few minutes:</p>}
            {reads.slice(0, 40).map((t) => (
              <Row key={t.slug} title={`New item in: ${t.name}`} desc={t.description} letter="↻" onClick={() => onPick({ kind: 'trigger', trigger: { type: 'app_event', toolkit: app.slug, mode: 'poll', poll_tool: t.slug, poll_args: {}, items_path: '', id_path: 'id', interval_minutes: 5, contact: {} } })} />
            ))}
          </Section>
        )}
        {mode === 'step' && (
          <>
            {writes.length > 0 && (
              <Section title="Do something">
                {writes.map((t) => <Row key={t.slug} title={t.name} desc={t.description} letter={app.name[0]} onClick={() => onPick({ kind: 'step', type: 'app_action', config: { toolkit: app.slug, tool: t.slug, arguments: {} }, name: `${app.name}: ${t.name}` })} />)}
              </Section>
            )}
            {reads.length > 0 && (
              <Section title="Look something up">
                {reads.map((t) => <Row key={t.slug} title={t.name} desc={t.description} letter={app.name[0]} onClick={() => onPick({ kind: 'step', type: 'app_action', config: { toolkit: app.slug, tool: t.slug, arguments: {} }, name: `${app.name}: ${t.name}` })} />)}
              </Section>
            )}
          </>
        )}
        {tools && !list.length && mode === 'step' && <p className="px-3 py-8 text-center text-sm text-muted-foreground">No actions match. Ask your agent: it can often do it another way.</p>}
      </div>
    </>
  )
}
