'use client'

import Link from 'next/link'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Activity, ArrowUp, Bot, CalendarDays, Check, ChevronRight, Droplets, LayoutTemplate, PencilRuler, Plug, Plus, Receipt, RotateCcw, Search, Shapes, Sparkles, Star, Users, Workflow, Zap } from 'lucide-react'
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
import { appsBySlug, type AppRow } from './connect'
import { ConnectionsTab, SuggestionsTab } from './connections-tab'
import { AutoTabs, useActiveTab } from './frame'
import { RunDrawer, RunsTable } from './runs'
import type { Automation, Template } from './types'
import { ago, Segmented, STEP_ICON, StatusPill, when } from './ui'
import { useCatalog } from './use-catalog'

export const NEW_CONTEXT = 'The owner is on the Automations page and wants a new automation. Build it as a draft with the automations tool, show the plain-English summary, run a dry-run test, and ask before turning it on.'

/**
 * Start blank by hand: create an empty draft (manual trigger, no steps) in the
 * same store the agent writes to, then open it in the hand builder. Every edit
 * there autosaves to this draft, exactly like an agent-built one.
 */
async function createBlank(kind: 'automation' | 'drip'): Promise<string> {
  const r = await auto<{ automation: Automation }>('automations', {
    method: 'POST',
    body: { name: kind === 'drip' ? 'Untitled drip sequence' : 'Untitled automation', trigger: { type: 'manual' }, steps: [], kind },
  })
  return r.automation.id
}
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
  const counts = { automations: items.length, drips: items.filter((a) => a.kind === 'drip').length }
  return (
    <Page fluid className="gap-6 pb-16">
      <Hero />
      <div className="flex flex-col gap-6">
        <AutoTabs counts={counts} />
        {tab === 'automations' && <><TemplateGallery /><AutomationList items={items} loading={list.loading && !list.data} error={list.error} kind="automation" /></>}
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
  const [blankBusy, setBlankBusy] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const s = stats.data
  const build = () => {
    const t = text.trim()
    if (!t) return
    setText('')
    panel.ask({ title: 'New automation', context: NEW_CONTEXT, prompt: t, send: true, chips: [] })
  }
  const buildBlank = async () => {
    setBlankBusy(true)
    try {
      const id = await createBlank('automation')
      window.location.href = `/app/agent-lab/automations/${id}`
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start a blank automation')
      setBlankBusy(false)
    }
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
        <p className="mt-3 max-w-3xl text-[13px] text-muted-foreground">
          Prefer to build it yourself?{' '}
          <button type="button" onClick={() => void buildBlank()} disabled={blankBusy} className="font-medium text-primary underline-offset-4 transition-colors hover:underline disabled:opacity-50">
            {blankBusy ? 'Starting a blank flow…' : 'Start with a blank flow and add the steps by hand'}
          </button>
        </p>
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

/** The business jobs the page is organized by (approved design). `agent` is the scheduled, contact-less agent work. */
const JOBS = [
  { value: 'leads', label: 'Leads', icon: Users, blurb: 'Catch every new lead fast and follow up until they answer.' },
  { value: 'bookings', label: 'Bookings', icon: CalendarDays, blurb: 'Confirm bookings and remind people before they come.' },
  { value: 'reviews', label: 'Reviews', icon: Star, blurb: 'Ask happy customers for a review at the right moment.' },
  { value: 'payments', label: 'Payments', icon: Receipt, blurb: 'Remind people before an invoice is due, on the day, and after.' },
  { value: 'followup', label: 'Follow-up', icon: RotateCcw, blurb: 'Win back no-shows, estimates and customers you have not heard from.' },
  { value: 'agent', label: 'Agent jobs', icon: Bot, blurb: "Your agent's recurring jobs — checks, research and reports." },
  { value: 'custom', label: 'Custom', icon: Shapes, blurb: 'Anything that does not fit one job — automations you shaped yourself.' },
] as const

function AutomationList({ items, loading, error, kind }: { items: Automation[]; loading: boolean; error: string | null; kind: 'automation' | 'drip' }) {
  const panel = useAgentPanel()
  const [q, setQ] = useState('')
  const [f, setF] = useState<(typeof STATUS_FILTER)[number]['value']>('all')
  const shown = useMemo(() => items.filter((a) => (f === 'all' || a.status === f) && (!q || `${a.name} ${a.summary}`.toLowerCase().includes(q.toLowerCase()))), [items, q, f])
  const knownJobs = new Set<string>(JOBS.map((j) => j.value))
  const byJob = useMemo(() => JOBS.map((j) => ({
    ...j,
    // Anything whose job is not one of the named jobs lands in Custom rather than disappearing.
    list: shown.filter((a) => (j.value === 'custom' ? !knownJobs.has(a.job ?? '') || a.job === 'custom' : (a.job ?? 'followup') === j.value)),
  })).filter((g) => g.list.length), [shown])
  const newOne = () => panel.ask({ title: kind === 'drip' ? 'New drip sequence' : 'New automation', context: NEW_CONTEXT + (kind === 'drip' ? ' It should be a drip sequence (kind drip): message steps with waits, a send window, and stop-on-reply.' : ''), prompt: kind === 'drip' ? 'Build a drip sequence: ' : undefined })
  const [blankBusy, setBlankBusy] = useState(false)
  const newBlank = async () => {
    setBlankBusy(true)
    try {
      const id = await createBlank(kind)
      window.location.href = `/app/agent-lab/automations/${id}`
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start a blank automation')
      setBlankBusy(false)
    }
  }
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
          <Button variant="outline" onClick={() => void newBlank()} disabled={blankBusy} className="max-md:h-11"><PencilRuler className="size-4" />{blankBusy ? 'Starting…' : 'Build it myself'}</Button>
          <Button onClick={newOne} className="max-md:h-11"><Plus className="size-4" />{kind === 'drip' ? 'New drip sequence' : 'New automation'}</Button>
        </div>
      </div>
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border">
          <EmptyState
            icon={kind === 'drip' ? Droplets : Workflow}
            title={kind === 'drip' ? 'No drip sequences yet' : 'Nothing automated yet'}
            description={kind === 'drip' ? 'Ask your agent for a welcome series, a reminder cadence or a win-back, and it will build the steps and waits for you.' : 'Describe a job above and your agent builds it, or start from a ready-made template in the gallery above. It can do pretty much anything it can do in chat, from texting missed callers to checking a website every Monday.'}
            action={<><Button onClick={newOne}><Sparkles className="size-4" />Tell your agent</Button><Button variant="outline" onClick={() => document.getElementById('template-gallery')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><LayoutTemplate className="size-4" />Browse the template gallery</Button><Button variant="outline" onClick={() => void newBlank()} disabled={blankBusy}><PencilRuler className="size-4" />Build it myself</Button><Button variant="outline" nativeButton={false} render={<Link href="/app/agent-lab/automations?tab=suggestions" />}>See suggestions</Button></>}
          />
        </div>
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Nothing matches.</p>
      ) : (
        <>
          <WhatHappened />
          {byJob.map((g) => (
            <section key={g.value} className="flex flex-col gap-2">
              <h2 className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground"><g.icon className="size-4" />{g.label}<span className="rounded bg-muted px-1.5 text-[11px] tabular-nums">{g.list.length}</span></h2>
              <p className="-mt-1 text-[13px] text-muted-foreground">{g.blurb}</p>
              {g.list.length > 0 ? (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                  {g.list.map((a) => <Row key={a.id} a={a} onToggle={() => void toggle(a)} drip={a.kind === 'drip'} />)}
                </ul>
              ) : (
                <p className="text-[13px] text-muted-foreground">Nothing automated in this job yet — start from a template in the gallery above or ask your agent.</p>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  )
}

/** What happened lately, across all automations — the most recent runs. */
function WhatHappened() {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground"><Activity className="size-4" />What happened</h2>
      <RunsTable compact onOpen={(r) => setOpen(r.id)} />
      <RunDrawer runId={open} onClose={() => setOpen(null)} />
    </section>
  )
}

/** The six jobs templates are organized by (the gallery's categories; Custom has no templates). */
const GALLERY_JOBS = JOBS.filter((j) => j.value !== 'custom')

const isReady = (t: Template) => t.ready === true
const tplRequires = (t: Template): string[] => t.requires ?? []

/** Flagships first, then the service's own ordering, then name. */
function sortTemplates(list: Template[]): Template[] {
  return [...list].sort((a, b) => Number(isReady(b)) - Number(isReady(a)) || (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name))
}

/** Plain-words fallback for a connected-app identifier, until its catalog name loads. */
function humanizeApp(slug: string): string {
  return slug.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/**
 * The one template gallery for the page (replaces the old per-job Playbooks lists).
 * Browse by job, search by name/outcome/category. "Ready to go" flagships are fully
 * pre-set-up and always sort first; the rest are starting points you shape yourself.
 * Picking any template creates a real draft in the shared store and opens it in the
 * hand builder.
 */
function TemplateGallery() {
  const tpl = useAuto<{ items: Template[] }>('templates', ['automation.updated'])
  const templates = tpl.data?.items ?? []
  const [job, setJob] = useState<string>('all')
  const [q, setQ] = useState('')
  const [need, setNeed] = useState<Record<string, AppRow>>({})
  const requiresAll = useMemo(() => [...new Set(templates.flatMap(tplRequires))], [templates])
  useEffect(() => { if (requiresAll.length) void appsBySlug(requiresAll).then((r) => setNeed(Object.fromEntries(r.map((a) => [a.slug, a])))).catch(() => {}) }, [requiresAll.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return sortTemplates(templates.filter((t) => (job === 'all' || t.job === job) && (!needle || `${t.name} ${t.outcome} ${t.category}`.toLowerCase().includes(needle))))
  }, [templates, job, q])
  const readyList = filtered.filter(isReady)
  const rest = filtered.filter((t) => !isReady(t))
  const restGroups = useMemo(() => {
    const groups: { value: string; label: string; icon: (typeof JOBS)[number]['icon']; list: Template[] }[] = GALLERY_JOBS.map((j) => ({ value: j.value, label: j.label, icon: j.icon, list: rest.filter((t) => t.job === j.value) })).filter((g) => g.list.length)
    const known = new Set<string>(GALLERY_JOBS.map((j) => j.value))
    const other = rest.filter((t) => !known.has(t.job ?? ''))
    if (other.length) groups.push({ value: 'other', label: 'More', icon: Shapes, list: other })
    return groups
  }, [rest])
  const countFor = (value: string) => (value === 'all' ? templates.length : templates.filter((t) => t.job === value).length)
  const grid = (list: Template[]) => (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
      {list.map((t) => <TemplateCard key={t.slug} t={t} need={need} />)}
    </div>
  )
  return (
    <section id="template-gallery" className="flex scroll-mt-6 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold"><LayoutTemplate className="size-4 text-primary" />Template gallery</h2>
          <p className="mt-1 max-w-2xl text-[13px] text-muted-foreground">Ready-to-go templates are fully set up — the words are written, the timings and branches are decided. Pick one, glance it over in the builder, and turn it on. The rest are starting points you shape to fit.</p>
        </div>
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates" aria-label="Search templates" className="h-9 w-full rounded-[var(--radius-control)] border border-border bg-background pr-3 pl-9 text-sm outline-none transition-colors focus:border-primary max-md:h-11 max-md:text-base" />
        </div>
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Template categories">
        {[{ value: 'all', label: 'All' }, ...GALLERY_JOBS].map((j) => (
          <button
            key={j.value}
            type="button"
            role="tab"
            aria-selected={job === j.value}
            onClick={() => setJob(j.value)}
            className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition-colors duration-300 max-md:min-h-11', job === j.value ? 'border-primary/50 bg-accent font-medium text-foreground' : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground')}
          >
            {j.label}
            <span className="rounded bg-muted px-1.5 text-[11px] tabular-nums">{countFor(j.value)}</span>
          </button>
        ))}
      </div>
      {tpl.loading && !tpl.data ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}</div>
      ) : tpl.error && !templates.length ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <span>Couldn’t load templates: {tpl.error}</span>
          <Button variant="outline" size="sm" onClick={() => void tpl.reload()} className="max-md:h-11">Try again</Button>
        </div>
      ) : templates.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No templates yet — describe what you want above and your agent will build it from scratch.</p>
      ) : filtered.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No templates match{q.trim() ? ` “${q.trim()}”` : ''} in this category.</p>
      ) : job === 'all' ? (
        <>
          {readyList.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground"><Check className="size-4 text-primary" />Ready to go</h3>
              {grid(readyList)}
            </div>
          )}
          {restGroups.map((g) => (
            <div key={g.value} className="flex flex-col gap-2">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground"><g.icon className="size-4" />{g.label} starting points</h3>
              {grid(g.list)}
            </div>
          ))}
        </>
      ) : (
        <>
          {readyList.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground"><Check className="size-4 text-primary" />Ready to go</h3>
              {grid(readyList)}
            </div>
          )}
          {rest.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-[13px] font-semibold text-muted-foreground">Starting points — shape these in the builder</h3>
              {grid(rest)}
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** One template in the gallery. Picking it creates a draft in the shared store and opens it in the hand builder. */
function TemplateCard({ t, need }: { t: Template; need: Record<string, AppRow> }) {
  const [busy, setBusy] = useState(false)
  const ready = isReady(t)
  const req = tplRequires(t)
  const jobMeta = JOBS.find((j) => j.value === t.job)
  const JobIcon = jobMeta?.icon ?? Workflow
  const useIt = async () => {
    setBusy(true)
    try {
      const r = await auto<{ automation: Automation }>(`templates/${t.slug}/use`, { method: 'POST', body: {} })
      toast.success(`“${t.name}” created as a draft.`)
      window.location.href = `/app/agent-lab/automations/${r.automation.id}`
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not use this template')
      setBusy(false)
    }
  }
  return (
    <div className={cn('flex flex-col gap-3 rounded-xl border border-border bg-card p-4', ready && 'border-primary/40 shadow-xs')}>
      <div className="flex items-start gap-3">
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-lg', ready ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}><JobIcon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span>{t.name}</span>
            {ready ? (
              <span className="inline-flex items-center gap-1 rounded bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground"><Check className="size-3" />Ready to go</span>
            ) : (
              <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">Starting point</span>
            )}
            {t.in_use > 0 && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">In use{t.in_use > 1 ? ` · ${t.in_use}` : ''}</span>}
          </p>
          <p className="mt-1 text-[13px] text-foreground/80">{t.outcome}</p>
        </div>
      </div>
      {t.summary && t.summary !== t.outcome && <p className="line-clamp-3 text-meta text-muted-foreground">{t.summary}</p>}
      {req.length > 0 && <p className="text-meta text-muted-foreground">Needs: {req.map((r) => need[r]?.name ?? humanizeApp(r)).join(', ')}</p>}
      <div className="mt-auto flex items-center justify-between gap-2">
        <span className="flex min-w-0 flex-wrap gap-1">
          {(t.channels ?? []).map((c) => <span key={c} className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground">{c}</span>)}
          <span className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground tabular-nums">{t.steps} {t.steps === 1 ? 'step' : 'steps'}</span>
          {jobMeta && <span className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground">{jobMeta.label}</span>}
          {t.category && t.category !== jobMeta?.label && <span className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground">{t.category}</span>}
        </span>
        <Button size="sm" variant={ready ? 'default' : 'outline'} onClick={() => void useIt()} disabled={busy} className="shrink-0 max-md:h-11">{busy ? 'Adding…' : ready ? 'Use template' : 'Start from this'}</Button>
      </div>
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
          {a.stats.next_run_at && <p>Next {when(a.stats.next_run_at)}</p>}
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
