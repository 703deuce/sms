'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, Circle, Filter, Gauge, Globe, LineChart, MessageSquareText, Scale, Search, Tags, Trophy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { rv, useRv } from '@/lib/reviews/client'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Loading } from '../call-tracking/ct-ui'
import { RvCard, SourceMark, Stars, ago, sourceLabel } from './rv-ui'
import type { Benchmarks, Competitor, NpsSummary, Setup, Stats } from './types'

type Go = (t: 'overview' | 'inbox' | 'requests' | 'landing' | 'widgets' | 'settings', extra?: Record<string, string>) => void

function TrendChart({ data }: { data: { month: string; n: number; avg: number | null }[] }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(720)
  const [hover, setHover] = useState<number | null>(null)
  const gid = useId().replace(/:/g, '')
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(280, el.clientWidth)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H = 220, padL = 28, padR = 28, padT = 14, padB = 26
  const iw = w - padL - padR, ih = H - padT - padB
  const maxN = Math.max(4, ...data.map((d) => d.n))
  const x = (i: number) => padL + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw)
  const bw = Math.max(6, Math.min(28, iw / Math.max(1, data.length) - 10))
  const yA = (v: number) => padT + ih - ((v - 1) / 4) * ih
  const pts = data.map((d, i) => (d.avg != null ? `${x(i).toFixed(1)},${yA(d.avg).toFixed(1)}` : null)).filter(Boolean)
  const line = pts.length ? `M${pts.join(' L')}` : ''
  const label = (m: string) => new Date(`${m}-15`).toLocaleDateString(undefined, { month: 'short' })
  const hv = hover != null ? data[hover] : null
  return (
    <div ref={wrap} className="relative w-full" onMouseLeave={() => setHover(null)}>
      <svg width={w} height={H} role="img" aria-label="Reviews per month and average rating">
        <defs>
          <linearGradient id={`b${gid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.06" />
          </linearGradient>
        </defs>
        {[1, 2, 3, 4, 5].map((s) => (
          <g key={s}>
            <line x1={padL} x2={w - padR} y1={yA(s)} y2={yA(s)} stroke="var(--border)" strokeDasharray={s === 1 ? undefined : '2 4'} />
            <text x={w - padR + 6} y={yA(s) + 4} className="fill-muted-foreground text-[10px]">{s}★</text>
          </g>
        ))}
        {data.map((d, i) => {
          const h = (d.n / maxN) * ih
          return (
            <rect key={d.month} x={x(i) - bw / 2} y={padT + ih - h} width={bw} height={Math.max(1, h)} rx={3} fill={`url(#b${gid})`}
              className={cn('transition-opacity', hover != null && hover !== i && 'opacity-50')} onMouseEnter={() => setHover(i)} />
          )
        })}
        <path d={line} fill="none" stroke="var(--primary)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => (d.avg != null ? <circle key={i} cx={x(i)} cy={yA(d.avg)} r={hover === i ? 4.5 : 3} fill="var(--card)" stroke="var(--primary)" strokeWidth={2} /> : null))}
        {data.map((d, i) => (i % Math.max(1, Math.ceil(data.length / (w < 520 ? 4 : 12))) === 0 ? <text key={d.month} x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[10px]">{label(d.month)}</text> : null))}
      </svg>
      {hv ? (
        <div className="pointer-events-none absolute top-2 rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md" style={{ left: Math.min(w - 150, Math.max(0, x(hover!) - 70)) }}>
          <div className="font-medium">{new Date(`${hv.month}-15`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
          <div className="mt-0.5 text-muted-foreground">{hv.n} reviews · {hv.avg?.toFixed(1) ?? '—'} average</div>
        </div>
      ) : null}
      <div className="mt-2 flex gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-primary/25" />Reviews per month</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 rounded bg-primary" />Average rating</span>
      </div>
    </div>
  )
}

function Bar({ value, max, className }: { value: number; max: number; className?: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div className={cn('h-full rounded-full bg-primary transition-[width] duration-700 ease-out', className)} style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} />
    </div>
  )
}

function ThemesPanel({ stats }: { stats: Stats }) {
  const pos = stats.sentiment.find((s) => s.sentiment === 'positive')?.n ?? 0
  const neg = stats.sentiment.find((s) => s.sentiment === 'negative')?.n ?? 0
  const neu = stats.sentiment.reduce((a, s) => a + (s.sentiment === 'positive' || s.sentiment === 'negative' ? 0 : (s.n ?? 0)), 0)
  const total = pos + neg + neu
  const maxTopic = Math.max(1, ...(stats.topics ?? []).map((t) => t.n))
  const months = (stats.sentiment_trend ?? []).slice(-6)
  const monthLabel = (m: string) => new Date(`${m}-15`).toLocaleDateString(undefined, { month: 'short' })
  if (!total && !(stats.topics ?? []).length) {
    return (
      <RvCard icon={Tags} title="What customers are saying" description="Sentiment and themes from your reviews, read by the AI">
        <p className="text-sm text-muted-foreground">Themes show up once reviews with written feedback come in.</p>
      </RvCard>
    )
  }
  return (
    <RvCard icon={Tags} title="What customers are saying" description="Sentiment and themes from your reviews, read by the AI — not keyword counts">
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <h4 className="mb-3 text-xs font-medium text-muted-foreground">Sentiment · last 90 days</h4>
          <ul className="space-y-2.5">
            {([
              { label: 'Positive', n: pos, cls: 'bg-success' },
              { label: 'Neutral', n: neu, cls: undefined },
              { label: 'Negative', n: neg, cls: 'bg-destructive/70' },
            ] as const).map((r) => (
              <li key={r.label} className="grid grid-cols-[72px_1fr_28px] items-center gap-2 text-xs">
                <span className="text-muted-foreground">{r.label}</span><Bar value={r.n} max={Math.max(1, total)} className={r.cls} /><span className="text-right tabular-nums text-muted-foreground">{r.n}</span>
              </li>
            ))}
          </ul>
          {months.length > 1 ? (
            <div className="mt-5">
              <h4 className="mb-2 text-xs font-medium text-muted-foreground">By month</h4>
              <ul className="space-y-2">
                {months.map((m) => {
                  const t = m.positive + m.neutral + m.negative
                  return (
                    <li key={m.month} className="grid grid-cols-[44px_1fr] items-center gap-2 text-xs">
                      <span className="text-muted-foreground">{monthLabel(m.month)}</span>
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" title={`${m.positive} positive · ${m.neutral} neutral · ${m.negative} negative`}>
                        {t > 0 ? (<>
                          <div className="h-full bg-success" style={{ width: `${(m.positive / t) * 100}%` }} />
                          <div className="h-full bg-primary/40" style={{ width: `${(m.neutral / t) * 100}%` }} />
                          <div className="h-full bg-destructive/70" style={{ width: `${(m.negative / t) * 100}%` }} />
                        </>) : null}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}
        </div>
        <div>
          <h4 className="mb-3 text-xs font-medium text-muted-foreground">Top themes</h4>
          {(stats.topics ?? []).length ? (
            <ul className="space-y-2.5">
              {(stats.topics ?? []).slice(0, 6).map((t) => (
                <li key={t.tag} className="grid grid-cols-[110px_1fr_28px] items-center gap-2 text-xs">
                  <span className="truncate text-muted-foreground">{t.tag}</span><Bar value={t.n} max={maxTopic} /><span className="text-right tabular-nums text-muted-foreground">{t.n}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No themes yet — themes appear once reviews with written feedback come in.</p>}
        </div>
      </div>
    </RvCard>
  )
}

function CompetitorsPanel() {
  const { data, error, reload } = useRv<Benchmarks>('competitors', ['competitor'])
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Competitor[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const search = async () => {
    if (!q.trim()) return
    setBusy(true)
    setErr(null)
    setResults(null)
    try {
      const r = await rv<{ items: Competitor[] }>('competitors/search', { method: 'POST', body: { query: q.trim() } })
      setResults(r.items)
    } catch (e) { setErr(e instanceof Error ? e.message : 'Search failed') } finally { setBusy(false) }
  }
  const add = async (c: Competitor) => {
    setBusy(true)
    try {
      await rv('competitors', { method: 'POST', body: { place_id: c.place_id, name: c.name, address: c.address, maps_url: c.maps_url, rating: c.rating, review_count: c.review_count } })
      setResults((rs) => (rs ?? []).filter((x) => x.place_id !== c.place_id))
      await reload()
      toast.success(`${c.name} is being tracked`)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add') } finally { setBusy(false) }
  }
  const refresh = async (id: string) => {
    try { await rv(`competitors/${id}/refresh`, { method: 'POST', body: {} }); await reload(); toast.success('Refreshed from Google Maps') }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not refresh') }
  }
  const remove = async (id: string, name: string) => {
    try { await rv(`competitors/${id}`, { method: 'PATCH', body: { archived: true } }); await reload(); toast.success(`${name} removed`) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not remove') }
  }
  const rows = data ? [{ id: '__ours__', name: 'You', rating: data.ours.avg, review_count: data.ours.n, velocity: data.ours.velocity, ours: true }, ...data.items.map((c) => ({ ...c, ours: false }))] : []
  const maxCount = Math.max(1, ...rows.map((r) => r.review_count ?? 0))
  return (
    <RvCard icon={Scale} title="How you compare" description="Your rating, review count and reviews per month against nearby competitors, from Google Maps">
      {error ? <p className="text-sm text-destructive">{error}</p> : !data ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-border text-left text-xs text-muted-foreground"><th className="py-2.5 pr-3 font-medium">Business</th><th className="py-2.5 pr-3 font-medium">Rating</th><th className="py-2.5 pr-3 font-medium">Reviews</th><th className="py-2.5 font-medium">Reviews / month</th><th /></tr></thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.id} className={cn(r.ours && 'bg-accent/40')}>
                    <td className="py-3 pr-3"><span className="font-medium">{r.name}</span>{r.ours ? <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">You</span> : null}{!r.ours && r.address ? <div className="text-xs text-muted-foreground">{r.address}</div> : null}</td>
                    <td className="py-3 pr-3"><span className="flex items-center gap-2"><Stars value={r.rating} size="xs" /><span className="tabular-nums">{r.rating?.toFixed(1) ?? '—'}</span></span></td>
                    <td className="py-3 pr-3"><span className="flex items-center gap-2 tabular-nums">{r.review_count ?? '—'}<span className="hidden w-20 sm:block"><Bar value={r.review_count ?? 0} max={maxCount} /></span></span></td>
                    <td className="py-3 tabular-nums">{r.velocity != null ? r.velocity.toFixed(1) : '—'}</td>
                    <td className="py-3 text-right">{!r.ours ? <span className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => refresh(r.id)}>Refresh</Button><Button size="sm" variant="ghost" onClick={() => remove(r.id, r.name)}>Remove</Button></span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Reviews per month comes from snapshots over time — a new competitor shows “—” until two snapshots are a day apart. Snapshots refresh daily.</p>
        </>
      )}
      <div className="mt-5 border-t border-border pt-5">
        <h4 className="mb-2 text-xs font-medium text-muted-foreground">Find competitors to track</h4>
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-56 flex-1"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void search() }} placeholder="e.g. junk removal near Woodbridge VA" aria-label="Search for competitors" className="h-10 w-full rounded-lg border border-border bg-card pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/30" />
          </div>
          <Button onClick={() => void search()} disabled={busy || !q.trim()}>{busy ? 'Searching…' : 'Search'}</Button>
        </div>
        {err ? <p role="alert" className="mt-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">{err}</p> : null}
        {results ? (
          results.length ? (
            <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
              {results.map((c) => (
                <li key={c.place_id ?? c.name} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1"><span className="font-medium">{c.name}</span><span className="ml-2 text-xs text-muted-foreground">{c.rating?.toFixed(1) ?? '—'}★ · {c.review_count ?? '—'} reviews{c.address ? ` · ${c.address}` : ''}</span></span>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void add(c)}>Track</Button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-muted-foreground">No places found — try different words.</p>
        ) : null}
      </div>
    </RvCard>
  )
}

function NpsPanel() {
  const { data, error } = useRv<NpsSummary>('nps', ['nps'])
  const monthLabel = (m: string) => new Date(`${m}-15`).toLocaleDateString(undefined, { month: 'short' })
  if (error) {
    return (
      <RvCard icon={Gauge} title="How likely customers are to recommend you" description="Net Promoter Score, from your NPS surveys">
        <p className="text-sm text-destructive">{error}</p>
      </RvCard>
    )
  }
  if (!data) {
    return (
      <RvCard icon={Gauge} title="How likely customers are to recommend you" description="Net Promoter Score, from your NPS surveys">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </RvCard>
    )
  }
  const total = Math.max(1, data.n)
  const months = (data.trend ?? []).slice(-6)
  return (
    <RvCard icon={Gauge} title="How likely customers are to recommend you" description="Net Promoter Score, from your NPS surveys — promoters minus detractors, out of 100">
      {data.n === 0 ? <p className="text-sm text-muted-foreground">No NPS answers yet. Send an NPS survey from the Requests tab and the score shows up here.</p> : (
        <div className="grid gap-8 md:grid-cols-2">
          <div>
            <div className="flex items-baseline gap-3">
              <span className={cn('text-5xl font-light tracking-[-0.03em] tabular-nums', data.nps >= 50 ? 'text-success' : data.nps < 0 ? 'text-destructive' : '')}>{data.nps}</span>
              <div><p className="text-sm font-medium">Net Promoter Score</p><p className="mt-1 text-xs text-muted-foreground">{data.n} answers</p></div>
            </div>
            <ul className="mt-5 space-y-2.5">
              {([
                { label: 'Promoters (9–10)', n: data.promoters, cls: 'bg-success' },
                { label: 'Passives (7–8)', n: data.passives, cls: undefined },
                { label: 'Detractors (0–6)', n: data.detractors, cls: 'bg-destructive/70' },
              ] as const).map((r) => (
                <li key={r.label} className="grid grid-cols-[128px_1fr_28px] items-center gap-2 text-xs">
                  <span className="text-muted-foreground">{r.label}</span><Bar value={r.n} max={total} className={r.cls} /><span className="text-right tabular-nums text-muted-foreground">{r.n}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-xs font-medium text-muted-foreground">Score by month</h4>
            {months.length ? (
              <ul className="space-y-2.5">
                {months.map((m) => (
                  <li key={m.month} className="grid grid-cols-[44px_1fr_36px] items-center gap-2 text-xs">
                    <span className="text-muted-foreground">{monthLabel(m.month)}</span>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div className="absolute top-0 left-1/2 h-full w-px bg-border" />
                      <div className={cn('absolute top-0 h-full rounded-full', m.nps >= 0 ? 'bg-success' : 'bg-destructive/70')} style={m.nps >= 0 ? { left: '50%', width: `${(m.nps / 100) * 50}%` } : { right: '50%', width: `${(-m.nps / 100) * 50}%` }} />
                    </div>
                    <span className="text-right tabular-nums text-muted-foreground">{m.nps}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Monthly scores appear once answers come in.</p>}
            <p className="mt-4 text-xs text-muted-foreground">Detractors get the private-feedback form first, so you can call them back before they go public. Promoters are asked to share a review.</p>
          </div>
        </div>
      )}
    </RvCard>
  )
}

export function OverviewTab({ stats, setup, go }: { stats: Stats | null; setup: Setup | null; go: Go }) {
  const { data: board } = useRv<{ items: { id: string; name: string; requests: number; reviews: number; avg: number | null; clicks: number }[] }>('leaderboard?days=90', ['review', 'request', 'staff'])
  if (!stats) return <Loading rows={5} />
  // The checklist is always shown, even when everything is done: hiding it once complete
  // meant a set-up business saw no checklist at all and its done steps could not be verified.
  const done = setup?.steps.filter((s) => s.done).length ?? 0
  const total = setup?.steps.length ?? 0
  const distMax = Math.max(1, ...stats.distribution.map((d) => d.n))
  const siteMax = Math.max(1, ...stats.by_site.map((d) => d.n))
  const f = stats.funnel
  const steps = [
    { label: 'Asked', n: f.sent ?? 0 }, { label: 'Opened the link', n: f.opened ?? 0 }, { label: 'Went to a review site', n: f.clicked ?? 0 },
    { label: 'Left a review', n: f.reviewed ?? 0 }, { label: 'Sent private feedback', n: f.feedback ?? 0 },
  ]
  const top = Math.max(1, steps[0].n)
  return (
    <div className="flex flex-col gap-6">
      {setup ? (
        <RvCard icon={CheckCircle2} title="Get set up" description={done === total ? `All set — ${done} of ${total} done` : `${done} of ${total} done`}>
          <ul className="divide-y divide-border">
            {setup.steps.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <span className={cn('flex items-center gap-2.5 text-sm', s.done && 'text-muted-foreground line-through')}>
                  {s.done ? <CheckCircle2 className="size-4 text-success" /> : <Circle className="size-4 text-muted-foreground" />}{s.label}
                </span>
                {!s.done ? <Button size="sm" variant="ghost" onClick={() => go(s.key === 'automation' ? 'requests' : s.key === 'team' ? 'landing' : 'settings')}>Set up<ArrowRight className="size-3.5" /></Button> : null}
              </li>
            ))}
          </ul>
        </RvCard>
      ) : null}

      <RvCard icon={LineChart} title="Rating and volume" description="The last 12 months across every site">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
          {stats.trend.length ? <TrendChart data={stats.trend} /> : <p className="py-10 text-center text-sm text-muted-foreground">Your rating trend shows up after the first reviews come in.</p>}
          <div>
            <div className="flex items-baseline gap-3">
              <span className="text-5xl font-light tracking-[-0.03em] tabular-nums">{stats.all.avg?.toFixed(1) ?? '—'}</span>
              <div><Stars value={stats.all.avg} size="md" /><p className="mt-1 text-xs text-muted-foreground">{stats.all.n} reviews</p></div>
            </div>
            <ul className="mt-5 space-y-2.5">
              {[5, 4, 3, 2, 1].map((s) => {
                const n = stats.distribution.find((d) => d.stars === s)?.n ?? 0
                return (
                  <li key={s} className="grid grid-cols-[28px_1fr_28px] items-center gap-2 text-xs">
                    <span className="text-muted-foreground">{s}★</span><Bar value={n} max={distMax} className={s <= 2 ? 'bg-destructive/70' : undefined} /><span className="text-right tabular-nums text-muted-foreground">{n}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </RvCard>

      <ThemesPanel stats={stats} />

      <CompetitorsPanel />

      <NpsPanel />

      <RvCard icon={Filter} title="Requests to reviews" description="What happened to the review requests sent in the last 90 days"
        actions={<Button size="sm" variant="outline" onClick={() => go('requests')}>See requests<ArrowRight className="size-3.5" /></Button>}>
        <ol className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-5">
          {steps.map((s, i) => (
            <li key={s.label} className="bg-card p-4">
              <div className="text-2xl font-light tabular-nums">{s.n}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{s.label}</div>
              <div className="mt-3"><Bar value={s.n} max={top} className={i === 4 ? 'bg-warning' : undefined} /></div>
              <div className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">{i === 0 ? `${f.scheduled ?? 0} scheduled` : `${Math.round((s.n / top) * 100)}% of asked`}</div>
            </li>
          ))}
        </ol>
      </RvCard>

      <RvCard icon={Globe} title="Where your reviews are" description="Count and average by site">
        {stats.by_site.length ? (
          <ul className="divide-y divide-border">
            {stats.by_site.map((s) => (
              <li key={s.source} className="grid grid-cols-[auto_1fr_auto] items-center gap-4 py-3 first:pt-0 last:pb-0 sm:grid-cols-[auto_160px_1fr_auto]">
                <SourceMark source={s.source} />
                <span className="text-sm font-medium">{sourceLabel(s.source)}</span>
                <div className="hidden sm:block"><Bar value={s.n} max={siteMax} /></div>
                <span className="flex items-center gap-3 text-sm tabular-nums"><Stars value={s.avg} size="xs" /><span className="w-10 text-right">{s.avg?.toFixed(1) ?? '—'}</span><span className="w-12 text-right text-muted-foreground">{s.n}</span></span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Connect Google in Settings or add a review link to start.</p>}
      </RvCard>

      <RvCard icon={Trophy} title="Team leaderboard" description="Who brings in the most reviews (last 90 days)"
        actions={<Button size="sm" variant="ghost" onClick={() => go('landing')}>Team cards<ArrowRight className="size-3.5" /></Button>} flush>
        {board?.items.length ? (
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted-foreground"><th className="px-5 py-2.5 font-medium sm:px-6">#</th><th className="py-2.5 font-medium">Team member</th><th className="py-2.5 text-right font-medium">Asked</th><th className="py-2.5 text-right font-medium">Reviews</th><th className="px-5 py-2.5 text-right font-medium sm:px-6">Average</th></tr></thead>
            <tbody className="divide-y divide-border">
              {board.items.map((s, i) => (
                <tr key={s.id} className="hover:bg-muted/50">
                  <td className="px-5 py-3 sm:px-6"><span className={cn('grid size-6 place-items-center rounded-md text-xs font-semibold', i === 0 ? 'bg-brand-gradient text-white' : 'bg-secondary text-muted-foreground')}>{i + 1}</span></td>
                  <td className="py-3 font-medium">{s.name}</td><td className="py-3 text-right tabular-nums">{s.requests}</td><td className="py-3 text-right tabular-nums">{s.reviews}</td>
                  <td className="px-5 py-3 text-right tabular-nums sm:px-6">{s.avg?.toFixed(1) ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="p-6 text-sm text-muted-foreground">Add your team on the Review page tab to give each person a QR card and track their reviews.</p>}
      </RvCard>

      <RvCard icon={MessageSquareText} title="Latest reviews" actions={<Button size="sm" variant="outline" onClick={() => go('inbox')}>Open inbox<ArrowRight className="size-3.5" /></Button>} flush>
        {stats.latest.length ? (
          <ul className="divide-y divide-border">
            {stats.latest.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => go('inbox', { review: r.id })} className="flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-muted/50 sm:px-6">
                  <SourceMark source={r.source} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-sm font-medium">{r.author}</span><Stars value={r.rating} size="xs" /><span className="text-xs text-muted-foreground">{ago(r.posted_at)}</span></div>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{r.body || 'No written review'}</p>
                  </div>
                  {r.replied ? <span className="text-xs text-success">Replied</span> : <span className="text-xs font-medium text-primary">Reply</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="p-6 text-sm text-muted-foreground">No reviews yet.</p>}
      </RvCard>
    </div>
  )
}
