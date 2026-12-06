'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Bot, Check, Loader2, Search, Zap } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { auto } from './api'
import { appsBySlug, ConnectButton, ConnectedBadge, searchApps, useConnected, type AppRow } from './connect'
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-1.5">
      <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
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

/**
 * The step picker: built-in steps, then every app (all Composio toolkits, searchable), with Connect inline.
 * `mode="trigger"` picks what starts the automation. The footer always offers "Ask your agent", because it can do more than any list.
 */
export function Picker({ open, onOpenChange, mode, cat, onPick, onAsk }: {
  open: boolean; onOpenChange: (o: boolean) => void; mode: 'step' | 'trigger'; cat: Catalog | null; onPick: (p: Pick) => void; onAsk: (q: string) => void
}) {
  const [q, setQ] = useState('')
  const [app, setApp] = useState<AppRow | null>(null)
  const conn = useConnected()
  const [apps, setApps] = useState<AppRow[]>([])
  const [loadingApps, setLoadingApps] = useState(false)
  const [connectedRows, setConnectedRows] = useState<AppRow[]>([])

  useEffect(() => {
    if (!open) {
      setQ('')
      setApp(null)
    }
  }, [open])
  useEffect(() => {
    if (!open) return
    void appsBySlug(conn.connected).then(setConnectedRows)
  }, [open, conn.connected])
  useEffect(() => {
    if (!open || app) return
    const t = setTimeout(() => {
      setLoadingApps(true)
      searchApps(q.trim(), q.trim() ? 14 : 12).then((r) => setApps(r.items)).catch(() => setApps([])).finally(() => setLoadingApps(false))
    }, q ? 180 : 0)
    return () => clearTimeout(t)
  }, [q, open, app])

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
  const shownApps = useMemo(() => {
    if (ql) return apps
    const seen = new Set<string>()
    return [...connectedRows, ...apps].filter((a) => (seen.has(a.slug) ? false : (seen.add(a.slug), true))).slice(0, 14)
  }, [apps, connectedRows, ql])

  const nothing = ql && !stepGroups.length && !trigGroups.length && !shownApps.length && !loadingApps
  const pick = (p: Pick) => {
    onPick(p)
    onOpenChange(false)
  }

  const appsSection = shownApps.length > 0 && (
    <Section title={ql ? 'Apps' : `Apps${conn.connected.length ? '' : ' you can connect'}`}>
      {shownApps.map((a) => {
        const on = conn.isConnected(a.slug)
        return <Row key={a.slug} title={a.name} desc={a.description || a.categories.join(', ')} onClick={() => setApp(a)} right={on ? <ConnectedBadge /> : <span className="text-xs text-muted-foreground">Connect</span>} />
      })}
      {!ql && <p className="px-2.5 py-2 text-meta text-muted-foreground">Search to find any of the 1,900+ apps you can connect.</p>}
    </Section>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(40rem,88vh)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">{mode === 'trigger' ? 'Choose what starts this' : 'Add a step'}</DialogTitle>
        <DialogDescription className="sr-only">Search built-in steps and every app you can connect.</DialogDescription>
        {app ? (
          <AppView app={app} mode={mode} connected={conn.isConnected(app.slug)} onBack={() => setApp(null)} onConnected={conn.reload} onPick={pick} />
        ) : (
          <>
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <Search className="size-4 text-muted-foreground" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === 'trigger' ? 'What should start this? Search events and apps…' : 'Search steps and apps (Gmail, Slack, HubSpot, Facebook…)'} className="h-8 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm" />
              {loadingApps && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
            </div>
            <div className="flex-1 overflow-y-auto px-2 py-1">
              {(mode === 'trigger' ? trigGroups : stepGroups).slice(0, 2).map(([g, list]) => <GroupRows key={g} g={g} list={list as never} mode={mode} pick={pick} />)}
              {appsSection}
              {(mode === 'trigger' ? trigGroups : stepGroups).slice(2).map(([g, list]) => <GroupRows key={g} g={g} list={list as never} mode={mode} pick={pick} />)}
              {nothing && <p className="px-3 py-8 text-center text-sm text-muted-foreground">Nothing matches “{q}”.</p>}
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

function AppView({ app, mode, connected, onBack, onConnected, onPick }: { app: AppRow; mode: 'step' | 'trigger'; connected: boolean; onBack: () => void; onConnected: () => void; onPick: (p: Pick) => void }) {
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
        {connected ? <ConnectedBadge /> : <ConnectButton app={app} onDone={onConnected} />}
      </div>
      {!connected && <p className="border-b border-border bg-muted/40 px-4 py-2 text-meta text-muted-foreground">This uses your own {app.name} account. Connect it to run this step; you can build the rest first.</p>}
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
