'use client'

import Link from 'next/link'
import { Suspense, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArrowUp, Bot, ChevronRight, Droplets, Plug, Plus, Search, Sparkles, Workflow, Zap } from 'lucide-react'
import { StatStrip } from '@/components/app/hero-header'
import { HeroSurface } from '@/components/app/hero-header'
import { EmptyState, Page } from '@/components/app/page-primitives'
import { ResponsibilitiesPage } from '@/components/agent-lab/ops/work-pages'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { AgentPanelProvider, useAgentPanel } from './agent-panel'
import { auto, useAuto } from './api'
import { ConnectionsTab, SuggestionsTab } from './connections-tab'
import { AutoTabs, useActiveTab } from './frame'
import { RunDrawer, RunsTable } from './runs'
import type { Automation } from './types'
import { ago, Segmented, STEP_ICON, StatusPill } from './ui'
import { useCatalog } from './use-catalog'

export const NEW_CONTEXT = 'The owner is on the Automations page and wants a new automation. Build it as a draft with the automations tool, show the plain-English summary, run a dry-run test, and ask before turning it on.'
const KIND_ICON = { builtin: Zap, app: Plug, agent: Bot } as const

export function AutomationsHome() {
  return (
    <AgentPanelProvider storeKey="auto-agent-home" defaultContext={NEW_CONTEXT} defaultChips={['Text every missed caller and tell me about it', 'When someone fills my Facebook lead form, text them and add them to HubSpot', 'Every Monday morning, check three competitor sites and email me what changed']}>
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </AgentPanelProvider>
  )
}

function Body() {
  const tab = useActiveTab()
  const list = useAuto<{ items: Automation[] }>('automations', ['automation.updated'])
  const items = list.data?.items ?? []
  const counts = { automations: items.filter((a) => a.kind !== 'drip').length, drips: items.filter((a) => a.kind === 'drip').length }
  return (
    <Page fluid className="gap-6 pb-16">
      <Hero />
      <div className="flex flex-col gap-6">
        <AutoTabs counts={counts} />
        {tab === 'automations' && <AutomationList items={items.filter((a) => a.kind !== 'drip')} loading={list.loading && !list.data} error={list.error} kind="automation" />}
        {tab === 'drips' && <AutomationList items={items.filter((a) => a.kind === 'drip')} loading={list.loading && !list.data} error={list.error} kind="drip" />}
        {tab === 'runs' && <Runs />}
        {tab === 'connections' && <ConnectionsTab />}
        {tab === 'suggestions' && <SuggestionsTab />}
        {tab === 'responsibilities' && <ResponsibilitiesPage embedded />}
      </div>
    </Page>
  )
}

function Runs() {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <>
      <RunsTable onOpen={(r) => setOpen(r.id)} />
      <RunDrawer runId={open} onClose={() => setOpen(null)} />
    </>
  )
}

function Hero() {
  const cat = useCatalog()
  const panel = useAgentPanel()
  const stats = useAuto<{ automations: { active: number; total: number; draft: number; paused: number }; runs: { last7: number; running: number; success_rate: number | null; failed: number }; messages7: number; live: boolean }>('stats', ['run.updated', 'automation.updated'])
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const s = stats.data
  const build = () => {
    const t = text.trim()
    if (!t) return
    setText('')
    panel.ask({ title: 'New automation', context: NEW_CONTEXT, prompt: t, send: true, chips: [] })
  }
  return (
    <HeroSurface>
      <div className="px-4 pt-7 pb-6 sm:px-10 sm:pt-9 sm:pb-8">
        <p className="flex items-center gap-2 text-xs font-medium text-primary"><Workflow className="size-3.5" aria-hidden />Automations</p>
        <h1 className="mt-2 text-3xl font-light tracking-[-0.02em] sm:text-[2.5rem] sm:leading-[1.1]">Describe what you want automated</h1>
        <p className="mt-2 max-w-2xl text-[15px] text-muted-foreground">Tell your agent in plain words. It builds the flow, tests it, and you watch every run here. Edit any step by hand whenever you like.</p>
        <form
          onSubmit={(e) => { e.preventDefault(); build() }}
          className="mt-6 max-w-3xl rounded-xl border border-border bg-background p-2 shadow-xs transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30"
        >
          <textarea
            ref={ref}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); build() } }}
            rows={2}
            placeholder="When someone fills out my Facebook lead form, text them, add them to HubSpot and put a call on my calendar…"
            className="block min-h-14 w-full resize-none bg-transparent px-2.5 pt-2 text-base outline-none placeholder:text-muted-foreground sm:text-sm"
            aria-label="Describe what you want automated"
          />
          <div className="flex items-center justify-between gap-3 px-1.5 pb-1">
            <span className="text-xs text-muted-foreground">Enter to send. It opens your agent beside the page.</span>
            <Button type="submit" size="sm" disabled={!text.trim()} className="max-md:h-11"><ArrowUp className="size-4" />Build it</Button>
          </div>
        </form>
        <div className="mt-4 flex max-w-4xl flex-wrap gap-2">
          {(cat?.examples ?? []).map((e) => {
            const I = KIND_ICON[e.kind] ?? Zap
            return (
              <button key={e.label} type="button" onClick={() => { setText(e.prompt); ref.current?.focus() }} className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[13px] text-muted-foreground transition-colors duration-300 hover:border-primary/40 hover:text-foreground max-md:min-h-11">
                <I className="size-3.5 text-primary" />
                {e.label}
              </button>
            )
          })}
          {!cat && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-44 rounded-full" />)}
        </div>
        <p className="mt-3 max-w-3xl text-xs text-muted-foreground">These are ideas, not limits. Your agent can do pretty much anything it can do in chat: browse and read websites, research, use your connected apps, run commands on servers you have set up, email and call for you. If you can say it, ask.</p>
        <div className="mt-7">
          <StatStrip
            items={[
              { label: 'Live automations', value: s ? s.automations.active : '—', hint: s ? `${s.automations.total} in total` : undefined },
              { label: 'Runs this week', value: s ? s.runs.last7.toLocaleString() : '—', hint: s?.runs.running ? `${s.runs.running} in progress` : undefined },
              { label: 'Success rate', value: s?.runs.success_rate != null ? `${s.runs.success_rate}%` : '—', hint: s?.runs.failed ? `${s.runs.failed} failed` : undefined },
              { label: 'Texts and emails', value: s ? s.messages7.toLocaleString() : '—', hint: s && !s.live ? 'Dry run: nothing sent yet' : 'Last 7 days' },
            ]}
          />
        </div>
      </div>
    </HeroSurface>
  )
}

const STATUS_FILTER = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Live' },
  { value: 'paused', label: 'Paused' },
  { value: 'draft', label: 'Drafts' },
] as const

function AutomationList({ items, loading, error, kind }: { items: Automation[]; loading: boolean; error: string | null; kind: 'automation' | 'drip' }) {
  const panel = useAgentPanel()
  const [q, setQ] = useState('')
  const [f, setF] = useState<(typeof STATUS_FILTER)[number]['value']>('all')
  const shown = useMemo(() => items.filter((a) => (f === 'all' || a.status === f) && (!q || `${a.name} ${a.summary}`.toLowerCase().includes(q.toLowerCase()))), [items, q, f])
  const groups = useMemo(() => {
    const live = shown.filter((a) => a.status === 'active')
    const off = shown.filter((a) => a.status !== 'active')
    return [{ title: 'Live', list: live }, { title: 'Paused and drafts', list: off }].filter((g) => g.list.length)
  }, [shown])
  const newOne = () => panel.ask({ title: kind === 'drip' ? 'New drip sequence' : 'New automation', context: NEW_CONTEXT + (kind === 'drip' ? ' It should be a drip sequence (kind drip): message steps with waits, a send window, and stop-on-reply.' : ''), prompt: kind === 'drip' ? 'Build a drip sequence: ' : undefined })
  const toggle = async (a: Automation) => {
    try {
      await auto(`automations/${a.id}/${a.status === 'active' ? 'pause' : 'activate'}`, { method: 'POST', body: {} })
      toast.success(a.status === 'active' ? 'Paused.' : 'Turned on.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not change it')
    }
  }
  if (loading) return <div className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
  if (error && !items.length) return <p className="py-10 text-center text-sm text-destructive">{error}</p>
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {kind === 'drip' ? (
          <p className="max-w-2xl text-sm text-muted-foreground">Several messages over time, with waits and a send window that stops when someone replies. A single one-off text still belongs in <Link href="/app/agent-lab/sms" className="text-primary hover:underline">Texts</Link>; scheduled multi-step campaigns live here.</p>
        ) : (
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search automations" className="h-9 w-full rounded-[var(--radius-control)] border border-border bg-background pr-3 pl-9 text-sm outline-none transition-colors focus:border-primary max-md:h-11 max-md:text-base" />
          </div>
        )}
        <div className="flex items-center gap-2">
          {items.length > 3 && <Segmented value={f} onChange={setF} options={[...STATUS_FILTER]} />}
          <Button onClick={newOne} className="max-md:h-11"><Plus className="size-4" />{kind === 'drip' ? 'New drip sequence' : 'New automation'}</Button>
        </div>
      </div>
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border">
          <EmptyState
            icon={kind === 'drip' ? Droplets : Workflow}
            title={kind === 'drip' ? 'No drip sequences yet' : 'Nothing automated yet'}
            description={kind === 'drip' ? 'Ask your agent for a welcome series, a reminder cadence or a win-back, and it will build the steps and waits for you.' : 'Describe a job above and your agent builds it. It can do pretty much anything it can do in chat, from texting missed callers to checking a website every Monday.'}
            action={<><Button onClick={newOne}><Sparkles className="size-4" />Tell your agent</Button><Button variant="outline" nativeButton={false} render={<Link href="/app/agent-lab/automations?tab=suggestions" />}>See suggestions</Button></>}
          />
        </div>
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Nothing matches.</p>
      ) : (
        groups.map((g) => (
          <section key={g.title} className="flex flex-col gap-2">
            <h2 className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground">{g.title}<span className="rounded bg-muted px-1.5 text-[11px] tabular-nums">{g.list.length}</span></h2>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {g.list.map((a) => <Row key={a.id} a={a} onToggle={() => void toggle(a)} drip={kind === 'drip'} />)}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}

function Row({ a, onToggle, drip }: { a: Automation; onToggle: () => void; drip: boolean }) {
  const types = (a.steps ?? []).map((s) => s.type).filter((t, i, arr) => arr.indexOf(t) === i).slice(0, 5)
  return (
    <li className="flex items-center gap-4 px-4 py-4 transition-colors duration-300 hover:bg-muted/40 max-md:flex-wrap">
      <Link href={`/app/agent-lab/automations/${a.id}`} className="flex min-w-0 flex-1 items-start gap-3.5 max-md:min-h-11">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">{drip ? <Droplets className="size-5" /> : <Zap className="size-5" />}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold">{a.name}</span>
            <StatusPill status={a.status} />
            {a.dirty && a.version >= 1 && <span className="rounded bg-accent px-1.5 text-[11px] font-semibold text-accent-foreground">Unpublished changes</span>}
            {a.created_by === 'agent' && <span className="inline-flex items-center gap-1 text-meta text-muted-foreground"><Sparkles className="size-3" />Built by agent</span>}
          </span>
          <span className="mt-1 line-clamp-2 text-[13px] text-muted-foreground">{a.summary}</span>
          {drip ? <DripBars a={a} /> : types.length > 0 && <span className="mt-2 flex items-center gap-1.5">{types.map((t) => { const I = STEP_ICON[t]; return I ? <span key={t} className="grid size-6 place-items-center rounded bg-muted text-muted-foreground"><I className="size-3.5" /></span> : null })}<span className="text-meta text-muted-foreground">{a.step_count} {a.step_count === 1 ? 'step' : 'steps'}{a.has_branches ? ' · branches' : ''}</span></span>}
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-5 max-md:w-full max-md:justify-between max-md:pl-14">
        <div className="text-right text-meta text-muted-foreground tabular-nums">
          <p><span className="text-[13px] font-medium text-foreground">{a.stats.runs.toLocaleString()}</span> runs</p>
          <p>{a.stats.last_run_at ? `Last ${ago(a.stats.last_run_at).toLowerCase()}` : 'Not run yet'}</p>
        </div>
        <Switch checked={a.status === 'active'} onCheckedChange={onToggle} aria-label={a.status === 'active' ? 'Pause' : 'Turn on'} />
        <ChevronRight className="size-4 text-muted-foreground max-md:hidden" />
      </div>
    </li>
  )
}

/** Per-step reach for a drip: how many people got to each message. */
function DripBars({ a }: { a: Automation }) {
  const f = useAuto<{ steps: Record<string, { reached?: number }> }>(`automations/${a.id}/funnel`, ['run.updated', 'run.step'])
  const msgs = (a.steps ?? []).filter((s) => s.type === 'sms' || s.type === 'email')
  const max = Math.max(1, ...msgs.map((s) => f.data?.steps[s.id]?.reached ?? 0))
  if (!msgs.length) return null
  return (
    <span className="mt-3 flex items-end gap-1.5" aria-label="People reached per message">
      {msgs.slice(0, 10).map((s, i) => {
        const n = f.data?.steps[s.id]?.reached ?? 0
        return (
          <span key={s.id} className="flex w-9 flex-col items-center gap-1" title={`Message ${i + 1}: ${n} reached`}>
            <span className="text-[11px] text-muted-foreground tabular-nums">{n}</span>
            <span className="flex h-8 w-full items-end rounded-sm bg-muted"><span className={cn('w-full rounded-sm bg-primary/70 transition-all duration-500')} style={{ height: `${Math.max(n ? 12 : 0, (n / max) * 100)}%` }} /></span>
            <span className="text-[10px] text-muted-foreground">{i + 1}</span>
          </span>
        )
      })}
      <span className="pb-0.5 pl-1 text-meta text-muted-foreground">{msgs.length} {msgs.length === 1 ? 'message' : 'messages'}</span>
    </span>
  )
}
