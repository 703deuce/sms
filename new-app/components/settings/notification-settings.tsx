'use client'

import { useEffect, useState } from 'react'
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
 * Each row also shows what happened to the latest alert (sent, held or failed, and when), read from the services' stored outcomes.
 * Not listed on purpose: call and run-failure alerts (raised by a service that has no settings route yet).
 */
type SettingsResp = { settings: Record<string, string | null> }
type Outcome = { outcome: string; detail: string; at: string }
type OutcomesResp = { items: Outcome[]; last_sent_at: string | null; last_held_at: string | null; last_failed_at: string | null }

const WHEN = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
function when(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null
  return d && !Number.isNaN(d.getTime()) ? WHEN.format(d) : ''
}

function LastAlert({ data, error }: { data: OutcomesResp | null; error?: string | null }) {
  if (error) return <p className="text-xs text-muted-foreground">Alert history is not available right now.</p>
  if (!data) return <p className="text-xs text-muted-foreground">Loading alert history…</p>
  const latest = data.items[0]
  if (!latest) return <p className="text-xs text-muted-foreground">No alerts yet.</p>
  const label = latest.outcome === 'sent' ? 'Sent' : latest.outcome === 'failed' ? 'Failed' : 'Held'
  const tone = latest.outcome === 'sent' ? 'success' : latest.outcome === 'failed' ? 'danger' : 'neutral'
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <StatusBadge tone={tone}>{label}</StatusBadge>
      <span>Latest alert, {when(latest.at)}. {latest.detail}</span>
      {latest.outcome !== 'failed' && data.last_failed_at ? <span>Last failure: {when(data.last_failed_at)}.</span> : null}
    </p>
  )
}

export function NotificationSettings() {
  const { data, error, reload } = useRv<SettingsResp>('settings', ['settings'])
  const reviewAlerts = useRv<OutcomesResp>('alert-outcomes', ['review'])
  const [sched, setSched] = useState<OutcomesResp | null>(null)
  const [schedError, setSchedError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    fetch('/api/agent-lab/alert-outcomes', { cache: 'no-store' })
      .then(async (r) => { if (!r.ok) throw new Error('unavailable'); return (await r.json()) as OutcomesResp })
      .then((d) => { if (live) setSched(d) })
      .catch(() => { if (live) setSchedError('unavailable') })
    return () => { live = false }
  }, [])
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
          <LastAlert data={reviewAlerts.data} error={reviewAlerts.error} />
        </div>
        <Toggle checked={on} onChange={(v) => void save(v)} label="Unhappy-customer review alerts" disabled={!s} />
      </div>
      <div className="flex items-start justify-between gap-4 py-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">Scheduled-job problems</span>
          <p className="text-sm text-muted-foreground">When a scheduled job needs your attention, a message appears in your Notifications chat.</p>
          <LastAlert data={sched} error={schedError} />
        </div>
        <StatusBadge tone="success">Always on</StatusBadge>
      </div>
    </Panel>
  )
}
