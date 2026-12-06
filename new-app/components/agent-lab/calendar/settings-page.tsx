'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cal, useCal } from '@/lib/calendar/client'
import type { CalConnection, Settings } from '@/lib/calendar/types'
import { CalFrame, inputCls } from './cal-frame'
import { NotificationsSettings } from './notifications-settings'

const TZ = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Phoenix', 'UTC', 'Europe/London', 'Europe/Paris', 'Asia/Tokyo',
]

export function SettingsPage() {
  const { data, error, loading, reload } = useCal<Settings>('settings', ['settings'])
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
  if (error && !data) {
    return (
      <CalFrame title="Calendar settings" subtitle="The public booking address, branding, timezone and the business’s own Google Calendar.">
        <p className="text-sm text-destructive">{error}</p>
        <Button className="mt-4" onClick={() => void reload()}>Try again</Button>
      </CalFrame>
    )
  }
  // The form must not render with an empty {} first: before the settings load,
  // the business name is blank, the secondary timezone shows "None" and the
  // notifications show defaults — a flash of wrong data.
  if (loading && !data) {
    return (
      <CalFrame title="Calendar settings" subtitle="The public booking address, branding, timezone and the business’s own Google Calendar.">
        <div className="flex max-w-2xl flex-col gap-6">
          <div className="skeleton-shimmer h-10 rounded-[var(--radius-control)]" />
          <div className="skeleton-shimmer h-10 rounded-[var(--radius-control)]" />
          <div className="skeleton-shimmer h-10 rounded-[var(--radius-control)]" />
          <div className="skeleton-shimmer h-10 rounded-[var(--radius-control)]" />
        </div>
      </CalFrame>
    )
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
  async function connectOutlook() {
    try {
      const r = await cal<{ url?: string }>('outlook/connect', { method: 'POST', body: {} })
      if (r.url) window.open(r.url, '_blank', 'noopener')
      else toast.message('Connect your Outlook calendar in Composio, then come back.')
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start an Outlook connection')
    }
  }
  const google = s.google?.status === 'connected'
  const googlePending = s.google?.status === 'pending'
  const outlook = s.outlook?.status === 'connected'
  const outlookPending = s.outlook?.status === 'pending'
  const baseUrl = (s.public_base || '').replace(/\/[^/]*$/, '') || 'https://transovo.ai/book'
  return (
    <CalFrame title="Calendar settings" subtitle="The public booking address, branding, timezone and the business’s own Google Calendar.">
      <div className="flex max-w-2xl flex-col gap-6">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Business name</span>
          <input className={inputCls} value={s.business_name ?? ''} onChange={(e) => setS({ ...s, business_name: e.target.value })} onBlur={() => void save()} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Booking address</span>
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-sm text-muted-foreground">{baseUrl}/</span>
            <input className={inputCls} value={s.business_slug ?? ''} onChange={(e) => setS({ ...s, business_slug: e.target.value })} onBlur={() => void save()} />
          </div>
          {s.public_base && (
            <a href={s.public_base} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline">
              Open your booking page
            </a>
          )}
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Primary timezone</span>
          <select className={inputCls} value={s.tz ?? 'America/New_York'} onChange={(e) => { setS({ ...s, tz: e.target.value }); void save({ tz: e.target.value }) }}>
            {TZ.map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Secondary timezone (shown on the day/week grid)</span>
          <select className={inputCls} value={s.secondary_tz ?? ''} onChange={(e) => { setS({ ...s, secondary_tz: e.target.value }); void save({ secondary_tz: e.target.value }) }}>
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
          <p className="mt-3 text-sm">
            {google ? `Connected${s.google?.account_email ? ` as ${s.google.account_email}` : ''}` : googlePending ? 'Waiting for you to finish signing in to Google' : 'Not connected'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => void connect()}>{google ? 'Reconnect' : googlePending ? 'Open sign-in again' : 'Connect Google Calendar'}</Button>
            {googlePending && (
              <Button
                variant="outline"
                onClick={async () => {
                  await cal('google/mark', { method: 'POST', body: {} })
                  reload()
                }}
              >
                I finished signing in
              </Button>
            )}
            {(google || googlePending) && (
              <Button variant="outline" onClick={async () => { await cal('google', { method: 'DELETE' }); reload() }}>
                Disconnect
              </Button>
            )}
          </div>
        </div>
        <div className="border-t border-border pt-6">
          <h2 className="text-section-title">Outlook Calendar</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            New and canceled bookings are copied to your own Microsoft account, connected through Composio. We never use a platform-owned Microsoft login.
          </p>
          <p className="mt-3 text-sm">
            {outlook ? `Connected${s.outlook?.account_email ? ` as ${s.outlook.account_email}` : ''}` : outlookPending ? 'Waiting for you to finish signing in to Microsoft' : 'Not connected'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => void connectOutlook()}>{outlook ? 'Reconnect' : outlookPending ? 'Open sign-in again' : 'Connect Outlook Calendar'}</Button>
            {outlookPending && (
              <Button
                variant="outline"
                onClick={async () => {
                  await cal('outlook/mark', { method: 'POST', body: {} })
                  reload()
                }}
              >
                I finished signing in
              </Button>
            )}
            {(outlook || outlookPending) && (
              <Button variant="outline" onClick={async () => { await cal('outlook', { method: 'DELETE' }); reload() }}>
                Disconnect
              </Button>
            )}
          </div>
        </div>
        <ConnectionsSection />
        <NotificationsSettings />
      </div>
    </CalFrame>
  )
}

const CONNECTION_LABELS: Record<string, string> = {
  googlecalendar: 'Google Calendar',
  outlook: 'Outlook Calendar',
  stripe: 'Stripe — deposits & payments',
  mailchimp: 'Mailchimp',
  calendly: 'Calendly',
  calcom: 'Cal.com',
  acuity: 'Acuity Scheduling',
  paypal: 'PayPal',
  square: 'Square',
  zoom: 'Zoom',
  microsoftteams: 'Microsoft Teams',
  hubspot: 'HubSpot',
  salesforce: 'Salesforce',
  googletasks: 'Google Tasks',
  slack: 'Slack',
  applecalendar: 'Apple Calendar',
}

function ConnectionsSection() {
  const { data } = useCal<{ items: CalConnection[] }>('connections', ['settings'])
  const items = data?.items ?? []
  if (!items.length) return null
  return (
    <div className="border-t border-border pt-6">
      <h2 className="text-section-title">Connections for Calendar</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        The apps Calendar works with. Google, Outlook, Stripe and Mailchimp are wired into the back end; the rest connect on the Connections page, and your agent can use anything you connect — if a direct call ever fails, the agent does it and the result lands here in Calendar.
      </p>
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {items.map((c) => (
          <li key={c.id} className="flex items-center gap-4 px-2 py-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{CONNECTION_LABELS[c.id] ?? c.id}</div>
              <div className="text-meta text-muted-foreground">{c.uses}</div>
            </div>
            <span className={`text-meta ${c.status === 'connected' || c.status === 'active' ? 'text-success' : 'text-muted-foreground'}`}>
              {c.status === 'connected' || c.status === 'active' ? 'Connected' : c.status === 'unsupported' ? 'Not available' : c.status === 'pending' ? 'Pending' : 'Not connected'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
