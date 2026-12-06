'use client'

import { useCallback, useEffect, useState } from 'react'
import { BadgeCheck, Building2, Loader2, MessageSquareOff, PhoneCall, Plug, ShieldCheck, PhoneIncoming, ToggleLeft } from 'lucide-react'
import { HeroHeader, StatStrip } from '@/components/app/hero-header'
import { cn } from '@/lib/utils'
import { formatPhone, fullTime, smsApi } from './api'
import { RegistrationsSection } from './registrations-section'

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
  const [integrations, setIntegrations] = useState<any[] | null>(null)
  useEffect(() => { smsApi('compliance').then(setD).catch((e) => setErr(e.message)) }, [])
  useEffect(() => { smsApi<{ items: any[] }>('compliance/integrations').then((r) => setIntegrations(r.items)).catch(() => setIntegrations([])) }, [])
  const hero = (
    <HeroHeader icon={ShieldCheck} kicker="Compliance" title="Carrier registrations" description="What lets your numbers text: A2P 10DLC brand and campaigns, toll-free verification, and opt-outs. Register below; live carrier records are shown underneath.">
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
      <RegistrationsSection />
      <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground"><ShieldCheck className="size-4" />The carrier records below are read from Telnyx as-is; the registration form above never edits an existing registration.</p>
      <Section icon={Building2} title="A2P 10DLC brand" hint="Your business identity with The Campaign Registry. Needed for texting from local (10-digit) numbers.">
        {d.brands.length === 0 && <p className="px-4 py-3 text-[13px] text-muted-foreground">No brand registered.</p>}
        {d.brands.map((b: any) => (
          <div key={b.tcr_brand_id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
            <span className="font-medium">{b.name}</span>
            <span className="text-muted-foreground">TCR {b.tcr_brand_id} · {String(b.entity_type ?? '').replace(/_/g, ' ').toLowerCase()}</span>
            <span className="ml-auto"><Status value={b.identity_status} /></span>
          </div>
        ))}
      </Section>
      <Section icon={BadgeCheck} title="10DLC campaigns" hint="What you told carriers you will text about. Each local number must be assigned to an active campaign.">
        {d.campaigns.length === 0 && <p className="px-4 py-3 text-[13px] text-muted-foreground">No campaigns.</p>}
        {d.campaigns.map((c: any) => (
          <div key={c.id} className="grid gap-1 px-4 py-3 text-[13px] sm:grid-cols-[1fr_1.4fr_auto] sm:items-center">
            <span><span className="font-medium">{c.tcr_campaign_id ?? c.id}</span> <span className="text-muted-foreground">· {c.usecase}</span></span>
            <span className="text-muted-foreground">{c.numbers.length ? c.numbers.map(formatPhone).join(', ') : 'No numbers assigned'}</span>
            <Status value={c.status} />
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
            <span className="ml-auto"><Status value={t.status} /></span>
          </div>
        ))}
      </Section>

      <SubmissionStatus />
      <CallHandlingSection />
      <Section icon={MessageSquareOff} title="Opt-out handling" hint="How STOP and START are handled.">
        <p className="px-4 py-3 text-[13px]">{d.opt_out.summary}</p>
      </Section>
      {integrations && integrations.filter((i: any) => i.status === 'connected' || i.status === 'native').length > 0 && (
        <Section icon={Plug} title="Connected apps compliance uses" hint="The apps you have connected that this page works through. Manage connections on the Connections page. If a direct call ever fails, your agent does it instead and the result lands back here.">
          {integrations.filter((i: any) => i.status === 'connected' || i.status === 'native').map((i: any) => (
            <div key={i.id || i.toolkit} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
              <span className="font-medium">{i.name}</span><span className="text-muted-foreground">{i.for}</span>
              <span className="ml-auto inline-flex h-5 items-center rounded bg-success/10 px-1.5 text-[11px] font-semibold uppercase tracking-wide text-success">{i.status === 'native' ? 'Built in' : 'Connected'}</span>
            </div>
          ))}
        </Section>
      )}
    </div>
  )
}

function SubmissionStatus() {
  const [d, setD] = useState<any>(null)
  useEffect(() => { smsApi('compliance/status').then(setD).catch(() => setD(null)) }, [])
  if (!d) return null
  return (
    <Section icon={PhoneIncoming} title="Submission status & texting gate" hint="A number can text only after its registration is approved. Approvals and rejections arrive from Telnyx by webhook and land here.">
      {d.numbers.length === 0 && <p className="px-4 py-3 text-[13px] text-muted-foreground">No numbers provisioned yet.</p>}
      {d.numbers.map((n: any) => (
        <div key={n.phone_number} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
          <span className="font-medium tabular-nums">{formatPhone(n.phone_number)}</span>
          <span className="text-muted-foreground">{n.why}</span>
          <span className={cn('ml-auto inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold uppercase tracking-wide', n.can_text ? 'bg-success/10 text-success' : 'bg-warning/15 text-warning-foreground')}>{n.can_text ? 'Can text' : 'Texting blocked'}</span>
        </div>
      ))}
      {d.registrations.map((r: any) => (
        <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
          <span className="font-medium">{r.kind === 'a2p' ? 'A2P 10DLC' : 'Toll-free verification'}{r.phone_number ? ` · ${formatPhone(r.phone_number)}` : ''}</span>
          {r.rejection_reason && <span className="text-destructive">{r.rejection_reason}</span>}
          <span className="ml-auto flex items-center gap-2">
            {(r.status === 'rejected' || (!!r.rejection_reason && r.status === 'draft')) && (
              <button type="button" className="inline-flex h-7 items-center rounded-md border border-border px-2.5 text-[12px] font-medium hover:bg-muted" onClick={() => window.dispatchEvent(new CustomEvent('transovo:fix-registration', { detail: { id: r.id } }))}>Fix &amp; resubmit</button>
            )}
            <Status value={r.telnyx_status ?? r.status} />
          </span>
        </div>
      ))}
    </Section>
  )
}

function CallHandlingSection() {
  const [scopes, setScopes] = useState<Record<string, any>>({})
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const out: Record<string, any> = {}
    for (const sc of ['receptionist', 'calltracking']) { try { out[sc] = await smsApi(`call-handling?scope=${sc}`) } catch {} }
    setScopes(out)
  }, [])
  useEffect(() => { load() }, [load])
  const flip = async (scope: string, key: string, val: boolean) => {
    setBusy(true)
    try { const r = await smsApi('call-handling', { method: 'PUT', body: { scope, [key]: val } }); setScopes((s) => ({ ...s, [scope]: r })) } catch {} finally { setBusy(false) }
  }
  return (
    <Section icon={ToggleLeft} title="Call handling (Telnyx)" hint="Transcription, call recording and voicemail — set separately for the AI receptionist and for call tracking. Changes apply to new calls.">
      {(['receptionist', 'calltracking'] as const).map((sc) => (
        <div key={sc} className="px-4 py-3">
          <p className="mb-2 text-[13px] font-medium">{sc === 'receptionist' ? 'AI receptionist' : 'Call tracking'}</p>
          <div className="flex flex-wrap gap-4">
            {(['transcription', 'recording', 'voicemail'] as const).map((k) => (
              <label key={k} className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" disabled={busy || !scopes[sc]} checked={!!scopes[sc]?.[k]} onChange={(e) => flip(sc, k, e.target.checked)} />
                <span className="capitalize">{k}</span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </Section>
  )
}
