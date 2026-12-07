'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { dayLabel } from '@/lib/calltrack/format'

type Pt = { date: string; a: number; b: number }

/** Two-series area/line chart in plain SVG. The area under the first series is the page's one Harbor gradient moment. */
export function TrendChart({ data, aLabel, bLabel }: { data: Pt[]; aLabel: string; bLabel: string }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(800)
  const [hover, setHover] = useState<number | null>(null)
  const gid = useId().replace(/:/g, '')
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(280, el.clientWidth)))
    ro.observe(el)
    setW(Math.max(280, el.clientWidth))
    return () => ro.disconnect()
  }, [])
  const H = 232
  const padL = 32
  const padR = 8
  const padT = 12
  const padB = 28
  const innerW = w - padL - padR
  const innerH = H - padT - padB
  const max = Math.max(4, ...data.map((d) => Math.max(d.a, d.b)))
  const step = Math.max(1, Math.ceil(max / 4))
  const top = step * 4
  const x = (i: number) => padL + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW)
  const y = (v: number) => padT + innerH - (v / top) * innerH
  const line = (k: 'a' | 'b') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(' ')
  const area = data.length ? `${line('a')} L${x(data.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : ''
  const ticks = Array.from({ length: 5 }, (_, i) => i * step)
  const labelEvery = Math.max(1, Math.ceil(data.length / (w < 520 ? 4 : 8)))
  const hv = hover != null ? data[hover] : null
  return (
    <div ref={wrap} className="relative w-full">
      <svg
        width={w}
        height={H}
        role="img"
        aria-label={`${aLabel} and ${bLabel} by day`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const px = e.clientX - r.left
          const i = Math.round(((px - padL) / innerW) * (data.length - 1))
          setHover(Math.min(data.length - 1, Math.max(0, i)))
        }}
        className="block touch-pan-y"
      >
        <defs>
          <linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth="1" strokeDasharray={t === 0 ? undefined : '2 4'} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular">{t}</text>
          </g>
        ))}
        {data.map((d, i) =>
          i % labelEvery === 0 ? (
            <text key={d.date} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">{dayLabel(d.date)}</text>
          ) : null,
        )}
        {area && <path d={area} fill={`url(#g${gid})`} />}
        <path d={line('b')} fill="none" stroke="var(--success)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
        <path d={line('a')} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {hv && hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + innerH} stroke="var(--foreground)" strokeOpacity="0.25" />
            <circle cx={x(hover)} cy={y(hv.a)} r="4" fill="var(--background)" stroke="var(--primary)" strokeWidth="2" />
            <circle cx={x(hover)} cy={y(hv.b)} r="3.5" fill="var(--background)" stroke="var(--success)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hv && hover != null && (
        <div
          className="pointer-events-none absolute top-2 z-10 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md"
          style={{ left: Math.min(Math.max(8, x(hover) - 70), w - 160) }}
        >
          <p className="font-medium">{dayLabel(hv.date)}</p>
          <p className="mt-1 flex items-center gap-2 text-muted-foreground"><span className="size-2 rounded-full bg-primary" />{aLabel}<span className="ml-auto font-medium text-foreground tabular">{hv.a}</span></p>
          <p className="mt-0.5 flex items-center gap-2 text-muted-foreground"><span className="size-2 rounded-full bg-success" />{bLabel}<span className="ml-auto font-medium text-foreground tabular">{hv.b}</span></p>
        </div>
      )}
    </div>
  )
}

export type MultiSeries = { label: string; color: string; values: number[] }

/** One line per series over the same day axis (calls per source). The first series
 * carries the Harbor gradient area; the hover card lists every series for that day. */
export function MultiTrendChart({ data, series }: { data: { date: string }[]; series: MultiSeries[] }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(800)
  const [hover, setHover] = useState<number | null>(null)
  const gid = useId().replace(/:/g, '')
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(280, el.clientWidth)))
    ro.observe(el)
    setW(Math.max(280, el.clientWidth))
    return () => ro.disconnect()
  }, [])
  const H = 232
  const padL = 32
  const padR = 8
  const padT = 12
  const padB = 28
  const innerW = w - padL - padR
  const innerH = H - padT - padB
  const max = Math.max(4, ...series.flatMap((s) => s.values))
  const step = Math.max(1, Math.ceil(max / 4))
  const top = step * 4
  const x = (i: number) => padL + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW)
  const y = (v: number) => padT + innerH - (v / top) * innerH
  const line = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const first = series[0]
  const area = first && data.length ? `${line(first.values)} L${x(data.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : ''
  const ticks = Array.from({ length: 5 }, (_, i) => i * step)
  const labelEvery = Math.max(1, Math.ceil(data.length / (w < 520 ? 4 : 8)))
  const hv = hover != null ? data[hover] : null
  return (
    <div ref={wrap} className="relative w-full">
      <svg
        width={w}
        height={H}
        role="img"
        aria-label={series.map((s) => s.label).join(', ')}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const px = e.clientX - r.left
          const i = Math.round(((px - padL) / innerW) * (data.length - 1))
          setHover(Math.min(data.length - 1, Math.max(0, i)))
        }}
        className="block touch-pan-y"
      >
        <defs>
          <linearGradient id={`gm${gid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth="1" strokeDasharray={t === 0 ? undefined : '2 4'} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular">{t}</text>
          </g>
        ))}
        {data.map((d, i) =>
          i % labelEvery === 0 ? (
            <text key={d.date} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">{dayLabel(d.date)}</text>
          ) : null,
        )}
        {area && <path d={area} fill={`url(#gm${gid})`} />}
        {[...series].reverse().map((s) => (
          <path key={s.label} d={line(s.values)} fill="none" stroke={s.color} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {hv && hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + innerH} stroke="var(--foreground)" strokeOpacity="0.25" />
            {series.map((s) => (
              <circle key={s.label} cx={x(hover)} cy={y(s.values[hover] ?? 0)} r="3.5" fill="var(--background)" stroke={s.color} strokeWidth="2" />
            ))}
          </g>
        )}
      </svg>
      {hv && hover != null && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md"
          style={{ left: Math.min(Math.max(8, x(hover) - 70), w - 190) }}
        >
          <p className="font-medium">{dayLabel(hv.date)}</p>
          {series.map((s) => (
            <p key={s.label} className="mt-1 flex items-center gap-2 text-muted-foreground">
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="truncate">{s.label}</span>
              <span className="ml-auto font-medium text-foreground tabular">{s.values[hover] ?? 0}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const HOURS = [0, 3, 6, 9, 12, 15, 18, 21]
const hourLabel = (h: number) => (h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`)

/** Calls by weekday and hour, one row per day; shade is the share of the busiest hour. */
export function HeatStrip({ heat }: { heat: number[][] }) {
  const max = Math.max(1, ...heat.flat())
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[420px]">
        <div className="ml-10 grid grid-cols-24 gap-0.5 text-[10px] text-muted-foreground" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h} className="text-center">{HOURS.includes(h) ? hourLabel(h) : ''}</span>
          ))}
        </div>
        <div className="mt-1 flex flex-col gap-0.5">
          {DAYS.map((d, di) => (
            <div key={d} className="flex items-center gap-2">
              <span className="w-8 text-[11px] text-muted-foreground">{d}</span>
              <div className="grid flex-1 gap-0.5" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
                {Array.from({ length: 24 }, (_, h) => {
                  const v = heat[di]?.[h] ?? 0
                  return (
                    <span
                      key={h}
                      title={`${d} ${hourLabel(h)}: ${v} call${v === 1 ? '' : 's'}`}
                      className={cn('h-5 rounded-[3px]', v === 0 && 'bg-muted')}
                      style={v ? { backgroundColor: 'var(--primary)', opacity: 0.18 + 0.82 * (v / max) } : undefined}
                    />
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
