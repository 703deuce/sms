'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { LogoUpload } from '@/components/app/logo-upload'
import { SaveIndicator, useSaveStatus } from '@/components/app/save-state'
import { SettingsGroup, SettingsRow } from '@/components/app/settings-row'
import { TimezoneSelect } from '@/components/app/timezone-select'
import { cal, useCal } from '@/lib/calendar/client'
import type { CalConnection, Settings } from '@/lib/calendar/types'
import { CalFrame, inputCls } from './cal-frame'
import { NotificationsSettings } from './notifications-settings'
import { Input } from '@/components/ui/input'

export function SettingsPage() {
  const { data, error, loading, reload } = useCal<Settings>('settings', ['settings'])
  const [s, setS] = useState<Settings>({})
  const saveState = useSaveStatus()
  useEffect(() => { if (data) setS(data) }, [data])
  async function save(patch: Partial<Settings> = {}) {
    saveState.begin()
    try {
      await cal('settings', { method: 'PATCH', body: { ...s, ...patch } })
      saveState.done()
      reload()
    } catch (e) {
      saveState.fail()
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  // The cal service stores the logo as a data: URL on logo_url (verified live:
  // a 40 KB data URL round-trips intact), so uploads read the file in here.
  function onLogoFile(file: File) {
    if (file.size > 500_000) {
      toast.error('That image is too large — pick one under 500 KB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result ?? '')
      if (!url) return
      setS((prev) => ({ ...prev, logo_url: url }))
      void save({ logo_url: url })
    }
    reader.readAsDataURL(file)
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
  const google = s.google?.status === 'connected'
  const googlePending = s.google?.status === 'pending'
  const outlook = s.outlook?.status === 'connected'
  const outlookPending = s.outlook?.status === 'pending'
  const baseUrl = (s.public_base || '').replace(/\/[^/]*$/, '') || 'https://transovo.ai/book'
  return (
    <CalFrame title="Calendar settings" subtitle="The public booking address, branding, timezone and the business’s own Google Calendar.">
      <div className="flex max-w-2xl flex-col gap-8">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">Changes save as you go.</p>
          <SaveIndicator status={saveState.status} />
        </div>
        <SettingsGroup title="Business & booking page" description="What customers see when they book with you. The name and logo are your business profile — the same ones used on invoices, reviews and texts.">
          <SettingsRow label="Business name">
            <Input aria-label="Business name" className={inputCls + ' w-64 max-w-[70vw]'} value={s.business_name ?? ''} onChange={(e) => setS({ ...s, business_name: e.target.value })} onBlur={() => void save()} />
          </SettingsRow>
          <SettingsRow
            label="Booking address"
            description={
              s.public_base ? (
                <a href={s.public_base} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                  Open your booking page
                </a>
              ) : undefined
            }
          >
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap text-sm text-muted-foreground">{baseUrl}/</span>
              <Input aria-label="Booking address" className={inputCls + ' w-44 max-w-[50vw]'} value={s.business_slug ?? ''} onChange={(e) => setS({ ...s, business_slug: e.target.value })} onBlur={() => void save()} />
            </div>
          </SettingsRow>
          <SettingsRow label="Logo" description="Shown on your booking page.">
            <LogoUpload src={s.logo_url || undefined} onUpload={onLogoFile} onClear={() => { setS((prev) => ({ ...prev, logo_url: '' })); void save({ logo_url: '' }) }} />
          </SettingsRow>
        </SettingsGroup>
        <SettingsGroup title="Timezones" description="Appointment times are stored in the primary timezone; the secondary one is only shown alongside it on the day and week grids.">
          <SettingsRow label="Primary timezone">
            <TimezoneSelect ariaLabel="Primary timezone" className="w-64 max-w-[70vw]" value={s.tz ?? 'America/New_York'} onChange={(tz) => { setS({ ...s, tz }); void save({ tz }) }} />
          </SettingsRow>
          <SettingsRow label="Secondary timezone">
            <TimezoneSelect ariaLabel="Secondary timezone" className="w-64 max-w-[70vw]" includeDefault defaultLabel="None" value={s.secondary_tz ?? ''} onChange={(tz) => { setS({ ...s, secondary_tz: tz }); void save({ secondary_tz: tz }) }} />
          </SettingsRow>
        </SettingsGroup>
        {(google || googlePending) && (
        <div className="border-t border-border pt-6">
          <h2 className="text-section-title">Google Calendar</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Meet links and busy times use the business’s own Google account, connected through Composio. We never use a platform-owned Google login. Connections are managed on the Connections page.
          </p>
          <p className="mt-3 text-sm">
            {google ? `Connected${s.google?.account_email ? ` as ${s.google.account_email}` : ''}` : 'Waiting for you to finish signing in to Google'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(google || googlePending) && (
              <Button variant="outline" onClick={async () => { await cal('google', { method: 'DELETE' }); reload() }}>
                Disconnect
              </Button>
            )}
          </div>
        </div>
        )}
        {(outlook || outlookPending) && (
        <div className="border-t border-border pt-6">
          <h2 className="text-section-title">Outlook Calendar</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            New and canceled bookings are copied to your own Microsoft account, connected through Composio. We never use a platform-owned Microsoft login. Connections are managed on the Connections page.
          </p>
          <p className="mt-3 text-sm">
            {outlook ? `Connected${s.outlook?.account_email ? ` as ${s.outlook.account_email}` : ''}` : 'Waiting for you to finish signing in to Microsoft'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(outlook || outlookPending) && (
              <Button variant="outline" onClick={async () => { await cal('outlook', { method: 'DELETE' }); reload() }}>
                Disconnect
              </Button>
            )}
          </div>
        </div>
        )}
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
  microsoftbookings: 'Microsoft Bookings',
  zohobookings: 'Zoho Bookings',
  googlemeet: 'Google Meet',
  zoho: 'Zoho CRM',
  googleanalytics: 'Google Analytics',
  applecalendar: 'Apple Calendar',
  zapier: 'Zapier',
  marketo: 'Marketo',
  gotomeeting: 'GoToMeeting',
  powerautomate: 'Power Automate',
}

function ConnectionsSection() {
  const { data } = useCal<{ items: CalConnection[] }>('connections', ['settings'])
  // Visibility rule: the page only ever shows the connectors this customer has
  // connected. The back end returns the full Calendar set with live status;
  // connecting happens only on the Connections page, never here.
  const items = (data?.items ?? []).filter((c) => c.status === 'connected' || c.status === 'active')
  return (
    <div className="border-t border-border pt-6">
      <h2 className="text-section-title">Connections for Calendar</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {items.length
          ? 'The connected apps Calendar is working with. Your agent can use anything you connect — if a direct call ever fails, the agent does it and the result lands here in Calendar. Manage connections on the Connections page.'
          : 'No Calendar connectors are connected yet. Connect apps on the Connections page and they will show up here automatically.'}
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
