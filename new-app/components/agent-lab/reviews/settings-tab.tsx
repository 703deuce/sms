'use client'

import { useEffect, useState } from 'react'
import { Bell, Building2, CheckCircle2, Clock, ExternalLink, Globe, Loader2, MapPin, RefreshCw, Send, Sparkles, Store } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { rv, useRv } from '@/lib/reviews/client'
import { cn } from '@/lib/utils'
import { CopyButton, Loading, SettingRow, Toggle, inputCls, textareaCls } from '../call-tracking/ct-ui'
import { Pill, RvCard, ago } from './rv-ui'
import { ConfirmDialog } from '@/components/app/confirm-dialog'
import { SaveIndicator, useSaveStatus } from '@/components/app/save-state'
import type { Settings, Site } from './types'

type SettingsResp = { settings: Settings; live: boolean; sms_live: boolean; email_live: boolean; test_mode: boolean; public_base: string }
type Loc = { account: string; location: string; title: string; review_url: string | null; maps_url: string | null; place_id: string | null }
type Conn = { id: string; toolkit: string | null; name: string; description: string; status: string; connected: boolean; supported: boolean; note?: string }

function useSaver(reload: () => void, status?: { begin: () => void; done: () => void; fail: () => void }) {
  return async (patch: Record<string, unknown>) => {
    status?.begin()
    try { await rv('settings', { method: 'PATCH', body: patch }); reload(); status?.done() } catch (e) { status?.fail(); toast.error(e instanceof Error ? e.message : 'Could not save') }
  }
}

function Text({ k, s, save, placeholder, type = 'text', className, label }: { k: string; s: Settings; save: (p: Record<string, unknown>) => void; placeholder?: string; type?: string; className?: string; label: string }) {
  const [v, setV] = useState(s[k] ?? '')
  useEffect(() => setV(s[k] ?? ''), [s, k])
  const id = `rv-setting-${k}`
  return (
    <span className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</label>
      <input id={id} type={type} className={cn(inputCls, 'h-9', className)} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => v !== (s[k] ?? '') && save({ [k]: v })} />
    </span>
  )
}

function GoogleCard({ sites, reloadSites }: { sites: Site[]; reloadSites: () => void }) {
  const g = sites.find((x) => x.kind === 'google')
  const [locs, setLocs] = useState<Loc[] | null>(null)
  const [busy, setBusy] = useState<'load' | 'sync' | null>(null)
  const [confirmUnlink, setConfirmUnlink] = useState(false)
  const { data: conns } = useRv<{ items: Conn[]; note: string }>('connections', [])
  const gbp = conns?.items.find((c) => c.id === 'google_business_profile')
  const load = async () => { setBusy('load'); try { setLocs((await rv<{ items: Loc[] }>('google/locations')).items) } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not load listings') } finally { setBusy(null) } }
  const pick = async (l: Loc) => {
    if (!g) return
    await rv(`sites/${g.id}`, { method: 'PATCH', body: { external_ref: l.location, review_url: l.review_url ?? g.review_url, profile_url: l.maps_url, monitor: true, enabled: true, name: 'Google' } })
    reloadSites(); toast.success(`Linked ${l.title}`)
  }
  const sync = async (id: string) => { setBusy('sync'); try { const r = await rv<{ fetched?: number; new?: number }>(`sites/${id}/sync`, { method: 'POST', body: {} }); toast.success(`Checked: ${r.new ?? 0} new review${r.new === 1 ? '' : 's'}`); reloadSites() } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not check') } finally { setBusy(null) } }
  return (
    <RvCard icon={Store} title="Google Business Profile" description="Your own Google listing. Reviews come in automatically and replies post back to Google."
      actions={gbp ? (gbp.connected ? <Pill tone="success"><CheckCircle2 className="size-3" />Connected</Pill> : <Pill tone="warning">Not connected</Pill>) : undefined}>
      {g?.external_ref ? (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-surface-raised p-4">
          <MapPin className="size-5 text-primary" />
          <div className="min-w-0 flex-1"><div className="text-sm font-medium">Linked listing</div><div className="truncate text-xs text-muted-foreground">{g.external_ref}</div>
            <div className="mt-1 text-xs text-muted-foreground">{g.last_polled_at ? `Last checked ${ago(g.last_polled_at)}` : 'Not checked yet'}{g.last_error ? <span className="text-destructive"> · {g.last_error}</span> : null}</div></div>
          <Button size="sm" variant="outline" disabled={busy === 'sync'} onClick={() => sync(g.id)}>{busy === 'sync' ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}Check now</Button>
          <Button size="sm" variant="ghost" onClick={load}>Change</Button>
          <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setConfirmUnlink(true)}>Unlink</Button>
          <ConfirmDialog open={confirmUnlink} title="Unlink this Google listing?" description="Reviews already in the inbox stay, but no new Google reviews will come in." confirmLabel="Unlink listing" destructive onClose={() => setConfirmUnlink(false)} onConfirm={async () => { setConfirmUnlink(false); try { await rv(`sites/${g.id}`, { method: 'PATCH', body: { external_ref: null, monitor: false } }); reloadSites(); toast.success('Google listing unlinked') } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not unlink') } }} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3"><p className="flex-1 text-sm text-muted-foreground">Pick which of your Google listings this is. We read reviews from it and post your replies.</p>
          <Button size="sm" onClick={load} disabled={busy === 'load'}>{busy === 'load' ? <Loader2 className="size-4 animate-spin" /> : <MapPin className="size-4" />}Find my listings</Button></div>
      )}
      {locs ? (
        <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
          {locs.length ? locs.map((l) => (
            <li key={l.location} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1"><div className="text-sm font-medium">{l.title}</div><div className="truncate text-xs text-muted-foreground">{l.review_url ? 'Review link ready' : 'Verify this listing on Google to get its review link'}</div></div>
              {l.maps_url ? <a className="text-xs text-primary hover:underline" href={l.maps_url} target="_blank" rel="noreferrer">Maps<ExternalLink className="ml-0.5 inline size-3" /></a> : null}
              {g?.external_ref === l.location ? <Pill tone="success">Linked</Pill> : <Button size="sm" variant="outline" onClick={() => pick(l)}>Use this</Button>}
            </li>
          )) : <li className="p-4 text-sm text-muted-foreground">No listings found on your connected Google account.</li>}
        </ul>
      ) : null}
      <p className="mt-3 text-xs text-muted-foreground">Other review sites and apps appear where you use them — sharing a review, sending a request — showing only the ones this business has connected. Manage connections on the Connections page.</p>
    </RvCard>
  )
}

export function SettingsTab() {
  const { data, reload } = useRv<SettingsResp>('settings', ['settings'])
  const { data: sites, reload: reloadSites } = useRv<{ items: Site[] }>('sites', ['site'])
  const saveStatus = useSaveStatus()
  const save = useSaver(reload, saveStatus)
  if (!data || !sites) return <Loading rows={10} />
  const s = data.settings
  const b = (k: string) => s[k] === '1' || s[k] === 'true'
  const pageUrl = s.slug ? `${data.public_base}/r/b/${s.slug}` : null
  const hours = Array.from({ length: 24 }, (_, h) => h)
  const hl = (h: number) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`
  return (
    <div className="flex flex-col gap-6 pb-24">
      <div className="flex items-center justify-end"><SaveIndicator status={saveStatus.status} /></div>
      <RvCard icon={Send} title="Sending" description="How requests go out right now">
        <div className="grid gap-3 sm:grid-cols-3">
          {[{ label: 'Texts', on: data.sms_live }, { label: 'Emails', on: data.email_live }, { label: 'Google replies', on: data.live && b('post_replies') }].map((x) => (
            <div key={x.label} className="flex items-center justify-between rounded-lg border border-border p-3.5"><span className="text-sm font-medium">{x.label}</span>{x.on ? <Pill tone="success">Live</Pill> : <Pill>Saved, not posted</Pill>}</div>
          ))}
        </div>
        {data.test_mode ? <p className="mt-3 text-xs text-warning">Test mode is on: requests only go to the test email and phone. Everyone else is held and shown as “Held (test mode)”.</p> : null}
      </RvCard>

      <RvCard icon={Building2} title="Business" description="Shown on your review page, emails and public reviews page" bodyClassName="divide-y divide-border p-0 sm:p-0" flush>
        <SettingRow label="Business name"><Text k="business_name" s={s} save={save} className="w-72" label="Business name" /></SettingRow>
        <SettingRow label="Page address" hint={pageUrl ? <span className="inline-flex items-center gap-1.5">{pageUrl}<CopyButton text={pageUrl} /></span> : 'Pick a short name, like your business name'}><Text k="slug" s={s} save={save} placeholder="harbor-auto" className="w-72" label="Page address" /></SettingRow>
        <SettingRow label="Logo link" hint="A square image works best"><Text k="logo_url" s={s} save={save} placeholder="https://…" className="w-72" label="Logo link" /></SettingRow>
        <SettingRow label="Reply-to email" hint="Where customer replies to request emails go"><Text k="reply_to_email" s={s} save={save} type="email" placeholder="you@yourbusiness.com" className="w-72" label="Reply-to email" /></SettingRow>
        <SettingRow label="Public reviews page" hint="All your reviews on one shareable page, with structured data search engines can read"><Toggle checked={b('public_page')} onChange={(v) => save({ public_page: v })} label="Public reviews page" /></SettingRow>
      </RvCard>

      <GoogleCard sites={sites.items} reloadSites={reloadSites} />

      <RvCard icon={Globe} title="Monitored sites" description="Every site Transovo watches for new reviews. Turn monitoring off for a site and its reviews stop coming in; reviews already here stay.">
        {sites.items.length ? (
          <ul className="divide-y divide-border">
            {sites.items.map((site) => (
              <li key={site.id} className="flex min-h-12 flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{site.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {site.monitor ? 'Monitoring on' : 'Monitoring off'}
                    {site.enabled === false ? ' · Site disabled' : ''}
                    {site.last_polled_at ? ` · Last checked ${ago(site.last_polled_at)}` : ' · Not checked yet'}
                    {typeof site.reviews_here === 'number' ? ` · ${site.reviews_here} review${site.reviews_here === 1 ? '' : 's'} here` : ''}
                    {site.last_error ? <span className="text-destructive"> · {site.last_error}</span> : null}
                  </div>
                </div>
                <span className="inline-flex items-center gap-2">
                  {site.monitor ? <Pill tone="success">Monitoring</Pill> : <Pill>Off</Pill>}
                  <Toggle checked={site.monitor} label={`Monitor ${site.name}`} onChange={async (v) => { saveStatus.begin(); try { await rv(`sites/${site.id}`, { method: 'PATCH', body: { monitor: v } }); reloadSites(); saveStatus.done() } catch (e) { saveStatus.fail(); toast.error(e instanceof Error ? e.message : 'Could not update monitoring') } }} />
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No sites yet. Link your Google listing above and it will appear here.</p>}
      </RvCard>

      <RvCard icon={Clock} title="Request rules" description="Keep requests polite and compliant" bodyClassName="divide-y divide-border p-0 sm:p-0" flush>
        <SettingRow label="Don't ask the same customer again for" hint="Days between requests to one person"><div className="flex items-center gap-2"><Text k="throttle_days" s={s} save={save} type="number" className="w-20" label="Days between requests" /><span className="text-sm text-muted-foreground">days</span></div></SettingRow>
        <SettingRow label="Quiet hours" hint="Nothing is sent overnight. Requests wait until morning.">
          <div className="flex items-center gap-2 text-sm">
            <select className={cn(inputCls, 'h-9 w-auto')} value={s.quiet_start} onChange={(e) => save({ quiet_start: e.target.value })} aria-label="Quiet hours start">{hours.map((h) => <option key={h} value={h}>{hl(h)}</option>)}</select>to
            <select className={cn(inputCls, 'h-9 w-auto')} value={s.quiet_end} onChange={(e) => save({ quiet_end: e.target.value })} aria-label="Quiet hours end">{hours.map((h) => <option key={h} value={h}>{hl(h)}</option>)}</select>
          </div>
        </SettingRow>
        <SettingRow label="Daily limit" hint="Most requests sent in one day"><Text k="daily_cap" s={s} save={save} type="number" className="w-24" label="Daily limit" /></SettingRow>
      </RvCard>

      <RvCard icon={Bell} title="Alerts" description="Hear about unhappy customers fast" bodyClassName="divide-y divide-border p-0 sm:p-0" flush>
        <SettingRow label="Alert me at" hint="New reviews at or below this rating, and all private feedback">
          <select className={cn(inputCls, 'h-9 w-auto')} value={s.alert_threshold} onChange={(e) => save({ alert_threshold: e.target.value })} aria-label="Alert threshold">{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''} or lower</option>)}</select>
        </SettingRow>
        <SettingRow label="Email alerts" hint={s.reply_to_email ? `Sent to ${s.reply_to_email}` : 'Add a reply-to email above to get these'}><Toggle checked={b('alert_email')} onChange={(v) => save({ alert_email: v })} label="Email alerts" /></SettingRow>
        <SettingRow label="Agent follow-up" hint="Your agent also flags bad reviews and private feedback in chat and suggests a reply"><Pill tone="success">Always on</Pill></SettingRow>
      </RvCard>

      <RvCard icon={Sparkles} title="AI replies" description="Draft replies in your voice. You approve before anything posts." bodyClassName="divide-y divide-border p-0 sm:p-0" flush>
        <SettingRow label="Your reply voice" stack hint="The AI never offers discounts or asks anyone to change a review.">
          <VoiceBox value={s.ai_voice ?? ''} onSave={(v) => save({ ai_voice: v })} />
        </SettingRow>
        <SettingRow label="Draft a reply for every new review"><Toggle checked={b('auto_draft')} onChange={(v) => save({ auto_draft: v })} label="Draft a reply for every new review" /></SettingRow>
        <SettingRow label="Post replies to Google and Facebook" hint="Opt in to post replies from Transovo. While this is off, replies are saved as drafts for you to post."><Toggle checked={b('post_replies')} onChange={(v) => save({ post_replies: v })} label="Post replies to Google and Facebook" /></SettingRow>
        <SettingRow label="Post replies to 5-star reviews automatically" hint="Only when reply posting above is on. Off until you trust the drafts"><Toggle checked={b('auto_reply_positive')} onChange={(v) => save({ auto_reply_positive: v })} label="Post replies to 5-star reviews automatically" /></SettingRow>
        <SettingRow label="Share 5-star reviews to social automatically" hint="Creates a ready-to-post card for each new top review"><Toggle checked={b('share_auto')} onChange={(v) => save({ share_auto: v })} label="Share top reviews automatically" /></SettingRow>
        <SettingRow label="Check review sites every">
          <select className={cn(inputCls, 'h-9 w-auto')} value={s.poll_minutes} onChange={(e) => save({ poll_minutes: e.target.value })} aria-label="Check every">{[15, 30, 60, 180, 720].map((n) => <option key={n} value={n}>{n < 60 ? `${n} minutes` : `${n / 60} hour${n > 60 ? 's' : ''}`}</option>)}</select>
        </SettingRow>
      </RvCard>
    </div>
  )
}

function VoiceBox({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <div className="flex w-full flex-col gap-2">
      <label htmlFor="rv-reply-voice" className="text-xs font-medium text-muted-foreground">How your replies should sound</label>
      <textarea id="rv-reply-voice" rows={3} className={textareaCls} value={v} onChange={(e) => setV(e.target.value)} />
      <div className="flex justify-end"><Button size="sm" variant="outline" disabled={v === value} onClick={() => onSave(v)}>Save voice</Button></div>
    </div>
  )
}
