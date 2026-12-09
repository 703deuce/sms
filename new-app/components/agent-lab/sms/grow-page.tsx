'use client'

import { useCallback, useEffect, useState } from 'react'
import { Archive, Check, Copy, Download, Hash, Loader2, QrCode, Smartphone, UserPlus } from 'lucide-react'
import { HeroHeader, StatStrip } from '@/components/app/hero-header'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { copyText } from '@/lib/copy'
import { formatPhone, smsApi } from './api'

type Optin = {
  id: string; name: string; slug: string; keyword?: string | null; list_tag: string; headline: string; description: string
  consent_text: string; double_optin: boolean; welcome_text: string; active: boolean; views: number; signups: number; pending: number; join_url: string
}

const inputCls = 'h-9 w-full rounded-md border border-border bg-background px-2.5 text-[13px] outline-none focus:border-primary'
const areaCls = 'w-full rounded-md border border-border bg-background px-2.5 py-2 text-[13px] outline-none focus:border-primary'

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[12px] font-medium">{label}</span>
      {children}
      {hint && <span className="text-[11.5px] text-muted-foreground">{hint}</span>}
    </label>
  )
}

export function GrowPage() {
  const [items, setItems] = useState<Optin[] | null>(null)
  const [integrations, setIntegrations] = useState<any[] | null>(null)
  const [config, setConfig] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const [f, setF] = useState({ name: '', keyword: '', list_tag: 'sms-list', headline: '', description: '', consent_text: '', welcome_text: '', double_optin: true })

  const load = useCallback(async () => {
    try {
      const [o, i] = await Promise.all([smsApi<{ items: Optin[] }>('optins'), smsApi<{ items: any[] }>('integrations').catch(() => ({ items: [] }))])
      setItems(o.items); setIntegrations(i.items); setErr(null)
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not load opt-in forms'); setItems([]) }
  }, [])
  useEffect(() => { load(); smsApi('config').then(setConfig).catch(() => {}) }, [load])

  const create = async () => {
    setBusy(true); setErr(null)
    try {
      await smsApi('optins', { body: { name: f.name, keyword: f.keyword || undefined, list_tag: f.list_tag, headline: f.headline, description: f.description, consent_text: f.consent_text, welcome_text: f.welcome_text, double_optin: f.double_optin } })
      setF({ name: '', keyword: '', list_tag: 'sms-list', headline: '', description: '', consent_text: '', welcome_text: '', double_optin: true })
      await load()
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not create the form') } finally { setBusy(false) }
  }

  // R-CLIP: shared helper reports the real outcome (Copied / Could not copy) instead of swallowing a refusal.
  const copy = async (key: string, text: string) => { if (await copyText(text)) { setCopied(key); setTimeout(() => setCopied(null), 1500) } }
  const totals = { forms: items?.length ?? 0, signups: (items ?? []).reduce((n, o) => n + o.signups, 0), pending: (items ?? []).reduce((n, o) => n + o.pending, 0), views: (items ?? []).reduce((n, o) => n + o.views, 0) }
  const number = config?.default_from ? formatPhone(config.default_from) : 'your Transovo number'

  return (
    <div className="flex flex-col gap-6">
      <HeroHeader icon={UserPlus} kicker="SMS" title="Grow your list" description="Signup forms, text-to-join keywords and QR codes that add people to your texting list — with their consent recorded, every time.">
        {items && <StatStrip items={[{ label: 'Signup forms', value: totals.forms }, { label: 'Subscribers gained', value: totals.signups }, { label: 'Waiting to confirm', value: totals.pending }, { label: 'Form views', value: totals.views }]} />}
      </HeroHeader>

      {err && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">{err}</p>}

      <section className="overflow-hidden rounded-card border border-border bg-card">
        <div className="flex items-start gap-3 border-b border-border px-4 py-3">
          <span className="mt-0.5 inline-flex size-7 items-center justify-center rounded-md bg-accent text-primary"><Smartphone className="size-4" /></span>
          <div><h2 className="text-sm font-semibold">New signup form</h2><p className="text-[12.5px] text-muted-foreground">One form gives you a hosted signup page, a QR code, a website embed, and a text-to-join keyword — all feeding the same list.</p></div>
        </div>
        <div className="grid gap-3 px-4 py-4 sm:grid-cols-2">
          <Field label="Form name"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Counter sign at the register" /></Field>
          <Field label="Text-to-join keyword" hint="People text this word to your number to join. Leave blank for page/QR only."><input className={inputCls} value={f.keyword} onChange={(e) => setF({ ...f, keyword: e.target.value.toUpperCase() })} placeholder="DEALS" /></Field>
          <Field label="List tag" hint="Everyone who joins gets this tag in Contacts, so campaigns can text just this list."><input className={inputCls} value={f.list_tag} onChange={(e) => setF({ ...f, list_tag: e.target.value })} placeholder="sms-list" /></Field>
          <Field label="Headline on the signup page"><input className={inputCls} value={f.headline} onChange={(e) => setF({ ...f, headline: e.target.value })} placeholder="Get 10% off your first order" /></Field>
          <div className="sm:col-span-2"><Field label="What people see on the page"><textarea className={areaCls} rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Join our text list for offers and updates. About 4 messages a month." /></Field></div>
          <div className="sm:col-span-2"><Field label="Consent wording" hint="Shown word-for-word next to the consent box, and saved with each signup as the proof of consent."><textarea className={areaCls} rows={2} value={f.consent_text} onChange={(e) => setF({ ...f, consent_text: e.target.value })} placeholder="Yes, text me offers and updates. Msg & data rates may apply. Reply STOP to opt out, HELP for help." /></Field></div>
          <div className="sm:col-span-2"><Field label="Welcome text (sent right after they confirm)"><textarea className={areaCls} rows={2} value={f.welcome_text} onChange={(e) => setF({ ...f, welcome_text: e.target.value })} placeholder="You're in! Show this text for 10% off. Reply STOP to opt out." /></Field></div>
          <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
            <input type="checkbox" checked={f.double_optin} onChange={(e) => setF({ ...f, double_optin: e.target.checked })} className="size-4" />
            Double opt-in — text them a confirmation first; they only join when they confirm (recommended)
          </label>
        </div>
        <div className="border-t border-border px-4 py-3">
          <Button onClick={create} disabled={busy || !f.name.trim()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />} Create signup form</Button>
        </div>
      </section>

      {items === null && <div className="flex items-center gap-2 py-4 text-[13px] text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading your forms…</div>}
      {items?.length === 0 && <p className="text-[13px] text-muted-foreground">No signup forms yet. Create one above and put its QR code on the counter, its link on your website, and its keyword on your receipts.</p>}
      {items?.map((o) => {
        const qr = `/api/agent-lab/sms/public/optins/${o.slug}/qr.svg`
        const embed = `<a href="${o.join_url}">Join our text list</a>`
        return (
          <section key={o.id} className="overflow-hidden rounded-card border border-border bg-card">
            <div className="flex flex-wrap items-start gap-4 px-4 py-4">
              <img src={qr} alt={`QR code for ${o.name}`} className="aspect-square w-28 rounded-md bg-white p-1.5 ring-1 ring-border" loading="lazy" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold">{o.name}</h3>
                  <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold uppercase tracking-wide', o.active ? 'bg-success/10 text-success' : 'bg-warning/15 text-warning-foreground')}>{o.active ? 'Live' : 'Off'}</span>
                  <span className="text-[12px] text-muted-foreground">{o.double_optin ? 'Double opt-in' : 'Single opt-in'} · tag: {o.list_tag}</span>
                </div>
                <p className="mt-1 break-all text-[13px]"><a className="text-primary underline-offset-2 hover:underline" href={o.join_url} target="_blank" rel="noreferrer">{o.join_url}</a></p>
                {o.keyword && <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted-foreground"><Hash className="size-3.5" />Or text <span className="font-semibold text-foreground">{o.keyword}</span> to {number}</p>}
                <p className="mt-1 text-[12.5px] text-muted-foreground">{o.signups} subscribed · {o.pending} waiting to confirm · {o.views} page views</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => copy(`url-${o.id}`, o.join_url)}>{copied === `url-${o.id}` ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy link</Button>
                  <a href={qr} download={`qr-${o.slug}.svg`} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted"><Download className="size-3.5" /> QR code</a>
                  <Button variant="outline" size="sm" onClick={() => copy(`embed-${o.id}`, embed)}>{copied === `embed-${o.id}` ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy website embed</Button>
                  <Button variant="ghost" size="sm" onClick={async () => { await smsApi(`optins/${o.id}/archive`, { body: {} }); load() }}><Archive className="size-3.5" /> Archive</Button>
                </div>
              </div>
              <QrCode className="size-4 shrink-0 text-muted-foreground" />
            </div>
          </section>
        )
      })}

      {integrations && integrations.filter((i: any) => i.status === 'connected' || i.status === 'native').length > 0 && (
        <section className="overflow-hidden rounded-card border border-border bg-card">
          <div className="border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">Connected apps your list can use</h2><p className="text-[12.5px] text-muted-foreground">The apps you have connected, wired to SMS through the broker. Manage connections on the Connections page. If a direct call ever fails, your agent does it instead and the result lands back here.</p></div>
          <div className="divide-y divide-border">
            {integrations.filter((i: any) => i.status === 'connected' || i.status === 'native').map((i: any) => (
              <div key={i.id || i.toolkit} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
                <span className="font-medium">{i.name}</span><span className="text-muted-foreground">{i.for}</span>
                <span className="ml-auto inline-flex h-5 items-center rounded bg-success/10 px-1.5 text-[11px] font-semibold uppercase tracking-wide text-success">{i.status === 'native' ? 'Built in' : 'Connected'}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
