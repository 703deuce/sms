'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cal, useCal } from '@/lib/calendar/client'
import type { Settings } from '@/lib/calendar/types'
import { CalFrame, inputCls } from './cal-frame'

const TZ = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Phoenix', 'UTC', 'Europe/London', 'Europe/Paris', 'Asia/Tokyo',
]

export function SettingsPage() {
  const { data, reload } = useCal<Settings>('settings', ['settings'])
  const [s, setS] = useState<Settings>({})
  useEffect(() => { if (data) setS(data) }, [data])
  async function save(patch: Partial<Settings> = {}) {
    try {
      await cal('settings', { method: 'PATCH', body: { ...s, ...patch } })
      toast.success('Saved')
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  async function connect() {
    try {
      const r = await cal<{ url?: string }>('google/connect', { method: 'POST', body: {} })
      if (r.url) window.location.href = r.url
      else toast.message('Connect your Google Calendar in Composio, then come back.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start a Google connection')
    }
  }
  const google = s.google?.status === 'connected'
  return (
    <CalFrame title="Calendar settings" subtitle="The public booking address, branding, timezone and the business’s own Google Calendar.">
      <div className="flex max-w-xl flex-col gap-6">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Business name</span>
          <input className={inputCls} value={s.business_name ?? ''} onChange={(e) => setS({ ...s, business_name: e.target.value })} onBlur={() => void save()} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Booking address</span>
          <div className="flex items-center gap-2">
            <input className={inputCls} value={s.business_slug ?? ''} onChange={(e) => setS({ ...s, business_slug: e.target.value })} onBlur={() => void save()} />
            <span className="whitespace-nowrap text-sm text-muted-foreground">.sites.transovo.ai</span>
          </div>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Primary timezone</span>
          <select className={inputCls} value={s.tz ?? 'America/New_York'} onChange={(e) => void save({ tz: e.target.value })}>
            {TZ.map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Secondary timezone (shown on the day/week grid)</span>
          <select className={inputCls} value={s.secondary_tz ?? ''} onChange={(e) => void save({ secondary_tz: e.target.value })}>
            <option value="">None</option>
            {TZ.map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Logo URL</span>
          <input className={inputCls} value={s.logo_url ?? ''} onChange={(e) => setS({ ...s, logo_url: e.target.value })} onBlur={() => void save()} />
        </label>
        <div className="border-t border-border pt-6">
          <h2 className="text-section-title">Google Calendar</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Meet links and busy times use the business’s own Google account, connected through Composio. We never use a platform-owned Google login.
          </p>
          <p className="mt-3 text-sm">{google ? `Connected${s.google?.account_email ? ` as ${s.google.account_email}` : ''}` : 'Not connected'}</p>
          <div className="mt-3 flex gap-2">
            <Button onClick={() => void connect()}>{google ? 'Reconnect' : 'Connect Google Calendar'}</Button>
            {google && (
              <Button variant="outline" onClick={async () => { await cal('google', { method: 'DELETE' }); reload() }}>
                Disconnect
              </Button>
            )}
          </div>
        </div>
      </div>
    </CalFrame>
  )
}
