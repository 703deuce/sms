'use client'

import Link from 'next/link'
import { toast } from 'sonner'
import { Panel } from '@/components/app/page-primitives'
import { StatusBadge } from '@/components/app/status'
import { Toggle } from '@/components/agent-lab/call-tracking/ct-ui'
import { rv, useRv } from '@/lib/reviews/client'

/**
 * Settings > Notifications (U47-08/09, John Dec 9 2026): only notifications the system really delivers today are listed.
 *  - Unhappy-customer review alerts: an email to the Reviews reply-to address (the same setting as Reviews > Settings > Alerts).
 *  - Scheduled-job problems: a message in your Notifications chat. It is always on and has no switch.
 * Not listed on purpose: call and run-failure alerts (raised by a service that has no settings route yet).
 */
type SettingsResp = { settings: Record<string, string | null> }

export function NotificationSettings() {
  const { data, error, reload } = useRv<SettingsResp>('settings', ['settings'])
  const s = data?.settings
  const on = s ? s.alert_email === '1' || s.alert_email === 'true' : false
  const save = async (v: boolean) => {
    try { await rv('settings', { method: 'PATCH', body: { alert_email: v } }); reload(); toast.success(v ? 'Review alerts are on' : 'Review alerts are off') } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') }
  }
  return (
    <Panel title="Notifications" description="Only things that are really sent to you are listed here." bodyClassName="divide-y py-0">
      {error ? <p role="alert" className="py-3 text-sm text-destructive">{error}</p> : null}
      <div className="flex items-start justify-between gap-4 py-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">Unhappy-customer review alerts</span>
          <p className="text-sm text-muted-foreground">
            {s?.reply_to_email ? `An email to ${s.reply_to_email} when a new review is ${s.alert_threshold ?? '3'} stars or lower.` : 'An email when a new review is low. Add a reply-to email in Reviews settings to receive them.'}{' '}
            <Link className="text-primary underline-offset-4 hover:underline" href="/app/agent-lab/reviews?tab=settings">Change in Reviews settings</Link>
          </p>
        </div>
        <Toggle checked={on} onChange={(v) => void save(v)} label="Unhappy-customer review alerts" disabled={!s} />
      </div>
      <div className="flex items-start justify-between gap-4 py-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">Scheduled-job problems</span>
          <p className="text-sm text-muted-foreground">When a scheduled job needs your attention, a message appears in your Notifications chat.</p>
        </div>
        <StatusBadge tone="success">Always on</StatusBadge>
      </div>
    </Panel>
  )
}
