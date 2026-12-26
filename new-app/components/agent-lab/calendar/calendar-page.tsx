'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, Plus, Search, Keyboard, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cal, useCal } from '@/lib/calendar/client'
import {
  DOW_SHORT,
  MON,
  MON_SHORT,
  fromLocalParts,
  hm,
  iso,
  prettyDate,
  rrLabel,
  startOfWeek,
  timeRange,
  ymd,
} from '@/lib/calendar/format'
import type { Appointment, Calendar, Host, Settings } from '@/lib/calendar/types'
import { cn } from '@/lib/utils'
import { CalFrame, inputCls } from './cal-frame'
import { EventPanel } from './event-panel'
import { ContactPicker } from './contact-picker'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'

type View = 'day' | 'week' | '4day' | 'month' | 'agenda' | 'schedule' | 'year'

const VIEWS: { id: View; label: string; key: string }[] = [
  { id: 'day', label: 'Day', key: 'D' },
  { id: 'week', label: 'Week', key: 'W' },
  { id: '4day', label: '4 days', key: 'X' },
  { id: 'month', label: 'Month', key: 'M' },
  { id: 'agenda', label: 'Agenda', key: 'A' },
  { id: 'schedule', label: 'Schedule', key: 'S' },
  { id: 'year', label: 'Year', key: 'Y' },
]

const START_HOUR = 7
const END_HOUR = 21
const PX_PER_MIN = 1.1
const GRID_H = (END_HOUR - START_HOUR) * 60 * PX_PER_MIN

export function CalendarPage() {
  const [cursor, setCursor] = useState(() => new Date())
  const [view, setView] = useState<View>('week')
  const [tz, setTz] = useState('America/New_York')
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const [fType, setFType] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [fHost, setFHost] = useState('')
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [sheet, setSheet] = useState(false)
  const [q, setQ] = useState('')
  const [qOpen, setQOpen] = useState(false)
  const [hits, setHits] = useState<Appointment[]>([])
  const [help, setHelp] = useState(false)
  const [draft, setDraft] = useState<{ start: Date; end: Date; x: number; y: number; allDay?: boolean } | null>(null)
  const settings = useCal<Settings>('settings', ['settings'])
  const calendars = useCal<{ items: Calendar[] }>('calendars', ['calendar'])
  const range = useMemo(() => rangeFor(cursor, view, tz), [cursor, view, tz])
  const appts = useCal<{ items: Appointment[] }>(`appointments?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`, [
    'appointment',
    'hold',
  ])
  const types = useCal<{ items: { id: string; title: string }[] }>('booking-types', ['booking_type'])
  const hosts = useCal<{ items: Host[] }>('hosts', ['host'])
  const cals = useMemo(() => calendars.data?.items ?? [], [calendars.data])
  // A calendar is hidden when its saved "visible" flag is off, unless the user just toggled it here.
  const hidden = useMemo(() => {
    const m: Record<string, boolean> = {}
    for (const c of cals) m[c.id] = overrides[c.id] ?? !c.visible
    return m
  }, [cals, overrides])
  const items = useMemo(
    () =>
      (appts.data?.items ?? []).filter((a) => {
        if (a.status === 'canceled' && fStatus !== 'canceled') return false
        if (hidden[a.calendar_id || 'cal_mine']) return false
        if (fType === '__none') {
          if (a.booking_type_id) return false
        } else if (fType && a.booking_type_id !== fType) return false
        if (fStatus && a.status !== fStatus) return false
        if (fHost && a.host_id !== fHost) return false
        return true
      }),
    [appts.data, hidden, fType, fStatus, fHost],
  )
  const filtered = Boolean(fType || fStatus || fHost)
  // Keep the open event in step with the server copy, so the side panel header never shows a stale time.
  useEffect(() => {
    const list = appts.data?.items
    if (!selected || !list) return
    const fresh = list.find((i) => i.id === selected.id)
    if (fresh && (fresh.start_at !== selected.start_at || fresh.end_at !== selected.end_at || fresh.updated_at !== selected.updated_at)) setSelected(fresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appts.data])
  const secondary = settings.data?.secondary_tz || ''

  useEffect(() => {
    if (settings.data?.tz) setTz(settings.data.tz)
  }, [settings.data?.tz])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input,textarea,select,[contenteditable]')) {
        if (e.key === 'Escape') {
          ;(el as HTMLInputElement).blur()
          setQOpen(false)
          setDraft(null)
        }
        return
      }
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault()
        setHelp((v) => !v)
        return
      }
      if (e.key === 'Escape') {
        setSelected(null)
        setDraft(null)
        setQOpen(false)
        setHelp(false)
        setSheet(false)
        return
      }
      if (e.key === '/') {
        e.preventDefault()
        setQOpen(true)
        return
      }
      if (e.key === 't') setCursor(new Date())
      if (e.key === 'd') setView('day')
      if (e.key === 'w') setView('week')
      if (e.key === 'x') setView('4day')
      if (e.key === 'm') setView('month')
      if (e.key === 'a') setView('agenda')
      if (e.key === 's') setView('schedule')
      if (e.key === 'y') setView('year')
      if (e.key === 'j' || e.key === 'n') step(1)
      if (e.key === 'k' || e.key === 'p') step(-1)
      if (e.key === 'c') {
        e.preventDefault()
        const start = new Date()
        start.setMinutes(Math.ceil(start.getMinutes() / 30) * 30, 0, 0)
        setDraft({ start, end: new Date(start.getTime() + 30 * 60 * 1000), x: 280, y: 160 })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, view, tz])

  function step(dir: number) {
    const d = new Date(cursor)
    if (view === 'day') d.setDate(d.getDate() + dir)
    else if (view === '4day') d.setDate(d.getDate() + dir * 4)
    else if (view === 'week' || view === 'agenda' || view === 'schedule') d.setDate(d.getDate() + dir * 7)
    else if (view === 'month') d.setMonth(d.getMonth() + dir)
    else d.setFullYear(d.getFullYear() + dir)
    setCursor(d)
  }

  async function search(value: string) {
    setQ(value)
    if (value.trim().length < 2) {
      setHits([])
      return
    }
    try {
      const r = await cal<{ items: Appointment[] }>(`search?q=${encodeURIComponent(value)}&from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`)
      setHits(r.items)
    } catch {
      setHits([])
    }
  }

  async function createEvent(body: Record<string, unknown>) {
    try {
      const v = await cal<Appointment>('appointments', { method: 'POST', body })
      toast.success('Event created')
      setDraft(null)
      setSelected(v)
      appts.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create')
    }
  }

  async function moveEvent(a: Appointment, start: Date, end: Date) {
    try {
      // Dragging one occurrence of a repeating event moves only that occurrence.
      const v = await cal<Appointment>(`appointments/${encodeURIComponent(a.id)}/reschedule`, {
        method: 'POST',
        body: { at: iso(start), end_at: iso(end), scope: a.occurrence || a.rrule ? 'this' : 'all' },
      })
      setSelected((cur) => (cur && cur.id === a.id && v && v.id ? v : cur))
      appts.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not move')
    }
  }

  async function toggleCal(c: Calendar) {
    const nowHidden = !hidden[c.id]
    setOverrides((o) => ({ ...o, [c.id]: nowHidden }))
    if (c.kind !== 'agent') {
      try {
        await cal(`calendars/${c.id}`, { method: 'PATCH', body: { visible: !nowHidden } })
        calendars.reload()
      } catch {
        /* the local toggle still applies */
      }
    }
  }

  const title = heading(cursor, view, tz)

  return (
    <CalFrame
      title="Calendar"
      subtitle="Your week, bookings and meetings, live as they change."
      flush
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => void search(e.target.value)}
              onFocus={() => setQOpen(true)}
              placeholder="Search events"
              aria-label="Search events"
              className={cn(inputCls, 'h-10 w-44 pl-8 md:w-56')}
            />
            {qOpen && q.trim().length >= 2 && (
              <div className="absolute right-0 z-30 mt-1 w-80 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-background shadow-md">
                {hits.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-muted-foreground">No events match “{q}”.</p>
                ) : (
                  <ul className="max-h-80 overflow-auto divide-y divide-border">
                    {hits.map((h) => (
                      <li key={h.id}>
                        <Button variant="custom"
                          type="button"
                          className="flex w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left text-sm hover:bg-muted/50"
                          onClick={() => {
                            setSelected(h)
                            setCursor(new Date(h.start_at))
                            setQOpen(false)
                            setSheet(true)
                          }}
                        >
                          <span className="font-medium">{h.title}</span>
                          <span className="text-meta text-muted-foreground">
                            {prettyDate(h.start_at, tz)} · {timeRange(h.start_at, h.end_at, tz, h.all_day)}
                          </span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          <Button variant="outline" onClick={() => setCursor(new Date())}>
            Today
          </Button>
          <Button
            onClick={() => {
              const start = new Date()
              start.setMinutes(Math.ceil(start.getMinutes() / 30) * 30, 0, 0)
              setDraft({ start, end: new Date(start.getTime() + 30 * 60 * 1000), x: 360, y: 140 })
            }}
          >
            <Plus className="size-4" />
            Event
          </Button>
        </div>
      }
    >
      <div className="mt-5 flex min-h-[calc(100vh-13rem)] gap-0 border-t border-border">
        <MiniRail
          cursor={cursor}
          tz={tz}
          calendars={cals}
          hidden={hidden}
          onCursor={setCursor}
          onToggle={toggleCal}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-3 py-2">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" aria-label="Previous" onClick={() => step(-1)}>
                <ChevronLeft className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" aria-label="Next" onClick={() => step(1)}>
                <ChevronRight className="size-4" />
              </Button>
              <h2 className="px-2 text-section-title">{title}</h2>
            </div>
            <div className="flex items-center gap-1 overflow-x-auto">
              {VIEWS.map((v) => (
                <Button variant="custom"
                  key={v.id}
                  type="button"
                  onClick={() => setView(v.id)}
                  aria-pressed={view === v.id}
                  className={cn(
                    'h-9 shrink-0 rounded-[var(--radius-control)] px-2.5 text-sm font-medium transition-colors duration-300 max-md:min-h-11',
                    view === v.id ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                  )}
                >
                  {v.label}
                </Button>
              ))}
              <Button variant="custom" type="button" className="ml-1 grid size-9 place-items-center text-muted-foreground hover:text-foreground" onClick={() => setHelp(true)} aria-label="Keyboard shortcuts">
                <Keyboard className="size-4" />
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2" role="group" aria-label="Filters">
            <NativeSelect aria-label="Filter by type" value={fType} onChange={(e) => setFType(e.target.value)} className={cn(inputCls, 'h-9 w-auto min-w-36')}>
              <option value="">All types</option>
              <option value="__none">Plain events</option>
              {types.loading && !types.data && <option value="" disabled>Loading types…</option>}
              {(types.data?.items ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label="Filter by status" value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={cn(inputCls, 'h-9 w-auto min-w-36')}>
              <option value="">Any status</option>
              <option value="booked">Booked</option>
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
              <option value="no_show">No-show</option>
              <option value="canceled">Canceled</option>
            </NativeSelect>
            <NativeSelect aria-label="Filter by staff" value={fHost} onChange={(e) => setFHost(e.target.value)} className={cn(inputCls, 'h-9 w-auto min-w-36')}>
              <option value="">All staff</option>
              {(hosts.data?.items ?? []).map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </NativeSelect>
            {filtered && (
              <Button variant="custom" type="button" className="inline-flex h-9 items-center gap-1 rounded-[var(--radius-control)] px-2 text-sm text-muted-foreground hover:text-foreground" onClick={() => (setFType(''), setFStatus(''), setFHost(''))}>
                <X className="size-3.5" /> Clear filters
              </Button>
            )}
          </div>
          <div className="relative min-h-0 flex-1 overflow-auto">
            {appts.error && (
              <div role="alert" className="border-b border-destructive/20 bg-destructive/5 px-4 py-3 text-sm">
                {appts.error}
                <Button variant="custom" type="button" className="ml-3 underline" onClick={() => appts.reload()}>
                  Try again
                </Button>
              </div>
            )}
            {view === 'month' && (
              <MonthView tz={tz} cursor={cursor} items={items} onSelect={(a) => (setSelected(a), setSheet(true))} onDay={(d) => (setCursor(d), setView('day'))} />
            )}
            {view === 'year' && <YearView tz={tz} cursor={cursor} items={items} onMonth={(d) => (setCursor(d), setView('month'))} />}
            {(view === 'agenda' || view === 'schedule') && (
              <AgendaView dense={view === 'schedule'} tz={tz} cursor={cursor} items={items} onSelect={(a) => (setSelected(a), setSheet(true))} />
            )}
            {(view === 'day' || view === 'week' || view === '4day') && (
              <TimeGrid
                view={view}
                cursor={cursor}
                tz={tz}
                secondary={secondary}
                items={items}
                selected={selected}
                onSelect={(a) => (setSelected(a), setSheet(window.innerWidth < 1024))}
                onDraft={setDraft}
                onMove={moveEvent}
              />
            )}
          </div>
        </div>
        <EventPanel
          open={Boolean(selected)}
          appointment={selected}
          calendars={cals}
          tz={tz}
          onClose={() => setSelected(null)}
          onChanged={(next) => (next && next.id && setSelected(next), appts.reload())}
          variant="side"
        />
      </div>
      <EventPanel
        open={sheet && Boolean(selected)}
        appointment={selected}
        calendars={cals}
        tz={tz}
        onClose={() => (setSheet(false), setSelected(null))}
        onChanged={(next) => (next && next.id && setSelected(next), appts.reload())}
        variant="sheet"
      />
      {draft && (
        <QuickCreate
          draft={draft}
          tz={tz}
          calendars={cals}
          hosts={(hosts.data?.items ?? []).filter((h) => h.active !== false)}
          onClose={() => setDraft(null)}
          onCreate={createEvent}
        />
      )}
      {help && <Shortcuts onClose={() => setHelp(false)} />}
    </CalFrame>
  )
}

function heading(cursor: Date, view: View, tz: string) {
  const y = cursor.toLocaleString('en-US', { timeZone: tz, year: 'numeric' })
  const m = cursor.toLocaleString('en-US', { timeZone: tz, month: 'long' })
  if (view === 'year') return y
  if (view === 'month') return `${m} ${y}`
  if (view === 'day') return prettyDate(cursor.toISOString(), tz)
  const start = view === '4day' ? cursor : startOfWeek(cursor, tz)
  const days = view === '4day' ? 3 : 6
  const end = new Date(start)
  end.setUTCDate(end.getUTCDate() + days)
  const ms = start.toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric' })
  const me = end.toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', year: 'numeric' })
  return `${ms} – ${me}`
}

function rangeFor(cursor: Date, view: View, tz: string) {
  const start = view === 'month' || view === 'year' ? new Date(cursor.getFullYear(), view === 'year' ? 0 : cursor.getMonth(), 1) : view === 'day' ? cursor : view === '4day' ? cursor : startOfWeek(cursor, tz)
  const end = new Date(start)
  if (view === 'year') end.setFullYear(end.getFullYear() + 1)
  else if (view === 'month') end.setMonth(end.getMonth() + 1)
  else if (view === 'day') end.setDate(end.getDate() + 1)
  else if (view === '4day') end.setDate(end.getDate() + 4)
  else end.setDate(end.getDate() + 14)
  // pad a little so recurring expansion has room
  const from = new Date(start)
  from.setDate(from.getDate() - 1)
  const to = new Date(end)
  to.setDate(to.getDate() + 1)
  return { from: iso(from), to: iso(to) }
}

function MiniRail({
  cursor,
  tz,
  calendars,
  hidden,
  onCursor,
  onToggle,
}: {
  cursor: Date
  tz: string
  calendars: Calendar[]
  hidden: Record<string, boolean>
  onCursor: (d: Date) => void
  onToggle: (c: Calendar) => void
}) {
  const [page, setPage] = useState(() => new Date(cursor))
  useEffect(() => setPage(new Date(cursor)), [cursor])
  const year = page.getFullYear()
  const month = page.getMonth()
  const first = new Date(year, month, 1)
  const startDow = (first.getDay() + 6) % 7
  const days = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = [...Array(startDow).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)
  const todayYmd = ymd(new Date().toISOString(), tz)
  const cursorYmd = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`

  return (
    <aside className="hidden w-[232px] shrink-0 flex-col border-r border-border bg-surface-raised/60 md:flex">
      <div className="px-3 pt-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-medium">
            {MON[month]} {year}
          </p>
          <div className="flex">
            <Button variant="custom" type="button" className="grid size-8 place-items-center text-muted-foreground hover:text-foreground" onClick={() => setPage(new Date(year, month - 1, 1))} aria-label="Previous month">
              <ChevronLeft className="size-4" />
            </Button>
            <Button variant="custom" type="button" className="grid size-8 place-items-center text-muted-foreground hover:text-foreground" onClick={() => setPage(new Date(year, month + 1, 1))} aria-label="Next month">
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-7 text-center text-[10px] uppercase tracking-wide text-muted-foreground">
          {DOW_SHORT.map((d) => (
            <div key={d} className="py-1">
              {d[0]}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 text-center text-xs">
          {cells.map((n, i) => {
            if (!n) return <div key={i} className="h-8" />
            const stamp = `${year}-${String(month + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`
            const isToday = stamp === todayYmd
            const isCursor = stamp === cursorYmd
            return (
              <Button variant="custom"
                key={i}
                type="button"
                onClick={() => onCursor(new Date(year, month, n))}
                className={cn(
                  'mx-auto grid size-8 place-items-center rounded-full transition-colors',
                  isToday && 'bg-primary text-primary-foreground',
                  !isToday && isCursor && 'bg-accent text-accent-foreground',
                  !isToday && !isCursor && 'hover:bg-muted/70',
                )}
              >
                {n}
              </Button>
            )
          })}
        </div>
      </div>
      <div className="mt-6 border-t border-border px-3 py-3">
        <p className="mb-2 text-meta font-medium uppercase tracking-wide text-muted-foreground">Calendars</p>
        <ul className="flex flex-col gap-0.5">
          {calendars.map((c) => {
            const on = !hidden[c.id]
            return (
              <li key={c.id}>
                <label className="flex h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] px-1 text-sm hover:bg-muted/50">
                  <input type="checkbox" checked={on} onChange={() => onToggle(c)} className="peer sr-only" />
                  <span className={cn('grid size-3.5 place-items-center rounded-[3px] border', on ? 'border-transparent' : 'border-border bg-background')} style={on ? { background: c.color } : undefined} />
                  <span className={cn('truncate', !on && 'text-muted-foreground')}>{c.name}</span>
                </label>
              </li>
            )
          })}
        </ul>
      </div>
    </aside>
  )
}

function TimeGrid({
  view,
  cursor,
  tz,
  secondary,
  items,
  selected,
  onSelect,
  onDraft,
  onMove,
}: {
  view: 'day' | 'week' | '4day'
  cursor: Date
  tz: string
  secondary: string
  items: Appointment[]
  selected: Appointment | null
  onSelect: (a: Appointment) => void
  onDraft: (d: { start: Date; end: Date; x: number; y: number; allDay?: boolean }) => void
  onMove: (a: Appointment, start: Date, end: Date) => Promise<void>
}) {
  const days = view === 'day' ? 1 : view === '4day' ? 4 : 7
  const start = view === 'week' ? startOfWeek(cursor, tz) : new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate())
  const cols = Array.from({ length: days }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return d
  })
  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i)
  const now = new Date()
  const nowTop = ((nowMinutes(now, tz) - START_HOUR * 60) * PX_PER_MIN)
  const showNow = nowTop >= 0 && nowTop <= GRID_H
  const wrap = useRef<HTMLDivElement>(null)
  const dragStart = useRef<{ day: Date; min: number; x: number; y: number } | null>(null)
  const colDays = cols
  // Event drag state. A drag only starts after the pointer travels a few pixels, so a plain click never changes an event.
  const dragRef = useRef<{ id: string; mode: 'move' | 'resize'; x0: number; y0: number; startM: number; durM: number; dayIdx: number; colW: number; active: boolean } | null>(null)
  const ghostRef = useRef<{ id: string; dayIdx: number; startM: number; endM: number } | null>(null)
  const [ghost, setGhostState] = useState<{ id: string; dayIdx: number; startM: number; endM: number; fromIdx: number; colW: number } | null>(null)
  const lastDragEnd = useRef(0)
  function colAt(x: number, y: number): number | null {
    for (const el of document.elementsFromPoint(x, y)) {
      const c = (el as HTMLElement).closest?.('[data-col]') as HTMLElement | null
      if (c) return Number(c.dataset.col)
    }
    return null
  }

  function minutesAt(e: React.PointerEvent, dayEl: HTMLElement) {
    const r = dayEl.getBoundingClientRect()
    const y = Math.max(0, e.clientY - r.top)
    return START_HOUR * 60 + Math.round(y / PX_PER_MIN / 15) * 15
  }

  return (
    <div ref={wrap} className="min-w-[640px]">
      <div className="sticky top-0 z-10 grid border-b border-border bg-background" style={{ gridTemplateColumns: `56px repeat(${days}, 1fr)` }}>
        <div />
        {cols.map((d) => {
          const isToday = ymd(d.toISOString(), tz) === ymd(now.toISOString(), tz)
          return (
            <div key={d.toISOString()} className="border-l border-border px-2 py-2 text-center">
              <div className="text-meta uppercase text-muted-foreground">{DOW_SHORT[(d.getDay() + 6) % 7]}</div>
              <div className={cn('mx-auto mt-0.5 grid size-8 place-items-center text-sm font-medium', isToday && 'rounded-full bg-primary text-primary-foreground')}>
                {d.getDate()}
              </div>
            </div>
          )
        })}
      </div>
      {/* all-day row */}
      <div className="grid border-b border-border" style={{ gridTemplateColumns: `56px repeat(${days}, 1fr)` }}>
        <div className="px-1 py-2 text-[10px] uppercase tracking-wide text-muted-foreground">All day</div>
        {cols.map((d) => {
          const dayItems = items.filter((a) => a.all_day && ymd(a.start_at, tz) === ymd(d.toISOString(), tz))
          return (
            <div
              key={d.toISOString()}
              className="min-h-11 border-l border-border px-1 py-1"
              onDoubleClick={(e) => {
                const startD = fromLocalParts(d.getFullYear(), d.getMonth() + 1, d.getDate(), 0, 0, tz)
                const endD = fromLocalParts(d.getFullYear(), d.getMonth() + 1, d.getDate() + 1, 0, 0, tz)
                onDraft({ start: startD, end: endD, x: e.clientX, y: e.clientY, allDay: true })
              }}
            >
              {dayItems.map((a) => (
                <Button variant="custom"
                  key={a.id}
                  type="button"
                  onClick={() => onSelect(a)}
                  className="mb-0.5 w-full truncate rounded-sm px-1.5 py-0.5 text-left text-xs font-medium"
                  style={{ background: tint(a.calendar_color || a.type_color), color: 'var(--foreground)', boxShadow: `inset 2px 0 0 ${a.calendar_color || a.type_color || 'var(--primary)'}` }}
                >
                  {a.title}
                </Button>
              ))}
            </div>
          )
        })}
      </div>
      <div className="relative grid" style={{ gridTemplateColumns: `56px repeat(${days}, 1fr)`, height: GRID_H }}>
        <div className="relative">
          {hours.map((h) => (
            <div key={h} className="absolute right-1 text-[11px] text-muted-foreground" style={{ top: (h - START_HOUR) * 60 * PX_PER_MIN - 7 }}>
              {h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`}
              {secondary && (
                <div className="text-[9px] text-muted-foreground/70">
                  {hm(fromLocalParts(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate(), h, 0, tz).toISOString(), secondary)}
                </div>
              )}
            </div>
          ))}
        </div>
        {cols.map((d, di) => {
          const dayIso = ymd(d.toISOString(), tz)
          const dayItems = items.filter((a) => !a.all_day && ymd(a.start_at, tz) === dayIso)
          return (
            <div
              key={d.toISOString()}
              data-col={di}
              className="relative border-l border-border"
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('[data-event]')) return
                const min = minutesAt(e, e.currentTarget)
                dragStart.current = { day: d, min, x: e.clientX, y: e.clientY }
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerUp={(e) => {
                const s = dragStart.current
                dragStart.current = null
                if (!s) return
                const endMin = minutesAt(e, e.currentTarget)
                const a = Math.min(s.min, endMin)
                const b = Math.max(s.min, endMin + (endMin === s.min ? 30 : 0))
                const startD = fromLocalParts(d.getFullYear(), d.getMonth() + 1, d.getDate(), Math.floor(a / 60), a % 60, tz)
                const endD = fromLocalParts(d.getFullYear(), d.getMonth() + 1, d.getDate(), Math.floor(b / 60), b % 60, tz)
                onDraft({ start: startD, end: endD, x: e.clientX, y: e.clientY })
              }}
            >
              {hours.map((h) => (
                <div key={h} className="absolute inset-x-0 border-t border-border/80" style={{ top: (h - START_HOUR) * 60 * PX_PER_MIN }} />
              ))}
              {hours.map((h) => (
                <div key={`${h}-half`} className="absolute inset-x-0 border-t border-border/40" style={{ top: (h - START_HOUR) * 60 * PX_PER_MIN + 30 * PX_PER_MIN }} />
              ))}
              {showNow && ymd(d.toISOString(), tz) === ymd(now.toISOString(), tz) && (
                <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: nowTop }}>
                  <span className="size-2 -ml-1 rounded-full bg-primary" />
                  <span className="h-px flex-1 bg-primary" />
                </div>
              )}
              {layout(dayItems, tz).map(({ a, col, cols }) => {
                const g = ghost && ghost.id === a.id ? ghost : null
                const startM = g ? g.startM : nowMinutes(new Date(a.start_at), tz)
                const endM = g ? g.endM : nowMinutes(new Date(a.end_at), tz)
                const top = (startM - START_HOUR * 60) * PX_PER_MIN
                const height = Math.max(18, (endM - startM) * PX_PER_MIN)
                const width = `calc((100% - 4px) / ${cols})`
                const left = `calc(2px + ((100% - 4px) / ${cols}) * ${col})`
                const color = a.calendar_color || a.type_color || 'var(--primary)'
                const shiftX = g ? (g.dayIdx - g.fromIdx) * g.colW : 0
                return (
                  <Button variant="custom"
                    key={a.id}
                    type="button"
                    data-event
                    onClick={() => {
                      if (Date.now() - lastDragEnd.current < 250) return
                      onSelect(a)
                    }}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return
                      e.stopPropagation()
                      const resize = Boolean((e.target as HTMLElement).closest('[data-resize]'))
                      const colEl = e.currentTarget.parentElement as HTMLElement
                      dragRef.current = {
                        id: a.id,
                        mode: resize ? 'resize' : 'move',
                        x0: e.clientX,
                        y0: e.clientY,
                        startM: nowMinutes(new Date(a.start_at), tz),
                        durM: Math.max(15, Math.round((new Date(a.end_at).getTime() - new Date(a.start_at).getTime()) / 60000)),
                        dayIdx: di,
                        colW: colEl.getBoundingClientRect().width,
                        active: false,
                      }
                      e.currentTarget.setPointerCapture(e.pointerId)
                    }}
                    onPointerMove={(e) => {
                      const s = dragRef.current
                      if (!s || s.id !== a.id) return
                      const dx = e.clientX - s.x0
                      const dy = e.clientY - s.y0
                      if (!s.active) {
                        if (Math.hypot(dx, dy) < 5) return
                        s.active = true
                      }
                      const dm = Math.round(dy / PX_PER_MIN / 15) * 15
                      let next: { id: string; dayIdx: number; startM: number; endM: number }
                      if (s.mode === 'resize') {
                        const dur = Math.max(15, Math.min(s.durM + dm, END_HOUR * 60 - s.startM))
                        next = { id: a.id, dayIdx: s.dayIdx, startM: s.startM, endM: s.startM + dur }
                      } else {
                        const ns = Math.max(START_HOUR * 60, Math.min(s.startM + dm, END_HOUR * 60 - Math.min(s.durM, 60)))
                        next = { id: a.id, dayIdx: colAt(e.clientX, e.clientY) ?? s.dayIdx, startM: ns, endM: ns + s.durM }
                      }
                      ghostRef.current = next
                      setGhostState({ ...next, fromIdx: s.dayIdx, colW: s.colW })
                    }}
                    onPointerCancel={() => {
                      dragRef.current = null
                      ghostRef.current = null
                      setGhostState(null)
                    }}
                    onPointerUp={(e) => {
                      const s = dragRef.current
                      dragRef.current = null
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
                      if (!s || s.id !== a.id || !s.active) return // a bare click: nothing changes
                      lastDragEnd.current = Date.now()
                      const g2 = ghostRef.current
                      ghostRef.current = null
                      const unchanged = !g2 || (g2.dayIdx === s.dayIdx && g2.startM === s.startM && g2.endM - g2.startM === s.durM)
                      if (unchanged) {
                        setGhostState(null)
                        return
                      }
                      let ns: Date
                      let ne: Date
                      if (s.mode === 'resize') {
                        ns = new Date(a.start_at)
                        ne = new Date(ns.getTime() + (g2.endM - g2.startM) * 60000)
                      } else {
                        const day = colDays[g2.dayIdx]
                        ns = fromLocalParts(day.getFullYear(), day.getMonth() + 1, day.getDate(), Math.floor(g2.startM / 60), g2.startM % 60, tz)
                        ne = new Date(ns.getTime() + s.durM * 60000)
                      }
                      void onMove(a, ns, ne).finally(() => setGhostState(null))
                    }}
                    className={cn(
                      'absolute overflow-hidden rounded-sm px-1.5 py-1 text-left text-xs leading-tight shadow-none transition-colors',
                      g ? 'z-[5] cursor-grabbing opacity-90 ring-2 ring-primary/50' : 'z-[1] cursor-grab',
                      selected?.id === a.id && 'ring-2 ring-primary/40',
                    )}
                    style={{ top, height, width, left, background: tint(color), boxShadow: `inset 2px 0 0 ${color}`, transform: shiftX ? `translateX(${shiftX}px)` : undefined, touchAction: 'none' }}
                  >
                    <div className="truncate font-medium text-foreground">{a.title}</div>
                    {height > 28 && <div className="truncate text-[10px] text-muted-foreground">{timeRange(a.start_at, a.end_at, tz)}</div>}
                    {rrLabel(a.rrule) && height > 42 && <div className="truncate text-[10px] text-primary">{rrLabel(a.rrule)}</div>}
                    <span data-resize aria-hidden className="absolute inset-x-0 bottom-0 h-2 cursor-s-resize" />
                  </Button>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function nowMinutes(d: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0)
  return h * 60 + m
}

function tint(color?: string | null) {
  if (!color) return 'var(--accent)'
  if (color.startsWith('#' ) && color.length === 7) return `${color}22`
  return 'var(--accent)'
}

function layout(items: Appointment[], tz: string) {
  const sorted = [...items].sort((a, b) => a.start_at.localeCompare(b.start_at))
  const placed: { a: Appointment; col: number; cols: number }[] = []
  const clusters: Appointment[][] = []
  for (const a of sorted) {
    const last = clusters[clusters.length - 1]
    if (!last || last.every((b) => b.end_at <= a.start_at)) clusters.push([a])
    else last.push(a)
  }
  for (const group of clusters) {
    const cols: Appointment[][] = []
    for (const a of group) {
      let i = cols.findIndex((c) => c.every((b) => b.end_at <= a.start_at))
      if (i < 0) {
        i = cols.length
        cols.push([])
      }
      cols[i].push(a)
    }
    const n = cols.length
    cols.forEach((col, i) => col.forEach((a) => placed.push({ a, col: i, cols: n })))
  }
  const _ = tz
  return placed
}

function MonthView({ tz, cursor, items, onSelect, onDay }: { tz: string; cursor: Date; items: Appointment[]; onSelect: (a: Appointment) => void; onDay: (d: Date) => void }) {
  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const first = new Date(year, month, 1)
  const start = new Date(first)
  start.setDate(1 - ((first.getDay() + 6) % 7))
  const cells = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return d
  })
  const today = ymd(new Date().toISOString(), tz)
  return (
    <div className="grid grid-cols-7 border-b border-l border-border">
      {DOW_SHORT.map((d) => (
        <div key={d} className="border-b border-r border-border bg-surface-raised px-2 py-2 text-meta font-medium text-muted-foreground">
          {d}
        </div>
      ))}
      {cells.map((d) => {
        const stamp = ymd(d.toISOString(), tz)
        const inMonth = d.getMonth() === month
        const dayItems = items.filter((a) => ymd(a.start_at, tz) === stamp)
        return (
          <div key={stamp} className={cn('min-h-[108px] border-b border-r border-border p-1.5', !inMonth && 'bg-surface-raised/40')}>
            <Button variant="custom" type="button" onClick={() => onDay(d)} className={cn('mb-1 grid size-7 place-items-center rounded-full text-sm', stamp === today && 'bg-primary text-primary-foreground', !inMonth && 'text-muted-foreground')}>
              {d.getDate()}
            </Button>
            <div className="flex flex-col gap-0.5">
              {dayItems.slice(0, 3).map((a) => (
                <Button variant="custom" key={a.id} type="button" onClick={() => onSelect(a)} className="truncate rounded-sm px-1 py-0.5 text-left text-[11px]" style={{ background: tint(a.calendar_color || a.type_color), boxShadow: `inset 2px 0 0 ${a.calendar_color || a.type_color || 'var(--primary)'}` }}>
                  {a.all_day ? a.title : `${hm(a.start_at, tz)} ${a.title}`}
                </Button>
              ))}
              {dayItems.length > 3 && <div className="px-1 text-[11px] text-muted-foreground">+{dayItems.length - 3} more</div>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function YearView({ tz, cursor, items, onMonth }: { tz: string; cursor: Date; items: Appointment[]; onMonth: (d: Date) => void }) {
  const year = cursor.getFullYear()
  const today = ymd(new Date().toISOString(), tz)
  return (
    <div className="grid gap-8 p-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {MON.map((name, month) => {
        const first = new Date(year, month, 1)
        const start = new Date(first)
        start.setDate(1 - ((first.getDay() + 6) % 7))
        const cells = Array.from({ length: 42 }, (_, i) => {
          const d = new Date(start)
          d.setDate(start.getDate() + i)
          return d
        })
        return (
          <Button variant="custom" key={name} type="button" onClick={() => onMonth(new Date(year, month, 1))} className="text-left">
            <div className="mb-2 text-sm font-medium">{name}</div>
            <div className="grid grid-cols-7 text-center text-[10px] text-muted-foreground">{DOW_SHORT.map((d) => <div key={d}>{d[0]}</div>)}</div>
            <div className="grid grid-cols-7 text-center text-[11px]">
              {cells.map((d, i) => {
                const stamp = ymd(d.toISOString(), tz)
                const inMonth = d.getMonth() === month
                const has = items.some((a) => ymd(a.start_at, tz) === stamp)
                return (
                  <div key={i} className={cn('mx-auto grid size-6 place-items-center rounded-full', stamp === today && 'bg-primary text-primary-foreground', has && stamp !== today && 'bg-accent', !inMonth && 'text-muted-foreground/40')}>
                    {d.getDate()}
                  </div>
                )
              })}
            </div>
          </Button>
        )
      })}
    </div>
  )
}

function AgendaView({ dense, tz, cursor, items, onSelect }: { dense: boolean; tz: string; cursor: Date; items: Appointment[]; onSelect: (a: Appointment) => void }) {
  const start = startOfWeek(cursor, tz)
  const days = Array.from({ length: dense ? 14 : 7 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return d
  })
  return (
    <div className="divide-y divide-border">
      {days.map((d) => {
        const stamp = ymd(d.toISOString(), tz)
        const dayItems = items.filter((a) => ymd(a.start_at, tz) === stamp).sort((a, b) => a.start_at.localeCompare(b.start_at))
        return (
          <section key={stamp} className="grid grid-cols-[140px_1fr] max-md:grid-cols-1">
            <h3 className="px-4 py-3 text-sm font-medium">{prettyDate(d.toISOString(), tz)}</h3>
            <div>
              {dayItems.length === 0 ? (
                <p className="px-4 py-3 text-sm text-muted-foreground">Nothing scheduled.</p>
              ) : (
                dayItems.map((a) => (
                  <Button variant="custom" key={a.id} type="button" onClick={() => onSelect(a)} className="flex w-full items-start gap-3 border-t border-border px-4 py-3 text-left first:border-t-0 hover:bg-muted/50">
                    <span className="mt-1 size-2.5 shrink-0 rounded-sm" style={{ background: a.calendar_color || a.type_color || 'var(--primary)' }} />
                    <span className="w-32 shrink-0 text-sm text-muted-foreground">{a.all_day ? 'All day' : timeRange(a.start_at, a.end_at, tz)}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{a.title}</span>
                      {a.location_value && <span className="block text-meta text-muted-foreground">{a.location_value}</span>}
                    </span>
                  </Button>
                ))
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/** "HH:mm" (24 h) of an instant on the calendar's clock, for <input type="time">. */
function hhmm(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return f.format(d)
}

function wall(date: string, time: string, tz: string): Date | null {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  if (![y, mo, d, h, mi].every(Number.isFinite)) return null
  return fromLocalParts(y, mo, d, h, mi, tz)
}

function QuickCreate({
  draft,
  tz,
  calendars,
  hosts,
  onClose,
  onCreate,
}: {
  draft: { start: Date; end: Date; x: number; y: number; allDay?: boolean }
  tz: string
  calendars: Calendar[]
  hosts: Host[]
  onClose: () => void
  onCreate: (body: Record<string, unknown>) => void
}) {
  const [title, setTitle] = useState('')
  const [allDay, setAllDay] = useState(Boolean(draft.allDay))
  const [rrule, setRrule] = useState('')
  const [calId, setCalId] = useState(calendars.find((c) => c.is_default)?.id || 'cal_mine')
  const [guests, setGuests] = useState('')
  // Date, start and end are fields too, prefilled from the grid selection (on the calendar's own clock).
  const [date, setDate] = useState(() => ymd(draft.start.toISOString(), tz))
  const [startT, setStartT] = useState(() => hhmm(draft.start, tz))
  const [endT, setEndT] = useState(() => hhmm(draft.end, tz))
  const [duration, setDuration] = useState(() => Math.max(5, Math.round((draft.end.getTime() - draft.start.getTime()) / 60000)))
  const [contact, setContact] = useState<{ id: string; label: string } | null>(null)
  const [notify, setNotify] = useState(true)
  // CA-11: the staff member who takes the event (the calendar service stores host_id on create; the page's
  // staff filter already reads it). Empty means "no one in particular".
  const [hostId, setHostId] = useState('')
  const [err, setErr] = useState<string | null>(null)
  // Start, end and duration stay in step: editing any one updates the others.
  const shiftT = (t: string, mins: number) => {
    const [h, m] = t.split(':').map(Number)
    if (!Number.isFinite(h) || !Number.isFinite(m)) return t
    const tot = Math.min(23 * 60 + 59, Math.max(0, h * 60 + m + mins))
    return `${String(Math.floor(tot / 60)).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`
  }
  const minsOf = (t: string) => {
    const [h, m] = t.split(':').map(Number)
    return h * 60 + m
  }
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [])
  const left = Math.min(draft.x, typeof window === 'undefined' ? draft.x : window.innerWidth - 360)
  const top = Math.min(draft.y, typeof window === 'undefined' ? draft.y : window.innerHeight - 600)
  return (
    // Same as Modal in cal-dialogs: close only on a click that lands on the
    // overlay itself. mousedown closed the dialog when a day was picked in the
    // native date-picker popup, losing the typed form.
    <div className="fixed inset-0 z-40" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div
        className="absolute w-[340px] rounded-[var(--radius-panel)] border border-border bg-background p-4 shadow-lg"
        style={{ left, top }}
        role="dialog"
        aria-label="New event"
      >
        <Input ref={ref} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add title" className="h-auto w-full rounded-none border-0 border-b border-border bg-transparent px-0 pb-2 text-section-title shadow-none outline-none focus-visible:ring-0 dark:bg-transparent" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(inputCls, 'w-auto flex-1')} />
          {allDay ? null : (
            <>
              <Input type="time" aria-label="Start time" value={startT} onChange={(e) => (setStartT(e.target.value), setEndT(shiftT(e.target.value, duration)))} className={cn(inputCls, 'w-auto')} />
              <span className="text-sm text-muted-foreground">to</span>
              <Input type="time" aria-label="End time" value={endT} onChange={(e) => {
                setEndT(e.target.value)
                const d = minsOf(e.target.value) - minsOf(startT)
                if (d > 0) setDuration(d)
              }} className={cn(inputCls, 'w-auto')} />
              <label className="flex w-full items-center gap-2 text-sm text-muted-foreground">
                Duration
                <Input
                  type="number"
                  min={5}
                  step={5}
                  aria-label="Duration in minutes"
                  value={duration}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    setDuration(v)
                    if (v >= 5) setEndT(shiftT(startT, v))
                  }}
                  className={cn(inputCls, 'w-24')}
                />
                minutes
              </label>
            </>
          )}
        </div>
        {err ? <p className="mt-2 text-sm text-destructive">{err}</p> : null}
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
          All day
        </label>
        <NativeSelect value={calId} onChange={(e) => setCalId(e.target.value)} className={cn(inputCls, 'mt-3')}>
          {calendars.filter((c) => c.kind !== 'agent').map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={rrule} onChange={(e) => setRrule(e.target.value)} className={cn(inputCls, 'mt-2')}>
          <option value="">Does not repeat</option>
          <option value="FREQ=DAILY">Daily</option>
          <option value="FREQ=WEEKLY">Weekly</option>
          <option value="FREQ=MONTHLY">Monthly</option>
          <option value="FREQ=YEARLY">Yearly</option>
          <option value="FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR">Every weekday</option>
        </NativeSelect>
        {hosts.length > 0 && (
          <NativeSelect aria-label="Staff" data-testid="new-event-staff" value={hostId} onChange={(e) => setHostId(e.target.value)} className={cn(inputCls, 'mt-2')}>
            <option value="">No staff member</option>
            {hosts.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </NativeSelect>
        )}
        <Input value={guests} onChange={(e) => setGuests(e.target.value)} placeholder="Guests (emails)" className={cn(inputCls, 'mt-2')} />
        <div className="mt-2">
          <ContactPicker value={contact} onChange={(c) => setContact(c ? { id: c.id, label: c.label } : null)} placeholder="Link a CRM contact" />
          {/* CA-13: the option is always visible so it can be found; it switches on once a contact is linked,
              because confirmations and reminders go to the linked contact. */}
          <label className={cn('mt-2 flex items-center gap-2 text-meta', contact ? 'text-muted-foreground' : 'text-muted-foreground/60')}>
            <input type="checkbox" data-testid="new-event-notify" checked={Boolean(contact) && notify} disabled={!contact} onChange={(e) => setNotify(e.target.checked)} />
            {contact ? 'Send them a confirmation and reminders' : 'Send a confirmation and reminders (link a contact first)'}
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              let start = wall(date, startT, tz)
              let end = wall(date, endT, tz)
              if (allDay) {
                start = wall(date, '00:00', tz)
                end = start && new Date(start.getTime() + Math.max(draft.end.getTime() - draft.start.getTime(), 86_400_000))
              }
              if (!start || !end) return setErr('Pick a date and times.')
              if (end <= start) return setErr('The end time must be after the start time.')
              onCreate({
                title: title.trim() || 'Event',
                start_at: iso(start),
                end_at: iso(end),
                all_day: allDay,
                rrule: rrule || null,
                calendar_id: calId,
                tz,
                ...(contact ? { contact_id: contact.id, notify } : {}),
                ...(hostId ? { host_id: hostId } : {}),
                guests: guests
                  .split(/[,;\s]+/)
                  .filter(Boolean)
                  .map((email) => ({ email })),
              })
            }}
          >
            Save
          </Button>
        </div>
      </div>
    </div>
  )
}

function Shortcuts({ onClose }: { onClose: () => void }) {
  const rows = [
    ['T', 'Today'],
    ['D / W / X / M', 'Day, week, 4 days, month'],
    ['A / S / Y', 'Agenda, schedule, year'],
    ['J or N / K or P', 'Next / previous'],
    ['C', 'Create event'],
    ['/', 'Search'],
    ['?', 'This list'],
    ['Esc', 'Close'],
  ]
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/20" onClick={onClose} role="dialog" aria-label="Keyboard shortcuts">
      <div className="w-[360px] rounded-[var(--radius-panel)] border border-border bg-background p-5 shadow-lg" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-section-title">Keyboard shortcuts</h2>
        <ul className="mt-3 divide-y divide-border">
          {rows.map(([k, l]) => (
            <li key={k} className="flex items-center justify-between py-2 text-sm">
              <span>{l}</span>
              <kbd className="rounded-[var(--radius-control)] border border-border bg-surface-raised px-1.5 py-0.5 text-meta">{k}</kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
