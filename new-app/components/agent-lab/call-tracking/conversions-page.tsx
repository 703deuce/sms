'use client'

import { cn } from '@/lib/utils'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Plug, Target } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/app/page-primitives'
import { ct, useCt } from '@/lib/calltrack/client'
import type { AdSetting, ConversionUpload } from '@/lib/calltrack/types'
import { money, phoneFmt, relTime } from '@/lib/calltrack/format'
import { CtFrame } from './ct-frame'
import { Chip, ErrorLine, Loading, SettingRow, SettingsCard, Toggle, inputCls, statusTone } from './ct-ui'

const STATUS: Record<string, string> = { pending: 'Queued', uploaded: 'Sent', validated: 'Tested', failed: 'Failed', skipped: 'Skipped' }
const PROVIDER = { google_ads: 'Google Ads', meta: 'Meta' } as const

function ProviderCard({ a, live }: { a: AdSetting; live: boolean }) {
  const [d, setD] = useState(a)
  useEffect(() => setD(a), [a])
  const g = a.provider === 'google_ads'
  const dirty = JSON.stringify(d) !== JSON.stringify(a)
  async function save(patch?: Partial<AdSetting>) {
    try {
      await ct(`ad-settings/${a.provider}`, { method: 'PATCH', body: { ...d, ...patch, value_default_cents: d.value_default_cents } })
      toast.success('Saved')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  async function connect() {
    try {
      const r = await ct<{ url?: string | null; note?: string }>(`ads/${a.provider}/connect`, { method: 'POST' })
      if (r.url) window.open(r.url, '_blank', 'noopener')
      else toast.message(r.note ?? 'Already connected')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start the connection')
    }
  }
  return (
    <SettingsCard
      title={PROVIDER[a.provider]}
      description={g ? 'Send each qualified call back to Google Ads as an offline conversion, so Smart Bidding learns which clicks become customers.' : 'Send each qualified call to Meta as a phone call event with a hashed phone number.'}
      actions={<Button variant="outline" size="sm" onClick={() => void connect()}><Plug className="size-3.5" />Connect</Button>}
    >
      <SettingRow label="Send qualified calls" hint={live ? 'Live: conversions are uploaded to your ad account.' : 'Dry run: uploads are validated only and nothing changes in your ad account.'}>
        <Toggle checked={d.enabled} onChange={(v) => { setD({ ...d, enabled: v }); void save({ enabled: v }) }} label={`Send to ${PROVIDER[a.provider]}`} />
      </SettingRow>
      <SettingRow label={g ? 'Customer ID' : 'Pixel or dataset ID'} hint={g ? 'The Google Ads account number.' : 'The dataset that receives call events.'}>
        <input value={(g ? d.account_ref : d.dataset_id) ?? ''} onChange={(e) => setD({ ...d, [g ? 'account_ref' : 'dataset_id']: e.target.value })} placeholder={g ? '123-456-7890' : '1234567890'} className={inputCls} />
      </SettingRow>
      {g && (
        <>
          <SettingRow label="Conversion action" hint="The offline conversion action to credit.">
            <input value={d.conversion_action ?? ''} onChange={(e) => setD({ ...d, conversion_action: e.target.value })} placeholder="customers/…/conversionActions/…" className={inputCls} />
          </SettingRow>
          <SettingRow label="Manager account ID" hint="Only if you reach this account through a manager account.">
            <input value={d.login_customer_id ?? ''} onChange={(e) => setD({ ...d, login_customer_id: e.target.value })} className={inputCls} />
          </SettingRow>
        </>
      )}
      <SettingRow label="Default value" hint="Used when a call has no value of its own.">
        <div className="relative w-full">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">$</span>
          <input inputMode="decimal" value={(d.value_default_cents / 100).toString()} onChange={(e) => setD({ ...d, value_default_cents: Math.max(0, Math.round((Number(e.target.value) || 0) * 100)) })} className={cn(inputCls, 'pl-6')} />
        </div>
      </SettingRow>
      {dirty && (
        <div className="flex justify-end px-5 py-3"><Button onClick={() => void save()}>Save {PROVIDER[a.provider]}</Button></div>
      )}
    </SettingsCard>
  )
}

export function ConversionsPage() {
  const ads = useCt<{ items: AdSetting[]; live: boolean }>('ad-settings', ['conversion'])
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
    <CtFrame title="Conversions" subtitle="Tell Google Ads and Meta which calls turned into real leads. Only qualified calls are ever sent.">
      <div className="flex flex-col gap-8">
        <ErrorLine error={ads.error ?? up.error} />
        <div className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-card px-5 py-3.5">
          <Chip tone={live ? 'success' : 'warning'}>{live ? 'Live' : 'Dry run'}</Chip>
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            {live ? 'Qualified calls are uploaded to your ad accounts.' : 'Nothing is sent to your ad accounts yet. Uploads are validated and logged below so you can check them first.'} Rules for what counts as qualified are in{' '}
            <Link href="/app/agent-lab/call-tracking/settings?tab=qualification" className="text-primary">Settings</Link>.
          </p>
        </div>
        {!ads.data ? <Loading rows={3} /> : ads.data.items.map((a) => <ProviderCard key={a.provider} a={a} live={live} />)}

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
                      <td className="px-4 py-2.5"><Link href={`/app/agent-lab/call-tracking/calls?call=${u.call_id}`} className="font-medium hover:text-primary tabular">{phoneFmt(u.caller)}</Link><span className="block text-xs text-muted-foreground">{[u.source_label, u.campaign].filter(Boolean).join(' · ')}</span></td>
                      <td className="px-4 py-2.5">{PROVIDER[u.provider as keyof typeof PROVIDER] ?? u.provider}<span className="block text-xs text-muted-foreground">{u.kind === 'click' ? 'Click conversion' : u.kind === 'call' ? 'Call conversion' : u.kind}</span></td>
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
