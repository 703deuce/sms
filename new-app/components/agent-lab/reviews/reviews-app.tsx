'use client'

import { useCallback, useEffect } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ChartNoAxesColumn, Cog, Inbox, LayoutTemplate, Send, Sparkles, Star, Code2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Page } from '@/components/app/page-primitives'
import { useRv } from '@/lib/reviews/client'
import { HeroTabs, ReviewsHero, Stars, StatStrip, type HeroTab } from './rv-ui'
import type { Setup, Stats } from './types'
import { OverviewTab } from './overview-tab'
import { InboxTab } from './inbox-tab'
import { RequestsTab } from './requests-tab'
import { LandingTab } from './landing-tab'
import { WidgetsTab } from './widgets-tab'
import { SettingsTab } from './settings-tab'

type TabKey = 'overview' | 'inbox' | 'requests' | 'landing' | 'widgets' | 'settings'
const KEYS: TabKey[] = ['overview', 'inbox', 'requests', 'landing', 'widgets', 'settings']

export function ReviewsApp() {
  const router = useRouter()
  const path = usePathname() ?? '/app/agent-lab/reviews'
  const params = useSearchParams()
  const raw = params?.get('tab') as TabKey | null
  const tab: TabKey = raw && KEYS.includes(raw) ? raw : 'overview'
  const go = useCallback((t: TabKey, extra?: Record<string, string>) => {
    const q = new URLSearchParams({ ...(t === 'overview' ? {} : { tab: t }), ...(extra ?? {}) })
    router.replace(q.size ? `${path}?${q}` : path, { scroll: false })
  }, [path, router])
  const { data: stats } = useRv<Stats>('stats?days=90', ['review', 'request', 'feedback', 'bus'])
  const { data: setup, reload: reloadSetup } = useRv<Setup>('setup', ['settings', 'site', 'campaign', 'staff'])
  // The setup checklist is computed server-side from live settings, but this page can stay
  // mounted in a long-lived tab (e.g. since before a DB cutover), so the checklist it
  // fetched at mount can be stale. Re-read it every time Overview opens.
  useEffect(() => {
    if (tab === 'overview') void reloadSetup()
  }, [tab, reloadSetup])
  const unreplied = stats?.replies.unreplied ?? 0
  const tabs: HeroTab<TabKey>[] = [
    { value: 'overview', label: 'Overview', icon: ChartNoAxesColumn },
    { value: 'inbox', label: 'Reviews inbox', icon: Inbox, count: unreplied },
    { value: 'requests', label: 'Requests', icon: Send, count: stats?.open_feedback ?? 0 },
    { value: 'landing', label: 'Review page', icon: LayoutTemplate },
    { value: 'widgets', label: 'Widgets', icon: Code2 },
    { value: 'settings', label: 'Settings', icon: Cog },
  ]
  const f = stats?.funnel
  const conv = f && (f.sent ?? 0) > 0 ? Math.round(((f.reviewed ?? 0) / (f.sent ?? 1)) * 100) : null
  const replyRate = stats && stats.replies.total ? Math.round(((stats.replies.replied ?? 0) / stats.replies.total) * 100) : null
  return (
    <Page fluid className="gap-6 pb-16">
      <ReviewsHero
        icon={Star}
        title="Reviews"
        description="Ask every customer for a review at the right moment, see every review from Google and your other sites in one inbox, and reply in seconds."
        actions={
          <>
            <Button variant="outline" onClick={() => go('inbox')} className="max-md:h-11"><Sparkles className="size-4" />Reply with AI</Button>
            <Button onClick={() => go('requests', { compose: '1' })} className="max-md:h-11"><Send className="size-4" />Ask for reviews</Button>
          </>
        }
        stats={
          <StatStrip items={[
            { label: 'Average rating', value: <span className="inline-flex items-baseline gap-2">{stats?.all.avg != null ? stats.all.avg.toFixed(1) : '—'}<Stars value={stats?.all.avg} className="translate-y-[-3px]" /></span> },
            { label: 'Total reviews', value: stats?.all.n ?? '—', hint: stats ? `${stats.period.n} in the last 90 days` : undefined },
            { label: 'Request to review', value: conv != null ? `${conv}%` : '—', hint: f ? `${f.sent ?? 0} asked · ${f.reviewed ?? 0} reviewed` : undefined },
            { label: 'Replied to', value: replyRate != null ? `${replyRate}%` : '—', hint: unreplied ? `${unreplied} waiting for a reply` : 'All caught up' },
          ]} />
        }
        tabs={<HeroTabs tabs={tabs} value={tab} onChange={(t) => go(t)} />}
      />
      {setup && (setup.test_mode || !setup.sms_live) ? (
        <p className="rounded-lg border border-border bg-surface-raised px-4 py-2.5 text-[13px] text-muted-foreground">
          Test mode: texts and emails only go to your own test number and address while we finish testing. Everyone else&apos;s request is held, not sent.
        </p>
      ) : null}
      {tab === 'overview' && <OverviewTab stats={stats} setup={setup} go={go} />}
      {tab === 'inbox' && <InboxTab />}
      {tab === 'requests' && <RequestsTab />}
      {tab === 'landing' && <LandingTab />}
      {tab === 'widgets' && <WidgetsTab />}
      {tab === 'settings' && <SettingsTab />}
    </Page>
  )
}
