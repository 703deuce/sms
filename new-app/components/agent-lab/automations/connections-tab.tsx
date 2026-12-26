'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, Loader2, Search, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { useAgentPanel } from './agent-panel'
import { auto, useAuto } from './api'
import { AiKeySection } from './ai-key-card'
import { appsBySlug, ConnectButton, ConnectedBadge, searchApps, useConnected, type AppRow } from './connect'
import type { Suggestion } from './types'
import { APP_ICON, STEP_LABEL } from './ui'
import { useCatalog } from './use-catalog'
import { Input } from '@/components/ui/input'

function AppTile({ icon: I, name }: { icon?: React.ComponentType<{ className?: string }>; name: string }) {
  return <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">{I ? <I className="size-5" /> : <span className="text-sm font-semibold uppercase">{name[0]}</span>}</span>
}

export function ConnectionsTab() {
  const cat = useCatalog()
  const panel = useAgentPanel()
  const conn = useConnected()
  const [mine, setMine] = useState<AppRow[]>([])
  const [q, setQ] = useState('')
  const [found, setFound] = useState<AppRow[]>([])
  const [total, setTotal] = useState(0)
  const [searching, setSearching] = useState(false)
  useEffect(() => void appsBySlug(conn.connected).then(setMine), [conn.connected])
  useEffect(() => {
    const t = setTimeout(() => {
      setSearching(true)
      searchApps(q.trim(), q.trim() ? 18 : 12).then((r) => { setFound(r.items); setTotal(r.total) }).catch(() => setFound([])).finally(() => setSearching(false))
    }, q ? 200 : 0)
    return () => clearTimeout(t)
  }, [q])
  const use = (name: string, extra = '') => panel.ask({ title: `Use ${name}`, context: `The owner wants an automation that uses ${name}.${extra}`, prompt: `Build an automation that uses ${name}: `, chips: [] })
  const trigLabel = (id: string) => cat?.triggers.find((t) => t.type === id)?.label ?? id
  const connectedSet = new Set(conn.connected)
  const others = found.filter((a) => !connectedSet.has(a.slug))

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-semibold">Built into Transovo</h2>
          <p className="text-[13px] text-muted-foreground">Always available. No setup, no sign-in.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {!cat && [0, 1, 2].map((i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
          {(cat?.apps ?? []).map((a) => (
            <div key={a.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
              <div className="flex items-start gap-3">
                <AppTile icon={APP_ICON[a.icon]} name={a.label} />
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{a.label}</p><p className="text-[13px] text-muted-foreground">{a.blurb}</p></div>
                <ConnectedBadge />
              </div>
              <dl className="grid gap-1 text-[13px]">
                {a.triggers.length > 0 && <div className="flex gap-2"><dt className="w-14 shrink-0 text-muted-foreground">Starts</dt><dd>{a.triggers.slice(0, 3).map(trigLabel).join(', ')}{a.triggers.length > 3 ? ` +${a.triggers.length - 3}` : ''}</dd></div>}
                {a.actions.length > 0 && <div className="flex gap-2"><dt className="w-14 shrink-0 text-muted-foreground">Can do</dt><dd>{a.actions.map((x) => STEP_LABEL[x] ?? x).join(', ')}</dd></div>}
              </dl>
              <Button variant="outline" size="sm" onClick={() => use(a.label)} className="self-start max-md:h-11"><Sparkles className="size-3.5 text-primary" />Use this in an automation</Button>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><h2 className="text-sm font-semibold">Your apps</h2><p className="text-[13px] text-muted-foreground">Connected with your own accounts. Automations act as you, never as us.</p></div>
          <Link href="/app/agent-lab/connections" className="text-[13px] font-medium text-primary hover:underline">Manage connections</Link>
        </div>
        {!conn.ready ? <Skeleton className="h-24 rounded-xl" /> : mine.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No apps connected yet. Find one below and press Connect.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {mine.map((a) => <MyApp key={a.slug} app={a} expired={conn.expired.includes(a.slug)} onUse={() => use(a.name)} onChanged={conn.reload} />)}
          </div>
        )}
      </section>

      <AiKeySection />

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-sm font-semibold">Connect another app</h2><p className="text-[13px] text-muted-foreground">{total ? `${total.toLocaleString()} apps` : 'Over 1,900 apps'} you can use in an automation.</p></div>
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search apps (Facebook, HubSpot, Notion…)" className="h-9 w-full rounded-[var(--radius-control)] border border-border bg-background pr-9 pl-9 text-sm outline-none focus:border-primary max-md:h-11 max-md:text-base" />
            {searching && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
          </div>
        </div>
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {others.map((a) => (
            <li key={a.slug} className="flex items-center gap-3 px-4 py-3">
              <AppTile name={a.name} />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{a.name}</p><p className="truncate text-[13px] text-muted-foreground">{a.description}</p></div>
              <ConnectButton app={a} onDone={conn.reload} />
            </li>
          ))}
          {!others.length && !searching && <li className="px-4 py-8 text-center text-sm text-muted-foreground">No app matches “{q}”. Ask your agent: it may be able to do it another way.</li>}
        </ul>
      </section>
    </div>
  )
}

type Trig = { slug: string; name: string }
type Tool = { slug: string; name: string; read: boolean }

function MyApp({ app, expired, onUse, onChanged }: { app: AppRow; expired: boolean; onUse: () => void; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [d, setD] = useState<{ trigs: Trig[]; tools: Tool[]; native: boolean } | null>(null)
  useEffect(() => {
    if (!open || d) return
    Promise.all([
      auto<{ items: Trig[]; native: boolean }>(`composio/triggers?toolkit=${app.slug}`).catch(() => ({ items: [], native: false })),
      auto<{ tools: Tool[] }>(`composio/tools?toolkit=${app.slug}`).catch(() => ({ tools: [] })),
    ]).then(([t, k]) => setD({ trigs: t.items, tools: k.tools, native: t.native }))
  }, [open, d, app.slug])
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <AppTile name={app.name} />
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{app.name}</p><p className="line-clamp-2 text-[13px] text-muted-foreground">{app.description}</p></div>
        {expired ? <ConnectButton app={{ ...app }} onDone={onChanged} /> : <ConnectedBadge />}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={onUse} className="max-md:h-11"><Sparkles className="size-3.5 text-primary" />Use this in an automation</Button>
        <Button variant="custom" type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground max-md:min-h-11">What it can do<ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} /></Button>
      </div>
      {open && (
        <div className="grid gap-2 border-t border-border pt-3 text-[13px]">
          {!d ? <Skeleton className="h-10 rounded-lg" /> : (
            <>
              <p><span className="text-muted-foreground">Starts when: </span>{d.trigs.length ? d.trigs.slice(0, 5).map((t) => t.name).join(', ') : 'no live events, so your agent checks for new items every few minutes'}</p>
              <p><span className="text-muted-foreground">Can: </span>{d.tools.slice(0, 8).map((t) => t.name).join(', ')}{d.tools.length > 8 ? ` and ${d.tools.length - 8} more` : ''}</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export function SuggestionsTab() {
  const panel = useAgentPanel()
  const conn = useConnected()
  const key = conn.connected.join(',')
  const s = useAuto<{ items: Suggestion[] }>(conn.ready ? `suggestions?connected=${encodeURIComponent(key)}` : null, ['automation.updated'])
  const items = s.data?.items ?? []
  const [need, setNeed] = useState<Record<string, AppRow>>({})
  const requires = useMemo(() => [...new Set(items.flatMap((i) => i.requires ?? []))], [items])
  useEffect(() => void appsBySlug(requires).then((r) => setNeed(Object.fromEntries(r.map((a) => [a.slug, a])))), [requires.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => {
    const m = new Map<string, Suggestion[]>()
    for (const i of items) m.set(i.kind === 'app' ? 'For your connected apps' : i.category, [...(m.get(i.kind === 'app' ? 'For your connected apps' : i.category) ?? []), i])
    return [...m.entries()].sort(([a], [b]) => (a.startsWith('For your') ? -1 : b.startsWith('For your') ? 1 : a.localeCompare(b)))
  }, [items])
  if (!s.data && s.loading) return <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}</div>
  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-2xl text-sm text-muted-foreground">Starting points chosen for the apps you have connected. Press one and your agent sets it up, shows you the steps, and tests it before anything goes live.</p>
      {s.error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <span>Couldn’t load suggestions: {s.error}</span>
          <Button variant="outline" size="sm" onClick={() => void s.reload()} className="max-md:h-11">Try again</Button>
        </div>
      )}
      {groups.map(([title, list]) => (
        <section key={title} className="flex flex-col gap-3">
          <h2 className="text-[13px] font-semibold text-muted-foreground">{title}</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {list.map((i) => {
              const missing = (i.requires ?? []).filter((r) => !conn.isConnected(r))
              return (
                <div key={i.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
                  <div><p className="text-sm font-semibold">{i.title}</p><p className="mt-1 text-[13px] text-foreground/80">{i.outcome}</p></div>
                  <p className="line-clamp-3 text-meta text-muted-foreground">{i.summary}</p>
                  {missing.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 p-2">
                      <span className="text-meta text-muted-foreground">Needs</span>
                      {missing.map((m) => need[m] ? <ConnectButton key={m} app={need[m]} onDone={conn.reload} size="xs" /> : <span key={m} className="text-meta">{m}</span>)}
                    </div>
                  )}
                  <div className="mt-auto flex items-center justify-between gap-2">
                    <span className="flex flex-wrap gap-1">{(i.channels ?? []).map((c) => <span key={c} className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground">{c}</span>)}</span>
                    <Button size="sm" onClick={() => panel.ask({ title: i.title, context: `The owner picked the suggestion “${i.title}”.`, prompt: i.prompt, send: true, chips: [] })} className="max-md:h-11">{i.ready === false ? <Sparkles className="size-3.5" /> : <Check className="size-3.5" />}Set it up</Button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      ))}
      {!groups.length && !s.error && <p className="py-10 text-center text-sm text-muted-foreground">You already have everything suggested. Ask your agent for something new.</p>}
    </div>
  )
}
