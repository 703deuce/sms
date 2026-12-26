'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Bot, CalendarDays, Check, ChevronRight, LayoutTemplate, Receipt, RotateCcw, Search, Shapes, Sparkles, Star, Users, Workflow, Zap, type LucideIcon } from 'lucide-react'
import { HeroSurface } from '@/components/app/hero-header'
import { EmptyState, Page } from '@/components/app/page-primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { useAuto } from './api'
import { appsBySlug, type AppRow } from './connect'
import type { Template } from './types'
import { STEP_ICON, stepFace, stepLabel } from './ui'
import { Input } from '@/components/ui/input'

export const TPL_JOBS: { value: string; label: string; icon: LucideIcon; blurb: string }[] = [
  { value: 'leads', label: 'Leads', icon: Users, blurb: 'Catch every new lead fast and follow up until they answer.' },
  { value: 'bookings', label: 'Bookings', icon: CalendarDays, blurb: 'Confirm bookings and remind people before they come.' },
  { value: 'reviews', label: 'Reviews', icon: Star, blurb: 'Ask happy customers for a review at the right moment.' },
  { value: 'payments', label: 'Payments', icon: Receipt, blurb: 'Remind people before an invoice is due, on the day, and after.' },
  { value: 'followup', label: 'Follow-up', icon: RotateCcw, blurb: 'Win back no-shows, estimates and customers you have not heard from.' },
  { value: 'agent', label: 'Agent jobs', icon: Bot, blurb: "Your agent's recurring jobs — checks, research and reports." },
]

type Def = { trigger?: Record<string, any>; steps?: { id: string; type: string; config: Record<string, any> }[]; exit?: { label?: string }[] }
const defOf = (t: Template): Def => (t.definition ?? {}) as Def

const isReady = (t: Template) => t.ready === true
function sortTemplates(list: Template[]): Template[] {
  return [...list].sort((a, b) => Number(isReady(b)) - Number(isReady(a)) || (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name))
}

/** The flow as a compact beat strip: trigger, then the first steps, as icons and words. */
function FlowStrip({ t, beats = 4 }: { t: Template; beats?: number }) {
  const d = defOf(t)
  const steps = (d.steps ?? []).slice(0, beats)
  return (
    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
      <li className="flex items-center gap-1.5 rounded-md bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary">
        <Zap className="size-3" />
        Starts when…
      </li>
      {steps.map((s) => {
        const I = STEP_ICON[s.type] ?? Workflow
        return (
          <li key={s.id} className="flex items-center gap-1.5">
            <ChevronRight className="size-3 text-muted-foreground" />
            <span className="flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground">
              <I className="size-3" />
              {stepLabel(s.type)}
            </span>
          </li>
        )
      })}
      {(d.steps?.length ?? 0) > beats && <li className="text-[11px] text-muted-foreground">+{(d.steps?.length ?? 0) - beats} more</li>}
    </ol>
  )
}

/** The full flow as a vertical timeline — used on the spotlight. */
export function FlowTimeline({ t }: { t: Template }) {
  const d = defOf(t)
  const steps = d.steps ?? []
  return (
    <ol className="relative flex flex-col">
      {steps.map((s, i) => {
        const I = STEP_ICON[s.type] ?? Workflow
        const face = stepFace(s.type, s.config ?? {})
        return (
          <li key={s.id} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && <span className="absolute top-9 left-[17px] h-[calc(100%-2rem)] w-px bg-border" aria-hidden />}
            <span className="z-10 grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
              <I className="size-4" />
            </span>
            <span className="min-w-0 flex-1 pt-1">
              <span className="block text-[13px] font-medium">{stepLabel(s.type)}</span>
              {face.preview && <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{face.preview}</span>}
              {face.chips.length > 0 && (
                <span className="mt-1.5 flex flex-wrap gap-1">
                  {face.chips.map((c) => <span key={c} className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">{c}</span>)}
                </span>
              )}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function TemplateCard({ t, need, wide }: { t: Template; need: Record<string, AppRow>; wide?: boolean }) {
  const ready = isReady(t)
  const jobMeta = TPL_JOBS.find((j) => j.value === t.job)
  const JobIcon = jobMeta?.icon ?? Shapes
  return (
    <Link
      href={`/app/agent-lab/automations/templates/${t.slug}`}
      className={cn(
        'group flex flex-col overflow-hidden rounded-xl border bg-card transition-all duration-300 ease-(--ease-out-soft) hover:border-primary/40 hover:shadow-md',
        ready ? 'border-primary/35 shadow-xs' : 'border-border',
        wide && 'md:col-span-2',
      )}
    >
      {/* The cover (the GHL recipe-card pattern, in the Harbor family):
          ready plays get the signature gradient; starting points get the
          quiet primary tint. The job's icon stands large on the cover. */}
      <div className={cn('relative flex h-24 items-end overflow-hidden px-5 pb-3', ready ? 'bg-brand-gradient' : 'bg-primary/10')}>
        {ready && (
          <>
            <span className="absolute -top-10 right-10 size-32 rounded-full bg-white/10" aria-hidden />
            <span className="absolute top-8 right-40 size-14 rounded-full bg-white/10" aria-hidden />
          </>
        )}
        <span className={cn('relative grid size-11 shrink-0 place-items-center rounded-xl', ready ? 'bg-white/15 text-white' : 'bg-card text-primary shadow-xs')}>
          <JobIcon className="size-6" />
        </span>
        {jobMeta && <span className={cn('relative ml-auto text-[11px] font-semibold tracking-wide uppercase', ready ? 'text-white/85' : 'text-primary/80')}>{jobMeta.label}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start gap-3">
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
            <p className="mt-1 text-[13px] leading-snug text-foreground/80">{t.outcome}</p>
          </div>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-all duration-300 group-hover:translate-x-0.5 group-hover:text-primary" />
        </div>
        {wide ? <FlowStrip t={t} beats={5} /> : t.summary && t.summary !== t.outcome ? <p className="line-clamp-2 text-meta leading-relaxed text-muted-foreground">{t.summary}</p> : null}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">
          <span className="tabular-nums">{t.steps} {t.steps === 1 ? 'step' : 'steps'}</span>
          {(t.channels ?? []).length > 0 && <span>{(t.channels ?? []).join(' · ')}</span>}
          {(t.requires ?? []).length > 0 && <span>Needs {(t.requires ?? []).map((r) => need[r]?.name ?? r).join(', ')}</span>}
          {(t.slots ?? []).length > 0 && <span className="text-primary">You pick: {(t.slots ?? []).map((s) => s.label.replace(/\?$/, '').toLowerCase()).join(' · ')}</span>}
        </div>
      </div>
    </Link>
  )
}

export function TemplatesPage() {
  const tpl = useAuto<{ items: Template[] }>('templates', ['automation.updated'])
  const templates = useMemo(() => sortTemplates(tpl.data?.items ?? []), [tpl.data])
  const [q, setQ] = useState('')
  const [need, setNeed] = useState<Record<string, AppRow>>({})
  const requiresAll = useMemo(() => [...new Set(templates.flatMap((t) => [...(t.requires ?? []), ...(t.slots ?? []).flatMap((s) => s.options.flatMap((o) => o.requires ?? []))]))], [templates])
  useEffect(() => {
    if (requiresAll.length) void appsBySlug(requiresAll).then((r) => setNeed(Object.fromEntries(r.map((a) => [a.slug, a])))).catch(() => {})
  }, [requiresAll.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  const searching = q.trim().length > 0
  const needle = q.trim().toLowerCase()
  const matches = (t: Template) => !searching || `${t.name} ${t.outcome} ${t.category} ${t.job}`.toLowerCase().includes(needle)
  const spotlight = templates.find((t) => t.slug === 'missed-call-textback')
  const readyRail = templates.filter((t) => isReady(t) && t.slug !== spotlight?.slug)
  const readyCount = templates.filter(isReady).length
  const sections = TPL_JOBS.map((j) => ({ ...j, list: templates.filter((t) => t.job === j.value && t.slug !== spotlight?.slug && matches(t)) })).filter((s) => s.list.length)
  const searchResults = templates.filter(matches)

  return (
    <Page fluid className="gap-0 pb-16">
      <HeroSurface>
        <div className="px-4 pt-7 pb-7 sm:px-10 sm:pt-9">
          <p className="flex items-center gap-2 text-xs font-medium text-primary"><LayoutTemplate className="size-3.5" aria-hidden />Automation templates</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-6">
            <div className="min-w-0 max-w-2xl">
              <h1 className="text-3xl font-light tracking-[-0.02em] sm:text-[2.5rem] sm:leading-[1.1]">Start from something that already works</h1>
              <p className="mt-2 text-[15px] text-muted-foreground">Every template is a real automation, not a picture of one. Pick it and it opens in the builder with the words written and the timings set — you drop in the few pieces that are yours, and turn it on.</p>
            </div>
            <dl className="flex shrink-0 gap-8 text-right max-sm:text-left">
              <div><dt className="text-meta text-muted-foreground">Templates</dt><dd className="text-2xl font-light tabular-nums">{templates.length || '—'}</dd></div>
              <div><dt className="text-meta text-muted-foreground">Ready to go</dt><dd className="text-2xl font-light tabular-nums">{readyCount || '—'}</dd></div>
              <div><dt className="text-meta text-muted-foreground">To set up</dt><dd className="text-2xl font-light tabular-nums">{templates.length ? templates.length - readyCount : '—'}</dd></div>
            </dl>
          </div>
          <div className="relative mt-6 max-w-xl">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates — try “missed call” or “review”" aria-label="Search templates" className="h-11 w-full rounded-[var(--radius-control)] border border-border bg-background pr-3 pl-9 text-sm shadow-xs outline-none transition-colors focus:border-primary max-md:text-base" />
          </div>
        </div>
      </HeroSurface>

      {!searching && templates.length > 0 && (
        <div className="sticky top-0 z-20 -mx-1 border-b border-border bg-background/85 px-1 py-2.5 backdrop-blur">
          <nav aria-label="Template categories" className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px]">
            <a href="#ready-to-go" className="flex items-center font-medium text-primary hover:underline max-md:min-h-11">Ready to go</a>
            {TPL_JOBS.map((j) => (
              <a key={j.value} href={`#job-${j.value}`} className="flex items-center text-muted-foreground transition-colors hover:text-foreground max-md:min-h-11">
                {j.label} <span className="tabular-nums text-muted-foreground/70">{templates.filter((t) => t.job === j.value && t.slug !== spotlight?.slug).length}</span>
              </a>
            ))}
          </nav>
        </div>
      )}

      <div className="flex flex-col gap-12 pt-8">
        {tpl.loading && !tpl.data ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}</div>
        ) : tpl.error && !templates.length ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
            <span>Couldn’t load templates: {tpl.error}</span>
            <Button variant="outline" size="sm" onClick={() => void tpl.reload()} className="max-md:h-11">Try again</Button>
          </div>
        ) : searching ? (
          searchResults.length === 0 ? (
            <EmptyState
              icon={Search}
              title={`No templates match “${q.trim()}”`}
              description="Try a plainer word — “call”, “review”, “invoice” — or browse the jobs below."
              action={<Button variant="outline" onClick={() => setQ('')} className="max-md:h-11">Clear the search</Button>}
            />
          ) : (
            <section className="flex flex-col gap-3">
              <h2 className="text-[13px] font-semibold text-muted-foreground">{searchResults.length} {searchResults.length === 1 ? 'match' : 'matches'}</h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {searchResults.map((t) => <TemplateCard key={t.slug} t={t} need={need} />)}
              </div>
            </section>
          )
        ) : (
          <>
            {spotlight && (
              <section aria-label="Spotlight template" className="grid items-start gap-6 lg:grid-cols-2">
                <div className="flex flex-col items-start gap-4 pt-2">
                  <span className="inline-flex items-center gap-1.5 rounded bg-primary px-2 py-1 text-[11px] font-semibold text-primary-foreground"><Check className="size-3" />Ready to go · Most used</span>
                  <h2 className="text-[1.9rem] leading-tight font-light tracking-[-0.02em]">{spotlight.name}</h2>
                  <p className="max-w-lg text-[15px] leading-relaxed text-muted-foreground">{spotlight.outcome} The text is written, the follow-up is decided — the only choice is who handles the reply: your agent, or you.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button nativeButton={false} render={<Link href={`/app/agent-lab/automations/templates/${spotlight.slug}`} />} className="max-md:h-11">See how it runs<ArrowRight className="size-4" /></Button>
                    <Button variant="outline" nativeButton={false} render={<Link href="/app/agent-lab/automations" />} className="max-md:h-11">Back to automations</Button>
                  </div>
                  <p className="text-meta text-muted-foreground">Creates a draft. Nothing sends until you turn it on.</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-5 shadow-md">
                  <p className="mb-4 flex items-center gap-2 text-[13px] font-semibold text-muted-foreground"><Zap className="size-4 text-primary" />When a call is missed</p>
                  <FlowTimeline t={spotlight} />
                </div>
              </section>
            )}

            {readyRail.length > 0 && (
              <section id="ready-to-go" className="flex scroll-mt-20 flex-col gap-3">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold"><Check className="size-4 text-primary" />Ready to go</h2>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">Fully set up — the words are written, the timings and branches are decided. Pick one, glance it over, turn it on.</p>
                  </div>
                  <span className="text-meta text-muted-foreground max-sm:hidden">Scroll sideways →</span>
                </div>
                <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
                  {readyRail.map((t) => (
                    <div key={t.slug} className="w-[21rem] max-w-[85vw] shrink-0 snap-start">
                      <TemplateCard t={t} need={need} />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {sections.map((s) => (
              <section key={s.value} id={`job-${s.value}`} className="flex scroll-mt-20 flex-col gap-3">
                <div className="flex items-baseline gap-3 border-b border-border pb-2.5">
                  <h2 className="flex items-center gap-2 text-base font-semibold"><s.icon className="size-4 text-primary" />{s.label}</h2>
                  <span className="text-meta tabular-nums text-muted-foreground">{s.list.length}</span>
                  <p className="ml-auto max-w-md text-right text-[13px] text-muted-foreground max-md:hidden">{s.blurb}</p>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
                  {s.list.map((t, i) => <TemplateCard key={t.slug} t={t} need={need} wide={i === 0} />)}
                </div>
              </section>
            ))}

            <section className="rounded-xl bg-foreground px-6 py-8 text-background sm:px-10">
              <div className="flex flex-wrap items-center justify-between gap-5">
                <div className="max-w-xl">
                  <h2 className="flex items-center gap-2 text-xl font-light tracking-[-0.01em]"><Sparkles className="size-5 text-background/80" />Don’t see yours?</h2>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-background/70">Describe any automation in plain words and your agent builds it as a draft in the same place these templates live — then it shows up beside your others, ready to test.</p>
                </div>
                <Button nativeButton={false} render={<Link href="/app/agent-lab/automations" />} className="bg-background text-foreground hover:bg-background/90 max-md:h-11">Describe it to your agent<ArrowRight className="size-4" /></Button>
              </div>
            </section>

            <p className="border-t border-border pt-4 text-meta text-muted-foreground">Using a template creates a draft automation and opens it in the builder. Nothing is sent to anyone until you turn it on, and every template can be reshaped — add steps, change the words, make it yours.</p>
          </>
        )}
      </div>
    </Page>
  )
}
