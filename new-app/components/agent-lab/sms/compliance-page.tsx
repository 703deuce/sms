'use client'

import { useEffect, useState } from 'react'
import { BadgeCheck, Building2, LifeBuoy, Loader2, MessageSquareOff, PhoneCall, ShieldCheck } from 'lucide-react'
import { HeroHeader, StatStrip } from '@/components/app/hero-header'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { formatPhone, fullTime, smsApi } from './api'
import { AskTelnyxSheet, type AskSubject } from './ask-telnyx-sheet'
import { SupportHistory } from './support-history'

function Status({ value }: { value?: string | null }) {
  const v = (value ?? 'unknown').toString()
  const good = /verified|active|approved|added|assigned|accepted|provisioned/i.test(v) && !/unverified/i.test(v)
  const bad = /reject|fail|deactivat|expired/i.test(v)
  return (
    <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold uppercase tracking-wide',
      good ? 'bg-success/10 text-success' : bad ? 'bg-destructive/10 text-destructive' : 'bg-warning/15 text-warning-foreground')}>
      {v.replace(/_/g, ' ')}
    </span>
  )
}

function Section({ icon: I, title, hint, children }: { icon: React.ComponentType<{ className?: string }>; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-card border border-border bg-card">
      <div className="flex items-start gap-3 border-b border-border px-4 py-3">
        <span className="mt-0.5 inline-flex size-7 items-center justify-center rounded-md bg-accent text-primary"><I className="size-4" /></span>
        <div><h2 className="text-sm font-semibold">{title}</h2><p className="text-[12.5px] text-muted-foreground">{hint}</p></div>
      </div>
      <div className="divide-y divide-border">{children}</div>
    </section>
  )
}

export function CompliancePage() {
  const [d, setD] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const [ask, setAsk] = useState<AskSubject | null>(null)
  useEffect(() => { smsApi('compliance').then(setD).catch((e) => setErr(e.message)) }, [])
  const hero = (
    <HeroHeader icon={ShieldCheck} kicker="Compliance" title="Carrier registrations" description="What lets your numbers text: A2P 10DLC brand and campaigns, toll-free verification, and opt-outs. Read only.">
      {d && (
        <StatStrip
          items={[
            { label: '10DLC brand', value: d.brands.length ? String(d.brands[0].identity_status ?? '').replace(/_/g, ' ').toLowerCase().replace(/^./, (c: string) => c.toUpperCase()) : 'None' },
            { label: '10DLC campaigns', value: d.campaigns.filter((c: any) => c.active !== false).length },
            { label: 'Numbers on a campaign', value: d.campaigns.reduce((n: number, c: any) => n + c.numbers.length, 0) },
            { label: 'Toll-free verified', value: d.tollfree.filter((t: any) => /verified/i.test(t.status)).reduce((n: number, t: any) => n + t.numbers.length, 0) },
          ]}
        />
      )}
    </HeroHeader>
  )
  if (err) return <div className="flex flex-col gap-6">{hero}<p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">{err}</p></div>
  if (!d) return <div className="flex flex-col gap-6">{hero}<div className="flex items-center gap-2 py-8 text-[13px] text-muted-foreground"><Loader2 className="size-4 animate-spin" />Reading registrations from Telnyx…</div></div>
  return (
    <div className="flex flex-col gap-6">
      {hero}
      <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground"><ShieldCheck className="size-4" />Registrations are changed in Telnyx with your approval; nothing here edits them.</p>
      <Section icon={Building2} title="A2P 10DLC brand" hint="Your business identity with The Campaign Registry. Needed for texting from local (10-digit) numbers.">
        {d.brands.length === 0 && <p className="px-4 py-3 text-[13px] text-muted-foreground">No brand registered.</p>}
        {d.brands.map((b: any) => (
          <div key={b.tcr_brand_id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
            <span className="font-medium">{b.name}</span>
            <span className="text-muted-foreground">TCR {b.tcr_brand_id} · {String(b.entity_type ?? '').replace(/_/g, ' ').toLowerCase()}</span>
            <span className="ml-auto flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setAsk({ kind: 'brand', ref: b.tcr_brand_id, label: b.name })}>
                <LifeBuoy className="size-3.5" />Ask Telnyx
              </Button>
              <Status value={b.identity_status} />
            </span>
          </div>
        ))}
      </Section>
      <Section icon={BadgeCheck} title="10DLC campaigns" hint="What you told carriers you will text about. Each local number must be assigned to an active campaign.">
        {d.campaigns.length === 0 && <p className="px-4 py-3 text-[13px] text-muted-foreground">No campaigns.</p>}
        {d.campaigns.map((c: any) => (
          <div key={c.id} className="grid gap-1 px-4 py-3 text-[13px] sm:grid-cols-[1fr_1.4fr_auto] sm:items-center">
            <span><span className="font-medium">{c.tcr_campaign_id ?? c.id}</span> <span className="text-muted-foreground">· {c.usecase}</span></span>
            <span className="text-muted-foreground">{c.numbers.length ? c.numbers.map(formatPhone).join(', ') : 'No numbers assigned'}</span>
            <span className="flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setAsk({ kind: 'campaign', ref: c.tcr_campaign_id ?? c.id, label: c.tcr_campaign_id ?? c.id })}>
                <LifeBuoy className="size-3.5" />Ask Telnyx
              </Button>
              <Status value={c.status} />
            </span>
          </div>
        ))}
      </Section>
      <Section icon={PhoneCall} title="Toll-free verification" hint="Toll-free numbers can text only after carriers verify them.">
        {d.tollfree.length === 0 && <p className="px-4 py-3 text-[13px] text-muted-foreground">No verification requests.</p>}
        {d.tollfree.map((t: any, i: number) => (
          <div key={i} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
            <span className="font-medium tabular-nums">{t.numbers.map(formatPhone).join(', ')}</span>
            {t.reason && <span className="text-muted-foreground">{t.reason}</span>}
            <span className="text-muted-foreground">{t.updated_at ? `updated ${fullTime(t.updated_at)}` : ''}</span>
            <span className="ml-auto flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setAsk({ kind: 'number', ref: t.numbers[0], label: t.numbers.map(formatPhone).join(', ') })}>
                <LifeBuoy className="size-3.5" />Ask Telnyx
              </Button>
              <Status value={t.status} />
            </span>
          </div>
        ))}
      </Section>
      <Section icon={MessageSquareOff} title="Opt-out handling" hint="How STOP and START are handled.">
        <p className="px-4 py-3 text-[13px]">{d.opt_out.summary}</p>
      </Section>
      <SupportHistory onOpen={(subject) => setAsk(subject)} />
      <AskTelnyxSheet open={Boolean(ask)} onOpenChange={(o) => { if (!o) setAsk(null) }} subject={ask} />
    </div>
  )
}
