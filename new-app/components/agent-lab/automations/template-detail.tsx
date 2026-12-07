'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Check, Loader2, Play, Shapes, Zap } from 'lucide-react'
import { Page } from '@/components/app/page-primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { auto, useAuto } from './api'
import { SlotPicker, slotDefaults } from './slots'
import type { Automation, Template } from './types'
import { triggerFace } from './ui'
import { useCatalog } from './use-catalog'
import { FlowTimeline, TPL_JOBS } from './templates-page'

type Def = { trigger?: Record<string, any>; steps?: { id: string; type: string; config: Record<string, any> }[]; exit?: { event: string; label?: string }[] }

export function TemplateDetail({ slug }: { slug: string }) {
  const tpl = useAuto<{ items: Template[] }>('templates')
  const cat = useCatalog()
  const t = tpl.data?.items.find((x) => x.slug === slug)
  const [choices, setChoices] = useState<Record<string, string> | null>(null)
  const [busy, setBusy] = useState(false)
  const picked = useMemo(() => (t ? { ...slotDefaults(t), ...(choices ?? {}) } : {}), [t, choices])

  if (tpl.loading && !tpl.data) {
    return (
      <Page fluid className="gap-5 pb-16">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-10 w-96" />
        <Skeleton className="h-96 rounded-xl" />
      </Page>
    )
  }
  if (!t) {
    return (
      <Page fluid className="gap-5 pb-16">
        <Link href="/app/agent-lab/automations/templates" className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Template gallery</Link>
        <div className="rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">{tpl.error ?? 'That template could not be found.'}</div>
      </Page>
    )
  }

  const ready = t.ready === true
  const d = (t.definition ?? {}) as Def
  const trig = d.trigger ?? {}
  const trigDef = cat?.triggers.find((x) => x.type === trig.type)
  const trigFace = triggerFace(trig)
  const jobMeta = TPL_JOBS.find((j) => j.value === t.job)
  const JobIcon = jobMeta?.icon ?? Shapes
  const exits = d.exit ?? []
  const slots = t.slots ?? []

  const useIt = async () => {
    setBusy(true)
    try {
      // Only send choices the customer actually made. Sending the defaults
      // sight-unseen would mark the draft's choices as settled, and the builder
      // would never offer the Template choices card on first open.
      const r = await auto<{ automation: Automation }>(`templates/${t.slug}/use`, { method: 'POST', body: slots.length && choices ? { slots: picked } : {} })
      toast.success(`“${t.name}” created as a draft.`)
      window.location.href = `/app/agent-lab/automations/${r.automation.id}`
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not use this template')
      setBusy(false)
    }
  }

  return (
    <Page fluid className="gap-6 pb-16">
      <Link href="/app/agent-lab/automations/templates" className="flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" />Template gallery
      </Link>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-7">
          {/* The same cover the gallery card wears, so the two pages read as one family. */}
          <div className={cn('relative flex h-28 items-end overflow-hidden rounded-xl px-5 pb-3', ready ? 'bg-brand-gradient' : 'bg-primary/10')}>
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
          <div>
            <p className="flex flex-wrap items-center gap-2">
              {ready ? (
                <span className="inline-flex items-center gap-1 rounded bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground"><Check className="size-3" />Ready to go</span>
              ) : (
                <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">Starting point</span>
              )}
              {jobMeta && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">{jobMeta.label}</span>}
              {t.category && t.category !== jobMeta?.label && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">{t.category}</span>}
              {t.in_use > 0 && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">In use{t.in_use > 1 ? ` · ${t.in_use}` : ''}</span>}
            </p>
            <h1 className="mt-3 text-3xl font-light tracking-[-0.02em] sm:text-[2.4rem] sm:leading-[1.1]">{t.name}</h1>
            <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">{t.outcome}</p>
            {t.summary && t.summary !== t.outcome && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">{t.summary}</p>}
          </div>

          <section className="flex flex-col gap-4">
            <h2 className="border-b border-border pb-2 text-base font-semibold">How it runs</h2>
            <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
              <div className="relative flex gap-3 pb-4">
                <span className="absolute top-9 left-[17px] h-[calc(100%-2rem)] w-px bg-border" aria-hidden />
                <span className="z-10 grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
                  <Zap className="size-4" />
                </span>
                <span className="min-w-0 flex-1 pt-1">
                  <span className="block text-[13px] font-medium">{trigDef?.label ?? 'Starts'}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
                    {(() => {
                      // If a chosen slot option swaps the trigger, say so in the owner's words.
                      for (const s of slots) {
                        const o = s.options.find((x) => x.value === picked[s.id])
                        if (o && picked[s.id] !== s.default && (o.patch as { trigger?: unknown } | undefined)?.trigger) return `With your choice: ${o.label}`
                      }
                      return trigFace ?? trigDef?.description ?? ''
                    })()}
                  </span>
                </span>
              </div>
              <FlowTimeline t={t} />
            </div>
            {exits.length > 0 && (
              <div>
                <h3 className="text-[13px] font-semibold text-muted-foreground">Stops when</h3>
                <ul className="mt-1.5 divide-y divide-border border-y border-border">
                  {exits.map((e, i) => (
                    <li key={i} className="flex items-center gap-2.5 py-2 text-sm">
                      <span className="grid size-6 place-items-center rounded bg-muted text-muted-foreground"><Check className="size-3.5" /></span>
                      {e.label ?? e.event}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-4">
          <div className="rounded-xl border border-border bg-card p-5 shadow-md">
            <h2 className="text-sm font-semibold">{slots.length ? 'Make it yours' : 'Use this template'}</h2>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {slots.length ? 'Everything is built. These are the only pieces to drop in — the flow on the left already reflects your picks.' : 'It is fully built. Using it creates the automation as a draft and opens it in the builder.'}
            </p>
            {slots.length > 0 && (
              <div className="mt-4">
                <SlotPicker slots={slots} value={picked} onChange={(id, v) => setChoices((c) => ({ ...(c ?? {}), [id]: v }))} />
              </div>
            )}
            <Button onClick={() => void useIt()} disabled={busy} variant={ready ? 'default' : 'outline'} className="mt-5 w-full max-md:h-11">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
              {busy ? 'Creating…' : ready ? 'Use template' : 'Start from this'}
            </Button>
            <ul className="mt-4 flex flex-col gap-1.5 border-t border-border pt-3.5 text-[13px] text-muted-foreground">
              <li className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-primary" />Creates a draft — nothing sends until you turn it on.</li>
              <li className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-primary" />Opens in the builder, where every step can be changed or added to.</li>
              {(t.requires ?? []).length > 0 && <li className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-primary" />Needs: {(t.requires ?? []).join(', ')} connected.</li>}
            </ul>
          </div>
          <p className={cn('px-1 text-meta leading-relaxed text-muted-foreground')}>
            Prefer to talk it through? Your agent can start from this same template — ask it for “{t.name.toLowerCase()}” and it will set it up with you.
          </p>
        </aside>
      </div>
    </Page>
  )
}
