'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronRight, PhoneMissed } from 'lucide-react'
import { EmptyState } from '@/components/app/page-primitives'
import { PhoneIncoming } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ct, useCt } from '@/lib/calltrack/client'
import type { BreakdownRow, CallList, Insights, RevenueReport, Setup, Stats } from '@/lib/calltrack/types'
import { toast } from 'sonner'
import { callTitle, channelLabel, dur, money, pct, relTime } from '@/lib/calltrack/format'
import { CtFrame } from './ct-frame'
import { MultiTrendChart, TrendChart, type MultiSeries } from './charts'
import { Delta, ErrorLine, Loading, Segmented, inputCls } from './ct-ui'

const ROOT = '/app/agent-lab/call-tracking'
type Range = '7' | '30' | '90' | 'custom'
const DIMS = [
  { id: 'source', label: 'Source' },
  { id: 'campaign', label: 'Campaign' },
  { id: 'keyword', label: 'Keyword' },
  { id: 'landing', label: 'Landing page' },
  { id: 'number', label: 'Number' },
  { id: 'medium', label: 'Medium' },
] as const

function ymd(d: Date, tz: string): string {
  return d.toLocaleDateString('en-CA', { timeZone: tz })
}

function Metric({ label, value, hint, delta }: { label: string; value: React.ReactNode; hint?: React.ReactNode; delta?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 px-5 py-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="text-2xl leading-none font-semibold tracking-tight tabular">{value}</p>
      <p className="flex min-h-4 items-center gap-1.5 text-xs text-muted-foreground">{delta}{hint}</p>
    </div>
  )
}

function SetupSteps({ s }: { s: Setup }) {
  const steps = [
    { done: !!s.telnyx_app, title: 'Create the call tracking line', hint: 'One Telnyx Call Control application receives every tracked call.', href: `${ROOT}/settings?tab=telnyx`, cta: 'Open Telnyx settings' },
    { done: s.numbers > 0, title: 'Add a tracking number to a source', hint: 'A source is where a call came from. Use numbers already in your account.', href: `${ROOT}/numbers`, cta: 'Add a source' },
    { done: s.routed > 0, title: 'Route a number to call tracking', hint: 'Until a number is routed, calls to it are not tracked. You can restore it any time.', href: `${ROOT}/numbers`, cta: 'Route a number' },
    { done: s.installed > 0, title: 'Install the website snippet', hint: 'Swaps the number on your site by visitor so each call has a source.', href: `${ROOT}/install`, cta: 'Get the snippet' },
  ]
  if (steps.every((x) => x.done)) return null
  const left = steps.filter((x) => !x.done).length
  return (
    <section className="rounded-card border border-border bg-card">
      <header className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-3.5">
        <h2 className="text-sm font-semibold">Get set up</h2>
        <span className="text-xs text-muted-foreground">{left} of {steps.length} left</span>
      </header>
      <ol className="divide-y divide-border/70">
        {steps.map((x, i) => (
          <li key={x.title}>
            <Link href={x.href} className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/50 max-md:min-h-14">
              <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium', x.done ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground')}>
                {x.done ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block text-sm font-medium', x.done && 'text-muted-foreground line-through decoration-border')}>{x.title}</span>
                {!x.done && <span className="block truncate text-xs text-muted-foreground">{x.hint}</span>}
              </span>
              {!x.done && <span className="hidden shrink-0 text-sm text-primary sm:block">{x.cta}</span>}
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function OverviewPage() {
  const [range, setRange] = useState<Range>('30')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [dim, setDim] = useState<(typeof DIMS)[number]['id']>('source')
  const [who, setWho] = useState<'all' | 'first'>('all')
  const tz = 'America/New_York'
  const q = useMemo(() => {
    const now = new Date()
    if (range === 'custom') return custom.from && custom.to ? `from=${custom.from}&to=${custom.to}` : ''
    const from = new Date(now.getTime() - (Number(range) - 1) * 86400000)
    return `from=${ymd(from, tz)}&to=${ymd(now, tz)}`
  }, [range, custom])
  const stats = useCt<Stats>(`stats?${q}`, ['call', 'form', 'settings'])
  const rows = useCt<{ items: BreakdownRow[] }>(`breakdown?dim=${dim}&${q}`, ['call', 'form'])
  const srcRows = useCt<{ items: BreakdownRow[] }>(`breakdown?dim=source&${q}`, ['call', 'form'])
  const [seriesMode, setSeriesMode] = useState<'calls' | 'source'>('calls')
  const [modeTouched, setModeTouched] = useState(false)
  const [srcSeries, setSrcSeries] = useState<MultiSeries[] | null>(null)
  const setup = useCt<Setup>('setup', ['call', 'source', 'number', 'property', 'seen', 'settings'])
  const follow = useCt<CallList>('calls?followup=1&limit=6&origin=tracked', ['call'])
  const [revDim, setRevDim] = useState<'campaign' | 'source' | 'channel'>('campaign')
  const [revBusy, setRevBusy] = useState(false)
  const rev = useCt<RevenueReport>(`revenue?dim=${revDim}&${q}`, ['call', 'revenue'])
  const insights = useCt<Insights>(`insights?${q}`, ['call', 'question'])
  async function refreshRevenue() {
    setRevBusy(true)
    try {
      await ct(`revenue?${q}`, { method: 'POST', body: {} })
      await rev.reload()
      toast.success('Revenue refreshed from billing')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not refresh revenue')
    } finally {
      setRevBusy(false)
    }
  }

  const t = stats.data?.totals
  const p = stats.data?.previous
  const series = (stats.data?.series ?? []).map((d) => ({ date: d.date, a: who === 'first' ? d.first_time : d.calls, b: d.qualified }))
  const items = rows.data?.items ?? []
  const val = (r: BreakdownRow) => (who === 'first' ? r.first_time : r.calls)
  const maxCalls = Math.max(1, ...items.map(val))
  const empty = !!t && t.calls === 0 && (setup.data?.calls ?? 0) === 0

  // Per-source chart: the breakdown names the sources; stats?source=<label> returns
  // that source's daily series. The top sources get their own line; everything else
  // is the residual against the total series, drawn as "Other sources".
  const SRC_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', '#e11d48', '#0891b2', '#65a30d']
  const srcItems = useMemo(() => (srcRows.data?.items ?? []).filter((r) => val(r) > 0), [srcRows.data, who]) // eslint-disable-line react-hooks/exhaustive-deps
  const topSources = srcItems.filter((r) => r.key !== 'Unknown').slice(0, 8)
  const hasOtherSources = srcItems.length > topSources.length
  useEffect(() => {
    if (!modeTouched && srcItems.length >= 2) setSeriesMode('source')
  }, [srcItems.length, modeTouched])
  useEffect(() => {
    if (seriesMode !== 'source' || !q) return
    const dates = (stats.data?.series ?? []).map((d) => d.date)
    if (!dates.length || !topSources.length) return
    setSrcSeries(null)
    let off = false
    void (async () => {
      const fetched = await Promise.all(
        topSources.map(async (r) => {
          try {
            const s = await ct<Stats>(`stats?${q}&source=${encodeURIComponent(r.key)}`)
            const byDate = new Map(s.series.map((d) => [d.date, who === 'first' ? d.first_time : d.calls]))
            return { label: channelLabel(r.key) || r.key, values: dates.map((d) => byDate.get(d) ?? 0) }
          } catch {
            return { label: channelLabel(r.key) || r.key, values: dates.map(() => 0) }
          }
        }),
      )
      if (off) return
      const out: MultiSeries[] = fetched.map((f, i) => ({ ...f, color: SRC_COLORS[i % SRC_COLORS.length] }))
      if (hasOtherSources) {
        const totals = (stats.data?.series ?? []).map((d) => (who === 'first' ? d.first_time : d.calls))
        const rest = totals.map((tot, i) => Math.max(0, tot - fetched.reduce((a, f) => a + (f.values[i] ?? 0), 0)))
        if (rest.some((v) => v > 0)) out.push({ label: 'Other sources', color: 'var(--muted-foreground)', values: rest })
      }
      setSrcSeries(out)
    })()
    return () => {
      off = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesMode, q, who, srcItems.map((r) => r.key).join('|'), (stats.data?.series ?? []).length])

  return (
    <CtFrame
      title="Call tracking"
      subtitle="Where your calls come from, which ones become customers, and what to do next."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {range === 'custom' && (
            <>
              <input type="date" aria-label="From" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} onClick={(e) => e.currentTarget.showPicker?.()} className={cn(inputCls, 'w-40')} />
              <input type="date" aria-label="To" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} onClick={(e) => e.currentTarget.showPicker?.()} className={cn(inputCls, 'w-40')} />
            </>
          )}
          <Segmented
            label="Date range"
            value={range}
            onChange={setRange}
            options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: 'custom', label: 'Custom' }]}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-8">
        <ErrorLine error={stats.error} />
        {setup.data && <SetupSteps s={setup.data} />}

        {!t ? (
          <Loading rows={4} />
        ) : empty ? (
          <EmptyState
            icon={PhoneIncoming}
            title="No tracked calls yet"
            description="Once a tracking number rings, the call shows up here with where it came from, a recording, a transcript and a summary."
            action={<Link href={`${ROOT}/numbers`} className="inline-flex h-10 items-center rounded-[var(--radius-control)] bg-primary px-4 text-sm font-medium text-primary-foreground">Add a source</Link>}
          />
        ) : (
          <>
            <section aria-label="Totals" className="grid grid-cols-2 divide-border overflow-hidden rounded-card border border-border bg-card max-md:divide-y md:grid-cols-3 md:divide-x xl:grid-cols-6 xl:divide-y-0">
              <Metric label="Calls" value={t.calls} delta={p && <Delta now={t.calls} prev={p.calls} />} hint={`${t.unique_callers} callers`} />
              <Metric label="Qualified leads" value={t.qualified} delta={p && <Delta now={t.qualified} prev={p.qualified} />} hint={`${pct(t.qualified_rate)} of calls`} />
              <Metric label="First-time callers" value={t.first_time} delta={p && <Delta now={t.first_time} prev={p.first_time} />} hint={t.calls ? `${pct((t.first_time / t.calls) * 100)} of calls` : undefined} />
              <Metric label="Answer rate" value={pct(t.answer_rate)} delta={p && <Delta now={t.answer_rate} prev={p.answer_rate} />} hint={`${t.missed} missed`} />
              <Metric label="Average call" value={dur(t.avg_duration_s)} delta={p && <Delta now={t.avg_duration_s} prev={p.avg_duration_s} />} hint={t.value_cents ? `${money(t.value_cents)} in value` : undefined} />
              <Metric label="Form leads" value={t.forms} delta={p && <Delta now={t.forms} prev={p.forms} />} />
            </section>

            <section aria-labelledby="trend">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-4">
                  <h2 id="trend" className="text-section-title font-semibold">Calls over time</h2>
                  {seriesMode === 'source' && srcSeries ? (
                    <span className="hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground lg:flex">
                      {srcSeries.map((s) => (
                        <span key={s.label} className="flex items-center gap-1.5"><span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />{s.label}</span>
                      ))}
                    </span>
                  ) : (
                    <span className="hidden items-center gap-3 text-xs text-muted-foreground sm:flex">
                      <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />{who === 'first' ? 'First-time callers' : 'All calls'}</span>
                      <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-success" />Qualified</span>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Segmented label="Chart series" value={seriesMode} onChange={(v) => { setModeTouched(true); setSeriesMode(v) }} options={[{ value: 'calls', label: 'Calls / Qualified' }, { value: 'source', label: 'By source' }]} />
                  <Segmented label="Callers" value={who} onChange={setWho} options={[{ value: 'all', label: 'All callers' }, { value: 'first', label: 'First-time' }]} />
                </div>
              </div>
              <div className="rounded-card border border-border bg-card p-4">
                {seriesMode === 'source' && srcSeries ? (
                  <MultiTrendChart data={series} series={srcSeries} />
                ) : (
                  <TrendChart data={series} aLabel={who === 'first' ? 'First-time callers' : 'Calls'} bLabel="Qualified" />
                )}
              </div>
            </section>

            <section aria-labelledby="breakdown">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 id="breakdown" className="text-section-title font-semibold">Where calls come from</h2>
                <div className="-mx-1 flex max-w-full overflow-x-auto px-1">
                  <Segmented label="Group by" value={dim} onChange={setDim} options={DIMS.map((d) => ({ value: d.id, label: d.label }))} />
                </div>
              </div>
              <div className="overflow-x-auto rounded-card border border-border bg-card">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                      <th className="px-4 py-2.5">{DIMS.find((d) => d.id === dim)?.label}</th>
                      <th className="w-[34%] px-4 py-2.5">{who === 'first' ? 'First-time callers' : 'Calls'}</th>
                      <th className="px-4 py-2.5 text-right">Qualified</th>
                      <th className="px-4 py-2.5 text-right">Rate</th>
                      <th className="px-4 py-2.5 text-right">Avg call</th>
                      <th className="px-4 py-2.5 text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {items.length === 0 && (
                      <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing in this range yet.</td></tr>
                    )}
                    {items.map((r) => (
                      <tr key={r.key} className="hover:bg-muted/40">
                        <td className="max-w-64 truncate px-4 py-2.5 font-medium">
                          <span className="flex items-center gap-2">
                            <span className="truncate">{dim === 'medium' || dim === 'source' ? channelLabel(r.key) : r.key}</span>
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="relative flex h-6 items-center">
                            <span className="absolute inset-y-0.5 left-0 rounded-sm bg-primary/12" style={{ width: `${Math.max(3, (val(r) / maxCalls) * 100)}%` }} />
                            <span className="relative pl-2 font-medium tabular">{val(r)}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right tabular">{r.qualified}</td>
                        <td className="px-4 py-2.5 text-right text-muted-foreground tabular">{r.calls ? pct((r.qualified / r.calls) * 100) : '–'}</td>
                        <td className="px-4 py-2.5 text-right text-muted-foreground tabular">{dur(r.avg_duration_s)}</td>
                        <td className="px-4 py-2.5 text-right tabular">{r.value_cents ? money(r.value_cents) : '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section aria-labelledby="revenue">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 id="revenue" className="text-section-title font-semibold">Revenue by {revDim === 'campaign' ? 'campaign' : revDim === 'source' ? 'source' : 'channel'}</h2>
                <div className="flex items-center gap-2">
                  <Segmented label="Group revenue by" value={revDim} onChange={setRevDim} options={[{ value: 'campaign', label: 'Campaign' }, { value: 'source', label: 'Source' }, { value: 'channel', label: 'Channel' }]} />
                  <button type="button" onClick={() => void refreshRevenue()} disabled={revBusy} className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-border px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted disabled:opacity-50">
                    {revBusy ? 'Refreshing…' : 'Refresh from billing'}
                  </button>
                </div>
              </div>
              {rev.data ? (
                <>
                  <div className="overflow-x-auto rounded-card border border-border bg-card">
                    <table className="w-full min-w-[640px] text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                          <th className="px-4 py-2.5">{revDim === 'campaign' ? 'Campaign' : revDim === 'source' ? 'Source' : 'Channel'}</th>
                          <th className="px-4 py-2.5 text-right">Calls</th>
                          <th className="px-4 py-2.5 text-right">Qualified</th>
                          <th className="px-4 py-2.5 text-right">Quoted</th>
                          <th className="px-4 py-2.5 text-right">Invoiced</th>
                          <th className="px-4 py-2.5 text-right">Paid</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {(rev.data.items ?? []).length === 0 && (
                          <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing in this range yet.</td></tr>
                        )}
                        {(rev.data.items ?? []).map((r) => (
                          <tr key={r.key} className="hover:bg-muted/40">
                            <td className="max-w-64 truncate px-4 py-2.5 font-medium">{revDim === 'source' ? channelLabel(r.key) : r.key}</td>
                            <td className="px-4 py-2.5 text-right tabular">{r.calls}</td>
                            <td className="px-4 py-2.5 text-right tabular">{r.qualified}</td>
                            <td className="px-4 py-2.5 text-right tabular">{r.estimate_value_cents ? money(r.estimate_value_cents) : '–'}</td>
                            <td className="px-4 py-2.5 text-right tabular">{r.invoiced_value_cents ? money(r.invoiced_value_cents) : '–'}</td>
                            <td className="px-4 py-2.5 text-right tabular">{r.paid_value_cents ? money(r.paid_value_cents) : '–'}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-border bg-muted/30 font-medium">
                          <td className="px-4 py-2.5">All {revDim === 'campaign' ? 'campaigns' : revDim === 'source' ? 'sources' : 'channels'}</td>
                          <td className="px-4 py-2.5 text-right tabular">{rev.data.totals.calls}</td>
                          <td className="px-4 py-2.5 text-right tabular">{rev.data.totals.qualified}</td>
                          <td className="px-4 py-2.5 text-right tabular">{money(rev.data.totals.estimate_value_cents)}</td>
                          <td className="px-4 py-2.5 text-right tabular">{money(rev.data.totals.invoiced_value_cents)}</td>
                          <td className="px-4 py-2.5 text-right tabular">{money(rev.data.totals.paid_value_cents)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Quoted is the estimate total, paid is what invoices actually collected. Totals come from billing — never guessed. Refresh re-reads every call in this range from billing.</p>
                </>
              ) : (
                <Loading rows={2} />
              )}
            </section>

            {insights.data && insights.data.analyzed > 0 && (
              <section aria-labelledby="themes">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h2 id="themes" className="text-section-title font-semibold">What callers talk about</h2>
                  <span className="text-xs text-muted-foreground">From the AI analysis of {insights.data.analyzed} call{insights.data.analyzed === 1 ? '' : 's'}{insights.data.spam ? ` · ${insights.data.spam} spam` : ''}</span>
                </div>
                <div className="grid overflow-hidden rounded-card border border-border bg-card md:grid-cols-3 md:divide-x md:divide-border">
                  <div className="p-4 max-md:border-b max-md:border-border">
                    <h3 className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Sentiment</h3>
                    <ul className="flex flex-col gap-2">
                      {insights.data.sentiment.map((s) => {
                        const total = Math.max(1, insights.data!.sentiment.reduce((a, x) => a + x.count, 0))
                        return (
                          <li key={s.key} className="flex items-center gap-3 text-sm">
                            <span className="w-16 capitalize">{s.key}</span>
                            <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className={cn('absolute inset-y-0 left-0 rounded-full', s.key === 'positive' ? 'bg-success' : s.key === 'negative' ? 'bg-destructive' : 'bg-primary')} style={{ width: `${(s.count / total) * 100}%` }} /></span>
                            <span className="w-8 text-right tabular">{s.count}</span>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                  <div className="p-4 max-md:border-b max-md:border-border">
                    <h3 className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Why they called</h3>
                    {insights.data.intents.length ? (
                      <ul className="flex flex-col gap-1.5 text-sm">
                        {insights.data.intents.slice(0, 6).map((i) => (
                          <li key={i.key} className="flex items-center justify-between gap-3"><span className="min-w-0 truncate">{i.key}</span><span className="tabular text-muted-foreground">{i.count}</span></li>
                        ))}
                      </ul>
                    ) : <p className="text-sm text-muted-foreground">No intents recorded yet.</p>}
                  </div>
                  <div className="p-4">
                    <h3 className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Topics on calls</h3>
                    {insights.data.topics.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {insights.data.topics.map((tp) => (
                          <span key={tp.key} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium">{tp.key}<span className="text-muted-foreground tabular">{tp.count}</span></span>
                        ))}
                      </div>
                    ) : <p className="text-sm text-muted-foreground">No topics tagged yet.</p>}
                  </div>
                </div>
              </section>
            )}

            <section aria-labelledby="follow">
                <div className="mb-3 flex items-center justify-between">
                  <h2 id="follow" className="text-section-title font-semibold">Needs a call back</h2>
                  <Link href={`${ROOT}/calls?status=missed`} className="text-sm text-primary">All missed</Link>
                </div>
                <div className="border-y border-border">
                  {follow.loading && !follow.data ? (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">Checking for calls that need a call back…</p>
                  ) : (follow.data?.items ?? []).length === 0 ? (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nobody is waiting. Missed first-time callers show up here.</p>
                  ) : (
                    <ul className="divide-y divide-border/70">
                      {(follow.data?.items ?? []).map((c) => (
                        <li key={c.id}>
                          <Link href={`${ROOT}/calls?call=${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50 max-md:min-h-14">
                            <PhoneMissed className="size-4 shrink-0 text-destructive" aria-hidden />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">{callTitle(c)}</span>
                              <span className="block truncate text-xs text-muted-foreground">{c.source_label}{c.campaign ? ` · ${c.campaign}` : ''}</span>
                            </span>
                            <span className="shrink-0 text-xs text-muted-foreground">{relTime(c.started_at)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
            </section>
          </>
        )}
      </div>
    </CtFrame>
  )
}
