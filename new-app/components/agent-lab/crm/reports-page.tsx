'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Flame, RefreshCw } from 'lucide-react'
import { BarsChart, Funnel, TrendChart } from '@/components/app/charts'
import type { ChartConfig } from '@/components/ui/chart'
import { Button } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { money } from '@/lib/customers/format'
import type { CrmIntegration, ReportsData } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { ScoreBadge } from './score'
import { CrmFrame, Empty, ErrorLine, Stat, StatRow } from './ui'

type Range = '30' | '90' | '365'

function monthLabel(m: string): string {
  const d = new Date(`${m}-01T12:00:00`)
  return Number.isNaN(d.getTime()) ? m : d.toLocaleDateString('en-US', { month: 'short' })
}

function Section({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-10 scroll-mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
        <h2 className="text-section-title font-semibold text-foreground">{title}</h2>
        {hint ? <p className="text-[12.5px] text-muted-foreground">{hint}</p> : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}

/** The question index (CRM study, fix 5): reports picked by the question they answer. */
const QUESTIONS: { id: string; q: string; section: string }[] = [
  { id: 'pipeline', q: 'How much is in the pipeline, and where does it sit?', section: 'Pipeline by stage' },
  { id: 'win-loss', q: 'What is your win or loss rate?', section: 'Win / loss' },
  { id: 'activity', q: 'Is the follow-up actually happening?', section: 'Activity' },
  { id: 'velocity', q: 'Are deals moving forward or going quiet?', section: 'Deal velocity' },
  { id: 'growth', q: 'Where are new contacts coming from?', section: 'Contact growth' },
  { id: 'hottest', q: 'Which leads deserve attention first?', section: 'Hottest leads' },
  { id: 'connected', q: 'Which of your connected apps feed this CRM?', section: 'Connected apps' },
]

export function ReportsPage() {
  const [range, setRange] = useState<Range>('90')
  const { data, error, loading, reload } = useCrm<ReportsData>(`reports?range=${range}`, ['deal', 'contact', 'task', 'activity', 'bus'])
  const integrations = useCrm<{ apps: CrmIntegration[] }>('integrations', ['sequence'])
  const [refreshing, setRefreshing] = useState(false)
  const [refreshRun, setRefreshRun] = useState<{ running: boolean; done: number; total: number; failed: number } | null>(null)

  useEffect(() => {
    if (!refreshing) return
    const t = setInterval(async () => {
      try {
        const s = await crm<{ running: boolean; done: number; total: number; failed: number }>('scores/refresh')
        setRefreshRun(s)
        if (!s.running) {
          setRefreshing(false)
          toast.success(`Scores refreshed: ${s.done} scored${s.failed ? `, ${s.failed} could not be scored` : ''}`)
          reload()
        }
      } catch {
        setRefreshing(false)
      }
    }, 2000)
    return () => clearInterval(t)
  }, [refreshing, reload])

  const refreshAll = async () => {
    setRefreshing(true)
    setRefreshRun(null)
    try {
      const r = await crm<{ total: number }>('scores/refresh', { method: 'POST', body: {} })
      setRefreshRun({ running: true, done: 0, total: r.total, failed: 0 })
      if (r.total === 0) {
        setRefreshing(false)
        toast.success('Every lead already has a fresh score')
      }
    } catch (e) {
      setRefreshing(false)
      toast.error(e instanceof Error ? e.message : 'Could not refresh scores')
    }
  }

  return (
    <CrmFrame
      title="Reports"
      subtitle="Pipeline, win/loss, activity, deal speed and growth — from the CRM's own data."
      actions={
        <Button variant="outline" onClick={() => void refreshAll()} disabled={refreshing} title="Ask the AI to re-score every lead that has never been scored, or whose score is over a week old">
          <RefreshCw className={cn('size-4', refreshing && 'animate-spin')} />
          {refreshing && refreshRun ? `Scoring ${refreshRun.done}/${refreshRun.total}…` : 'Refresh all scores'}
        </Button>
      }
    >
      <div className="mb-6 flex items-center gap-1" role="group" aria-label="Report range">
        {(['30', '90', '365'] as Range[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRange(r)}
            aria-pressed={range === r}
            className={cn(
              'rounded-md px-3 py-1.5 text-[13px] font-medium',
              range === r ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {r === '365' ? 'Last 12 months' : `Last ${r} days`}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="space-y-4">
          <div className="h-20 animate-pulse rounded bg-muted/50" />
          <div className="h-64 animate-pulse rounded bg-muted/50" />
        </div>
      ) : error || !data ? (
        <ErrorLine message={error ?? 'Could not load reports.'} onRetry={reload} />
      ) : (
        <>
          <nav aria-label="Report questions" className="mb-8 border-y border-border pb-2">
            <p className="pt-4 text-[12px] font-medium uppercase tracking-wide text-muted-foreground">Start from a question</p>
            <ul className="divide-y divide-border">
              {QUESTIONS.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} className="flex items-baseline justify-between gap-3 py-2.5 text-[13.5px] transition-colors hover:text-primary">
                    <span>{item.q}</span>
                    <span className="shrink-0 text-[12px] text-muted-foreground">{item.section}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <StatRow>
            <Stat label="Open pipeline" value={money(data.pipeline.pipeline_cents)} hint={`${data.pipeline.open_deals} open deals — everything you could still win`} />
            <Stat label="Weighted forecast" value={money(data.pipeline.weighted_cents)} hint="Value × stage probability — what the pipeline is likely worth" />
            <Stat label="Win rate" value={data.win_loss.won_count + data.win_loss.lost_count ? `${data.win_loss.win_rate_pct}%` : '–'} hint={`${data.win_loss.won_count} won · ${data.win_loss.lost_count} lost — the share of closed deals you win`} />
            <Stat label="Avg. days to win" value={data.velocity.avg_days_to_win !== null ? `${data.velocity.avg_days_to_win}d` : '–'} hint={data.velocity.avg_days_to_close !== null ? `How long winning takes, first stage to won · ${data.velocity.avg_days_to_close}d average to close` : 'How long winning takes, first stage to won'} />
          </StatRow>

          <Section id="pipeline" title="Pipeline by stage" hint="Open deals, by the stage they sit in">
            {data.pipeline.stages.length ? (
              <Funnel
                stages={data.pipeline.stages.map((s) => ({
                  stage: s.stage_name,
                  value: s.value_cents,
                  note: `${s.count} deal${s.count === 1 ? '' : 's'} · ${money(s.weighted_cents)} weighted · ${s.probability}%`,
                }))}
              />
            ) : (
              <Empty title="No open deals" body="Deals in the pipeline show up here by stage." />
            )}
          </Section>

          <Section id="win-loss" title="Win / loss" hint={`Last ${data.range_days} days`}>
            <div className="grid gap-8 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-[13px] font-medium text-foreground">
                  {money(data.win_loss.won_cents)} won · {money(data.win_loss.lost_cents)} lost
                </p>
                <TrendChart
                  data={data.win_loss.monthly.map((m) => ({ month: monthLabel(m.month), won: m.won, lost: m.lost }))}
                  xKey="month"
                  config={{ won: { label: 'Won', color: 'var(--chart-2)' }, lost: { label: 'Lost', color: 'var(--chart-5)' } } satisfies ChartConfig}
                />
              </div>
              <div>
                <p className="mb-2 text-[13px] font-medium text-foreground">Why deals were lost</p>
                {data.win_loss.lost_reasons.length ? (
                  <ul className="space-y-2">
                    {data.win_loss.lost_reasons.map((r) => (
                      <li key={r.reason} className="flex items-center justify-between gap-3 text-[13.5px]">
                        <span className="min-w-0 truncate">{r.reason}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">{r.count}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-muted-foreground">No lost deals in this range — or no reason was recorded.</p>
                )}
              </div>
            </div>
          </Section>

          <Section id="activity" title="Activity" hint={`Last ${data.range_days} days`}>
            <div className="grid gap-8 lg:grid-cols-2">
              <div>
                {data.activity.by_kind.length ? (
                  <BarsChart
                    horizontal
                    data={data.activity.by_kind.map((k) => ({ kind: k.kind, count: k.count }))}
                    xKey="kind"
                    config={{ count: { label: 'Activities', color: 'var(--chart-4)' } } satisfies ChartConfig}
                  />
                ) : (
                  <p className="text-[13px] text-muted-foreground">No activity recorded in this range yet.</p>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-[13.5px]">
                <div>
                  <dt className="text-muted-foreground">Tasks done</dt>
                  <dd className="mt-0.5 text-lg font-light tabular-nums">{data.activity.tasks_done}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Tasks open</dt>
                  <dd className="mt-0.5 text-lg font-light tabular-nums">{data.activity.tasks_open}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Overdue tasks</dt>
                  <dd className={cn('mt-0.5 text-lg font-light tabular-nums', data.activity.tasks_overdue > 0 && 'text-destructive')}>{data.activity.tasks_overdue}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Due today</dt>
                  <dd className="mt-0.5 text-lg font-light tabular-nums">{data.activity.tasks_due_today}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Average first response</dt>
                  <dd className="mt-0.5 text-lg font-light tabular-nums">
                    {data.activity.avg_first_response_hours !== null ? `${data.activity.avg_first_response_hours}h from first contact to first follow-up` : 'Not enough data yet'}
                  </dd>
                </div>
              </dl>
            </div>
          </Section>

          <Section id="velocity" title="Deal velocity" hint="How fast deals move — and which ones have gone quiet">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-[13.5px] lg:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">Avg. days to win</dt>
                <dd className="mt-0.5 text-lg font-light tabular-nums">{data.velocity.avg_days_to_win !== null ? `${data.velocity.avg_days_to_win}d` : '–'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Avg. days to close</dt>
                <dd className="mt-0.5 text-lg font-light tabular-nums">{data.velocity.avg_days_to_close !== null ? `${data.velocity.avg_days_to_close}d` : '–'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Avg. days in stage</dt>
                <dd className="mt-0.5 text-lg font-light tabular-nums">{data.velocity.avg_days_in_stage !== null ? `${data.velocity.avg_days_in_stage}d` : '–'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Slowest stage</dt>
                <dd className="mt-0.5 text-lg font-light tabular-nums">
                  {data.velocity.slowest_stage ? `${data.velocity.slowest_stage.stage} (${data.velocity.slowest_stage.avg_days}d)` : '–'}
                </dd>
              </div>
            </dl>
            {data.stale.length ? (
              <div className="mt-6">
                <p className="mb-2 text-[13px] font-medium text-foreground">Gone quiet — no activity past the stage&apos;s follow-up window</p>
                <ul className="divide-y divide-border">
                  {data.stale.map((d) => (
                    <li key={d.deal_id} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
                      <Link href={`/app/agent-lab/deals?deal=${d.deal_id}`} className="min-w-0 truncate font-medium hover:text-primary">
                        {d.deal_name}
                        <span className="ml-2 font-normal text-muted-foreground">
                          {d.stage_name}
                          {d.contact_name ? ` · ${d.contact_name}` : ''}
                        </span>
                      </Link>
                      <span className="shrink-0 tabular-nums text-destructive">{d.quiet_days}d quiet · {money(d.amount_cents)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-6 text-[13px] text-muted-foreground">Nothing has gone quiet — every open deal has been touched inside its follow-up window.</p>
            )}
          </Section>

          <Section id="growth" title="Contact growth" hint="New contacts, and who they are">
            <div className="grid gap-8 lg:grid-cols-2">
              <div>
                <BarsChart
                  data={data.growth.monthly.map((m) => ({ month: monthLabel(m.month), contacts: m.new_contacts }))}
                  xKey="month"
                  config={{ contacts: { label: 'New contacts', color: 'var(--chart-1)' } } satisfies ChartConfig}
                />
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-4 text-[13.5px]">
                <div>
                  <p className="mb-2 font-medium text-foreground">By stage</p>
                  <ul className="space-y-1.5">
                    {data.growth.lifecycle.map((l) => (
                      <li key={l.lifecycle} className="flex justify-between gap-3">
                        <span className="capitalize text-muted-foreground">{l.lifecycle}</span>
                        <span className="tabular-nums">{l.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="mb-2 font-medium text-foreground">Top sources</p>
                  <ul className="space-y-1.5">
                    {data.growth.top_sources.map((s) => (
                      <li key={s.source} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate text-muted-foreground">{s.source}</span>
                        <span className="shrink-0 tabular-nums">{s.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </Section>

          <Section id="hottest" title="Hottest leads" hint="The AI's scores — hottest first. Open a lead to see why.">
            {data.hottest.length ? (
              <ul className="divide-y divide-border">
                {data.hottest.map((h) => (
                  <li key={h.contact_id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <Link href={`/app/agent-lab/contacts/${h.contact_id}`} className="text-[13.5px] font-medium hover:text-primary">
                        {h.name ?? h.phone ?? 'Unnamed contact'}
                      </Link>
                      {h.reasons?.length ? (
                        <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{h.reasons[0]}</p>
                      ) : null}
                      {h.next_step ? <p className="mt-0.5 text-[12.5px] text-muted-foreground">Next: {h.next_step}</p> : null}
                    </div>
                    <ScoreBadge score={h.score} band={h.band} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-muted-foreground">
                No leads scored yet. Score a lead from its record, or use “Refresh all scores” above — the AI scores every unscored lead.
              </p>
            )}
          </Section>

          <Section id="connected" title="Connected apps" hint="The CRM apps you have connected — apps are connected on the Connections page, and newly connected ones show up here automatically">
            {integrations.error ? (
              <ErrorLine message={integrations.error} onRetry={integrations.reload} />
            ) : !integrations.data ? (
              <p className="text-[13px] text-muted-foreground">Checking connections…</p>
            ) : integrations.data.apps.filter((a) => a.status === 'connected').length === 0 ? (
              <p className="text-[13px] text-muted-foreground">No CRM apps connected yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {integrations.data.apps
                  .filter((a) => a.status === 'connected')
                  .map((a) => (
                  <li key={a.toolkit} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-[13.5px] font-medium">
                        {a.name}
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[11.5px] font-medium',
                            a.status === 'connected'
                              ? 'bg-success/10 text-success'
                              : a.status === 'unknown'
                                ? 'bg-muted text-muted-foreground'
                                : a.status === 'unsupported'
                                  ? 'bg-muted text-muted-foreground'
                                  : 'bg-warning/10 text-warning',
                          )}
                        >
                          {a.status === 'connected' ? 'Connected' : a.status === 'unknown' ? 'Unknown' : a.status === 'unsupported' ? 'Not available' : 'Not connected'}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-muted-foreground">{a.purpose}</p>
                      {a.note ? <p className="mt-0.5 text-[12.5px] text-muted-foreground">{a.note}</p> : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
              Connect and manage these apps on the{' '}
              <Link href="/app/agent-lab/connections" className="text-primary hover:underline">
                Connections page
              </Link>
              .
            </p>
            <p className="mt-3 flex items-start gap-2 text-[12.5px] leading-relaxed text-muted-foreground">
              <Flame className="mt-0.5 size-3.5 shrink-0" />
              Payment and order history from Stripe and Shopify, and recent Gmail threads, show on each contact&apos;s record — pulled live from these connections.
            </p>
          </Section>
        </>
      )}
    </CrmFrame>
  )
}
