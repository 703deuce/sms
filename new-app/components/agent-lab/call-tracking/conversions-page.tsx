'use client'

import { cn } from '@/lib/utils'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Target } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/app/page-primitives'
import { ct, useCt } from '@/lib/calltrack/client'
import type { AdSetting, ConversionUpload, GbpLocation, GbpSwap } from '@/lib/calltrack/types'
import { money, phoneFmt, relTime } from '@/lib/calltrack/format'
import { CtFrame } from './ct-frame'
import { Chip, ErrorLine, Loading, SettingRow, SettingsCard, Toggle, inputCls, statusTone } from './ct-ui'

const STATUS: Record<string, string> = { pending: 'Queued', uploaded: 'Sent', validated: 'Tested', failed: 'Failed', skipped: 'Skipped' }
const PROVIDER = { google_ads: 'Google Ads', meta: 'Meta', ga4: 'Google Analytics', gbp: 'Google Business Profile' } as const
const PROVIDER_LABEL: Record<string, string> = { ...PROVIDER, hubspot: 'HubSpot', salesforce: 'Salesforce', zoho: 'Zoho', slack: 'Slack', servicetitan: 'ServiceTitan', housecall: 'Housecall Pro', whatconverts: 'WhatConverts' }
const KIND_LABEL: Record<string, string> = { click: 'Click conversion', call: 'Call conversion', capi: 'Phone call event', form: 'Form event', crm_record: 'CRM record', alert: 'Alert', conversion: 'Offline conversion', lead: 'Lead sync' }
const DESCRIPTION: Record<string, string> = {
  google_ads: 'Send each qualified call back to Google Ads as an offline conversion, so Smart Bidding learns which clicks become customers. Sent through the Data Manager API — the legacy Google Ads API upload path is closed to new integrations.',
  meta: 'Send each qualified call to Meta as a phone call event with a hashed phone number.',
  ga4: 'Send every qualified call and form as an event into Google Analytics 4, with the call attribution as custom dimensions.',
  gbp: 'Swap a Google Business Profile listing\u2019s primary number for a tracking number. The real number stays on the listing as secondary.',
}

function ProviderCard({ a, live }: { a: AdSetting; live: boolean }) {
  const [d, setD] = useState(a)
  const [secrets, setSecrets] = useState({ dm_client_secret: '', dm_refresh_token: '', ga_api_secret: '' })
  useEffect(() => setD(a), [a])
  const g = a.provider === 'google_ads'
  const ga = a.provider === 'ga4'
  const gbp = a.provider === 'gbp'
  const dirty = JSON.stringify(d) !== JSON.stringify(a) || Object.values(secrets).some(Boolean)
  async function save(patch?: Partial<AdSetting>) {
    try {
      const body: Record<string, unknown> = { ...d, ...patch, value_default_cents: d.value_default_cents }
      for (const [k, v] of Object.entries(secrets)) if (v) body[k] = v
      await ct(`ad-settings/${a.provider}`, { method: 'PATCH', body })
      setSecrets({ dm_client_secret: '', dm_refresh_token: '', ga_api_secret: '' })
      toast.success('Saved')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  async function test() {
    try {
      const r = await ct<{ status?: string; error?: string | null }>(`ads/${a.provider}/test`, { method: 'POST', body: {} })
      if (r.error) toast.error(r.error)
      else toast.success(`Test ${r.status ?? 'done'} — nothing was recorded, this was a dry run.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not run the test')
    }
  }
  return (
    <SettingsCard
      title={PROVIDER[a.provider]}
      description={DESCRIPTION[a.provider]}
    >
      {!gbp && (
        <SettingRow label="Send qualified calls" hint={live ? 'Live: conversions are uploaded to your ad account.' : 'Dry run: uploads are validated only and nothing changes in your ad account.'}>
          <Toggle checked={d.enabled} onChange={(v) => { setD({ ...d, enabled: v }); void save({ enabled: v }) }} label={`Send to ${PROVIDER[a.provider]}`} />
        </SettingRow>
      )}
      {gbp && (
        <SettingRow label="Number swaps" hint="Swaps are managed below. While this workspace is in dry run, swaps are validated only and the listing is not changed.">
          <p className="text-sm text-muted-foreground">Pick a location and a tracking number below to swap it in.</p>
        </SettingRow>
      )}
      {g && (
        <>
          <SettingRow label="Customer ID" hint="The Google Ads account number.">
            <input value={d.account_ref ?? ''} onChange={(e) => setD({ ...d, account_ref: e.target.value })} placeholder="123-456-7890" className={inputCls} />
          </SettingRow>
          <SettingRow label="Conversion action" hint="The numeric ID of the offline conversion action (Import from clicks). The Data Manager API does not take the resource name.">
            <input value={d.conversion_action ?? ''} onChange={(e) => setD({ ...d, conversion_action: e.target.value })} placeholder="7012345678" className={inputCls} />
          </SettingRow>
          <SettingRow label="Manager account ID" hint="Only if you reach this account through a manager account.">
            <input value={d.login_customer_id ?? ''} onChange={(e) => setD({ ...d, login_customer_id: e.target.value })} className={inputCls} />
          </SettingRow>
          <SettingRow label="Data Manager OAuth client ID" hint="Google Cloud OAuth client for the Data Manager API (scope: datamanager).">
            <input value={d.dm_client_id ?? ''} onChange={(e) => setD({ ...d, dm_client_id: e.target.value })} className={inputCls} />
          </SettingRow>
          <SettingRow label="Data Manager project ID" hint="The Google Cloud project the Data Manager API is enabled in.">
            <input value={d.dm_project_id ?? ''} onChange={(e) => setD({ ...d, dm_project_id: e.target.value })} className={inputCls} />
          </SettingRow>
          <SettingRow label="Data Manager client secret" hint={d.dm_configured ? 'Set — saved on the service, never shown again. Leave blank to keep it.' : 'Required, with the refresh token below, before any upload can run.'}>
            <input type="password" autoComplete="new-password" value={secrets.dm_client_secret} onChange={(e) => setSecrets({ ...secrets, dm_client_secret: e.target.value })} placeholder={d.dm_configured ? '••••••••' : ''} className={inputCls} />
          </SettingRow>
          <SettingRow label="Data Manager refresh token" hint="OAuth refresh token for the same client. The agent can walk you through creating it.">
            <input type="password" autoComplete="new-password" value={secrets.dm_refresh_token} onChange={(e) => setSecrets({ ...secrets, dm_refresh_token: e.target.value })} placeholder={d.dm_configured ? '••••••••' : ''} className={inputCls} />
          </SettingRow>
          {d.dm_configured && <p className="px-5 pb-3 text-xs text-muted-foreground">Data Manager credentials are set.</p>}
        </>
      )}
      {a.provider === 'meta' && (
        <SettingRow label="Pixel or dataset ID" hint="The dataset that receives call events.">
          <input value={d.dataset_id ?? ''} onChange={(e) => setD({ ...d, dataset_id: e.target.value })} placeholder="1234567890" className={inputCls} />
        </SettingRow>
      )}
      {ga && (
        <>
          <SettingRow label="Measurement ID" hint="The GA4 web stream ID, e.g. G-….">
            <input value={d.ga_measurement_id ?? ''} onChange={(e) => setD({ ...d, ga_measurement_id: e.target.value })} placeholder="G-…" className={inputCls} />
          </SettingRow>
          <SettingRow label="Measurement Protocol API secret" hint={d.ga_configured ? 'Set — saved on the service, never shown again. Leave blank to keep it.' : 'Create it in GA4 Admin → Data Streams → Measurement Protocol API secrets.'}>
            <input type="password" autoComplete="new-password" value={secrets.ga_api_secret} onChange={(e) => setSecrets({ ...secrets, ga_api_secret: e.target.value })} placeholder={d.ga_configured ? '••••••••' : ''} className={inputCls} />
          </SettingRow>
        </>
      )}
      {!gbp && (
        <SettingRow label="Default value" hint="Used when a call has no value of its own.">
          <div className="relative w-full">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">$</span>
            <input inputMode="decimal" value={(d.value_default_cents / 100).toString()} onChange={(e) => setD({ ...d, value_default_cents: Math.max(0, Math.round((Number(e.target.value) || 0) * 100)) })} className={cn(inputCls, 'pl-6')} />
          </div>
        </SettingRow>
      )}
      <div className="flex justify-end gap-2 px-5 py-3">
        {!gbp && <Button variant="outline" onClick={() => void test()}>Send test</Button>}
        {dirty && <Button onClick={() => void save()}>Save {PROVIDER[a.provider]}</Button>}
      </div>
    </SettingsCard>
  )
}

function GbpCard({ live }: { live: boolean }) {
  const gbp = useCt<{ locations: GbpLocation[]; swaps: GbpSwap[]; live: boolean }>('gbp', ['gbp'])
  const [location, setLocation] = useState('')
  const [number, setNumber] = useState('')
  const locs = gbp.data?.locations ?? []
  const swaps = gbp.data?.swaps ?? []
  const phoneOf = (l: GbpLocation) => l.phone_numbers?.primaryPhone ?? l.phoneNumbers?.primaryPhone ?? ''
  async function swap() {
    if (!location || !number.trim()) { toast.error('Pick a location and a tracking number'); return }
    try {
      const r = await ct<{ status?: string; dry_run?: boolean; real_number?: string }>('gbp/swap', { method: 'POST', body: { location_name: location, tracking_number: number.trim() } })
      toast.success(r.dry_run ? `Swap validated — the listing was not changed (real number ${r.real_number ?? ''} stays secondary).` : 'Swapped — the tracking number is now the primary number.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not swap the number')
    }
  }
  async function restore(locationName: string) {
    try {
      const r = await ct<{ status?: string; dry_run?: boolean }>('gbp/restore', { method: 'POST', body: { location_name: locationName } })
      toast.success(r.dry_run ? 'Restore validated — the listing was not changed.' : 'Restored — the real number is primary again.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not restore the number')
    }
  }
  return (
    <SettingsCard
      title="Google Business Profile number swap"
      description="Swap a listing's primary number for a tracking number, so calls from Google Search and Maps are tracked. The real number stays on the listing as secondary."
    >
      <ErrorLine error={gbp.error} />
      {gbp.loading ? <Loading rows={2} /> : locs.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">No locations found on the connected Google Business Profile account.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3 px-5 py-4">
            <label className="flex min-w-52 flex-1 flex-col gap-1 text-sm">
              <span className="text-muted-foreground">Location</span>
              <select value={location} onChange={(e) => setLocation(e.target.value)} className={inputCls}>
                <option value="">Choose a location…</option>
                {locs.map((l) => <option key={l.name} value={l.name}>{l.title ?? l.name}{phoneOf(l) ? ` — ${phoneOf(l)}` : ''}</option>)}
              </select>
            </label>
            <label className="flex min-w-44 flex-1 flex-col gap-1 text-sm">
              <span className="text-muted-foreground">Tracking number</span>
              <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="+1…" className={inputCls} />
            </label>
            <Button onClick={() => void swap()}>{live ? 'Swap number' : 'Validate swap'}</Button>
          </div>
          {swaps.length > 0 && (
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                    <th className="px-5 py-2.5">Location</th><th className="px-4 py-2.5">Tracking</th><th className="px-4 py-2.5">Real number</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {swaps.map((w) => (
                    <tr key={w.location_name}>
                      <td className="px-5 py-2.5 font-medium">{locs.find((l) => l.name === w.location_name)?.title ?? w.location_name}</td>
                      <td className="px-4 py-2.5 tabular">{phoneFmt(w.tracking_number ?? '')}</td>
                      <td className="px-4 py-2.5 tabular">{phoneFmt(w.real_number ?? '')}</td>
                      <td className="px-4 py-2.5"><Chip tone={statusTone(w.status)}>{w.status}</Chip></td>
                      <td className="px-4 py-2.5 text-right"><button type="button" className="text-sm text-primary max-md:min-h-11" onClick={() => void restore(w.location_name)}>Restore</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </SettingsCard>
  )
}

export function ConversionsPage() {
  const ads = useCt<{ items: AdSetting[]; live: boolean }>('ad-settings', ['conversion'])
  // Destinations are chosen here, at the send-back decision point — but only
  // the ones this customer actually has connected (connecting happens on the
  // Connections page, never here). A destination that is not connected simply
  // does not appear as a send option.
  const integ = useCt<{ items: { key: string; connected: boolean }[] }>('integrations', ['conversion'])
  const connectedKeys = integ.data ? new Set(integ.data.items.filter((i) => i.connected).map((i) => i.key)) : null
  const showProvider = (provider: string) => connectedKeys === null || connectedKeys.has(provider)
  const [status, setStatus] = useState('')
  const up = useCt<{ items: ConversionUpload[]; counts: { status: string; n: number }[]; live: boolean }>(`conversions?limit=100${status ? `&status=${status}` : ''}`, ['conversion'])
  const live = !!ads.data?.live
  const counts = up.data?.counts ?? []
  const n = (s: string) => counts.find((c) => c.status === s)?.n ?? 0
  async function retry(id: string) {
    try {
      await ct(`conversions/${id}/retry`, { method: 'POST' })
      toast.success('Queued again')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not retry')
    }
  }
  return (
    <CtFrame title="Conversions" subtitle="Tell Google Ads, Meta and Google Analytics which calls turned into real leads. Only qualified calls are ever sent.">
      <div className="flex flex-col gap-8">
        <ErrorLine error={ads.error ?? up.error} />
        <div className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-card px-5 py-3.5">
          <Chip tone={live ? 'success' : 'warning'}>{live ? 'Live' : 'Dry run'}</Chip>
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            {live ? 'Qualified calls are uploaded to your ad accounts.' : 'Nothing is sent to your ad accounts yet. Uploads are validated and logged below so you can check them first.'} Rules for what counts as qualified are in{' '}
            <Link href="/app/agent-lab/call-tracking/settings?tab=qualification" className="text-primary">Settings</Link>.
          </p>
        </div>
        {!ads.data ? <Loading rows={3} /> : ads.data.items.filter((a) => showProvider(a.provider)).map((a) => <ProviderCard key={a.provider} a={a} live={live} />)}
        {showProvider('gbp') && <GbpCard live={live} />}

        <section aria-labelledby="queue">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="queue" className="text-section-title font-semibold">Upload log</h2>
            <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className={cn(inputCls, 'w-auto min-w-36')}>
              <option value="">All ({counts.reduce((a, c) => a + c.n, 0)})</option>
              {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l} ({n(k)})</option>)}
            </select>
          </div>
          {(up.data?.items ?? []).length === 0 ? (
            <div className="rounded-card border border-border bg-card">
              <EmptyState icon={Target} title="Nothing to upload yet" description="When a call is qualified, it appears here and is sent to each connected ad account." />
            </div>
          ) : (
            <div className="overflow-x-auto rounded-card border border-border bg-card">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                    <th className="px-4 py-2.5">When</th><th className="px-4 py-2.5">Caller</th><th className="px-4 py-2.5">Sent to</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Value</th><th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {up.data?.items.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-2.5 text-muted-foreground">{relTime(u.created_at)}</td>
                      <td className="px-4 py-2.5">{u.call_id ? <Link href={`/app/agent-lab/call-tracking/calls?call=${u.call_id}`} className="font-medium hover:text-primary tabular">{phoneFmt(u.caller ?? u.form_phone ?? '')}</Link> : <span className="font-medium tabular">{phoneFmt(u.form_phone ?? '')}</span>}<span className="block text-xs text-muted-foreground">{[u.source_label, u.campaign].filter(Boolean).join(' · ')}{u.form_name ? ` · ${u.form_name}` : ''}</span></td>
                      <td className="px-4 py-2.5">{PROVIDER_LABEL[u.provider] ?? u.provider}<span className="block text-xs text-muted-foreground">{KIND_LABEL[u.kind] ?? u.kind}</span></td>
                      <td className="px-4 py-2.5"><Chip tone={statusTone(u.status)}>{STATUS[u.status] ?? u.status}</Chip>{u.error && <span className={cn('mt-1 block max-w-64 truncate text-xs', u.status === 'failed' ? 'text-destructive' : 'text-muted-foreground')} title={u.error}>{u.error}</span>}</td>
                      <td className="px-4 py-2.5 text-right tabular">{money(u.value_cents)}</td>
                      <td className="px-4 py-2.5 text-right">{u.status === 'failed' && <button type="button" className="text-sm text-primary max-md:min-h-11" onClick={() => void retry(u.id)}>Retry</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </CtFrame>
  )
}
