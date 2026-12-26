'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { inputCls } from './cal-frame'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type Branding = { business_name?: string; business_slug?: string; accent?: string; logo_url?: string; tz?: string }
type Question = { id?: string; label: string; type?: string; required?: boolean; options?: string[] }
type BookingType = {
  id: string
  slug: string
  title: string
  description?: string | null
  duration_min: number
  location_kind: string
  questions?: Question[]
  requires_confirmation?: boolean
  price_cents?: number | null
  deposit_kind?: string
  deposit_value?: number
  seat_capacity?: number | null
  team_mode?: string
}
type Slot = { start: string; end: string; host_id?: string; host_name?: string; hosts?: { id: string; name: string }[]; seats_remaining?: number | null }
type HostOption = { id: string; name: string }

async function bookApi<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const r = await fetch(`/api/book/${path.replace(/^\//, '')}`, {
    method: init?.method ?? 'GET',
    headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  })
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new Error((data && data.error) || `Request failed (${r.status})`)
  return data as T
}

function monthMatrix(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1))
  const start = (first.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const cells: (number | null)[] = [...Array(start).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)
  return cells
}

function ymd(d: Date) {
  return d.toISOString().slice(0, 10)
}

/** Today's date (YYYY-MM-DD) on the business clock, so "past" means past where the business is. */
function todayIn(tz: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

function monthOf(d: Date, tz: string) {
  const map: Record<string, string> = {}
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric' }).formatToParts(d)) {
    if (p.type !== 'literal') map[p.type] = p.value
  }
  return { y: Number(map.year), m: Number(map.month) - 1 }
}

function hm(iso: string, tz: string) {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
}

function pretty(iso: string, tz: string) {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(iso))
}

/** "Eastern Standard Time (EST)" for the page's zone, so guests always know which clock the times are on. */
function tzLabel(tz: string, at?: string) {
  const when = at ? new Date(at) : new Date()
  const part = (style: 'short' | 'long') =>
    new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: style }).formatToParts(when).find((p) => p.type === 'timeZoneName')?.value ?? tz
  const long = part('long')
  const short = part('short')
  return long === short ? long : `${long} (${short})`
}

export function PublicBookPage({ business, slug }: { business: string; slug: string }) {
  const params = useSearchParams()
  const embed = params.get('embed') === '1'
  const root = useRef<HTMLDivElement>(null)
  const [info, setInfo] = useState<{ type: BookingType; branding: Branding; hosts?: HostOption[]; deposit_due_cents?: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cursor, setCursor] = useState(() => monthOf(new Date(), 'America/New_York'))
  const [day, setDay] = useState<string | null>(null)
  const [slots, setSlots] = useState<Slot[]>([])
  const [slot, setSlot] = useState<Slot | null>(null)
  const [hostId, setHostId] = useState<string>('')
  const [seats, setSeats] = useState(1)
  const [form, setForm] = useState({ name: '', email: '', phone: '' })
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [done, setDone] = useState<{ title: string; start_at: string; tz: string; meet_url?: string | null; manage_token?: string; status?: string; payment_status?: string; deposit_due_cents?: number | null; checkout_url?: string | null } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    bookApi<{ type: BookingType; branding: Branding; hosts?: HostOption[]; deposit_due_cents?: number }>(`public/${business}/${slug}`)
      .then(setInfo)
      .catch((e) => setError(e instanceof Error ? e.message : 'This booking page is not available'))
  }, [business, slug])

  const tz = info?.branding.tz || 'America/New_York'
  useEffect(() => {
    if (!info) return
    setCursor(monthOf(new Date(), info.branding.tz || 'America/New_York'))
  }, [info])
  const loadSlots = useCallback(async (date: string) => {
    const from = `${date}T00:00:00.000Z`
    const to = new Date(`${date}T00:00:00.000Z`)
    to.setUTCDate(to.getUTCDate() + 1)
    const hostQ = hostId ? `&host_id=${encodeURIComponent(hostId)}` : ''
    const r = await bookApi<{ items: Slot[]; tz: string }>(`public/${business}/${slug}/slots?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to.toISOString())}${hostQ}`)
    setSlots(r.items ?? [])
  }, [business, slug, hostId])

  useEffect(() => {
    if (day) void loadSlots(day).catch((e) => setError(e instanceof Error ? e.message : 'Could not load times'))
  }, [day, loadSlots])

  useEffect(() => {
    if (!embed) return
    const post = () => {
      const h = root.current?.scrollHeight ?? document.body.scrollHeight
      window.parent?.postMessage({ type: 'transovo:book:height', height: h }, '*')
    }
    post()
    const ro = new ResizeObserver(post)
    if (root.current) ro.observe(root.current)
    return () => ro.disconnect()
  }, [embed, info, slot, done, slots, day])

  const cells = useMemo(() => monthMatrix(cursor.y, cursor.m), [cursor])
  const title = new Date(Date.UTC(cursor.y, cursor.m, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const accent = info?.branding.accent

  async function submit() {
    if (!slot) return
    setBusy(true)
    setError(null)
    try {
      const booked = await bookApi<typeof done & { id: string }>(`public/${business}/${slug}/book`, {
        method: 'POST',
        body: {
          name: form.name, email: form.email, phone: form.phone, start_at: slot.start, answers,
          // Only pick-mode sends a host: round-robin types let the service
          // assign (and advance the rotation) itself.
          ...(info?.type.team_mode === 'pick' && hostId ? { host_id: hostId } : {}),
          ...(info?.type.seat_capacity ? { seats } : {}),
        },
      })
      setDone(booked)
      if (embed) window.parent?.postMessage({ type: 'transovo:book:booked', appointment: { start_at: booked.start_at, status: booked.status } }, '*')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not book that time')
    } finally {
      setBusy(false)
    }
  }

  if (error && !info) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
    )
  }
  if (!info) {
    return <div className="mx-auto max-w-3xl p-8"><div className="skeleton-shimmer h-72 rounded-[var(--radius-card)]" /></div>
  }

  const t = info.type
  const b = info.branding

  return (
    <div ref={root} className={cn('min-h-full bg-background text-foreground', !embed && 'min-h-svh')}>
      {!embed && <div className="h-1.5 bg-brand-gradient" />}
      <div className={cn('mx-auto grid max-w-5xl gap-8 px-6 py-10 lg:grid-cols-[280px_1fr]', embed && 'py-6')}>
        <aside>
          {b.logo_url && <img src={b.logo_url} alt="" className="mb-4 h-10 w-auto" />}
          <p className="text-meta text-muted-foreground">{b.business_name || 'Transovo'}</p>
          <h1 className="mt-1 text-page-title tracking-tight">{t.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t.duration_min} minutes · {t.location_kind.replaceAll('_', ' ')}
            {t.price_cents ? ` · $${(t.price_cents / 100).toFixed(2).replace(/\.00$/, '')}` : ''}
            {t.seat_capacity ? ` · class of ${t.seat_capacity}` : ''}
          </p>
          {info.deposit_due_cents ? (
            <p className="mt-2 text-sm">
              A deposit of <span className="font-medium">${(info.deposit_due_cents / 100).toFixed(2)}</span> is due when you book — you will get a secure payment link with your confirmation.
            </p>
          ) : null}
          {t.description && <p className="mt-4 text-sm leading-relaxed">{t.description}</p>}
          <p className="mt-4 text-meta text-muted-foreground">All times are in {tzLabel(tz)}.</p>
        </aside>
        <div>
          {done ? (
            <div className="rounded-[var(--radius-card)] border border-border p-8">
              <p className="text-section-title">{done.status === 'pending' ? 'Requested' : 'Booked'}</p>
              <h2 className="mt-2 text-page-title tracking-tight">{done.title}</h2>
              <p className="mt-2 text-sm">{pretty(done.start_at, done.tz || tz)} · {hm(done.start_at, done.tz || tz)} {tzLabel(done.tz || tz, done.start_at).replace(/^.*\((.*)\)$/, '$1')}</p>
              <p className="mt-3 text-sm text-muted-foreground">
                {done.status === 'pending' ? 'We will text' : 'A confirmation is on its way by text'}
                {form.email ? ' and email' : ''}. You will get a reminder before your appointment too.
              </p>
              {done.meet_url && <a className="mt-3 inline-block text-sm text-primary" href={done.meet_url}>Join video call</a>}
              {done.status === 'pending' && <p className="mt-3 text-sm text-muted-foreground">This time needs confirmation. You will hear from us shortly.</p>}
              {done.payment_status === 'deposit_pending' && done.checkout_url && (
                <div className="mt-4 rounded-[var(--radius-control)] border border-border bg-surface-raised px-4 py-3">
                  <p className="text-sm font-medium">Deposit due: ${((done.deposit_due_cents ?? 0) / 100).toFixed(2)}</p>
                  <p className="mt-1 text-sm text-muted-foreground">Pay the deposit to complete your booking — the same link is in your confirmation.</p>
                  <a className="mt-3 inline-block rounded-[var(--radius-control)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" href={done.checkout_url}>
                    Pay deposit
                  </a>
                </div>
              )}
              {done.manage_token && (
                <a className="mt-4 inline-block text-sm text-primary" href={`/book/manage/${done.manage_token}`}>
                  Manage this booking
                </a>
              )}
            </div>
          ) : slot ? (
            <form
              className="flex max-w-md flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault()
                void submit()
              }}
            >
              <Button variant="custom" type="button" className="self-start text-sm text-primary" onClick={() => setSlot(null)}>
                ← {pretty(slot.start, tz)} · {hm(slot.start, tz)} {tzLabel(tz, slot.start).replace(/^.*\((.*)\)$/, '$1')}
              </Button>
              {t.team_mode === 'pick' && (
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="text-meta font-medium text-muted-foreground">Who would you like to book with?</span>
                  <NativeSelect required className={inputCls} value={hostId} onChange={(e) => setHostId(e.target.value)}>
                    <option value="">Choose…</option>
                    {(slot.hosts ?? info.hosts ?? []).map((h) => (
                      <option key={h.id} value={h.id}>{h.name}</option>
                    ))}
                  </NativeSelect>
                </label>
              )}
              {t.team_mode === 'round_robin' && slot.host_name && (
                <p className="text-sm text-muted-foreground">You will be booked with {slot.host_name}.</p>
              )}
              {t.seat_capacity ? (
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="text-meta font-medium text-muted-foreground">Seats</span>
                  <Input
                    type="number" min={1} max={slot.seats_remaining ?? t.seat_capacity} className={inputCls} value={seats}
                    onChange={(e) => setSeats(Math.max(1, Math.min(slot.seats_remaining ?? t.seat_capacity ?? 1, Number(e.target.value) || 1)))}
                  />
                  {slot.seats_remaining != null && <span className="text-meta text-muted-foreground">{slot.seats_remaining} of {t.seat_capacity} seats left at this time</span>}
                </label>
              ) : null}
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-meta font-medium text-muted-foreground">Name</span>
                <Input required className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-meta font-medium text-muted-foreground">Phone</span>
                <Input required type="tel" className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-meta font-medium text-muted-foreground">Email</span>
                <Input type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </label>
              {(t.questions ?? []).map((q, i) => {
                const key = q.id || q.label
                return (
                  <label key={i} className="flex flex-col gap-1.5 text-sm">
                    <span className="text-meta font-medium text-muted-foreground">{q.label}{q.required ? ' *' : ''}</span>
                    {q.type === 'textarea' ? (
                      <Textarea required={q.required} className={cn(inputCls, 'h-auto py-2')} rows={3} value={answers[key] ?? ''} onChange={(e) => setAnswers({ ...answers, [key]: e.target.value })} />
                    ) : q.type === 'select' ? (
                      <NativeSelect required={q.required} className={inputCls} value={answers[key] ?? ''} onChange={(e) => setAnswers({ ...answers, [key]: e.target.value })}>
                        <option value="">Select</option>
                        {(q.options ?? []).map((o) => <option key={o}>{o}</option>)}
                      </NativeSelect>
                    ) : q.type === 'checkbox' ? (
                      <input type="checkbox" checked={answers[key] === 'yes'} onChange={(e) => setAnswers({ ...answers, [key]: e.target.checked ? 'yes' : 'no' })} />
                    ) : (
                      <Input required={q.required} className={inputCls} value={answers[key] ?? ''} onChange={(e) => setAnswers({ ...answers, [key]: e.target.value })} />
                    )}
                  </label>
                )
              })}
              {error && <p className="text-sm text-destructive">{error}</p>}
              <p className="text-meta text-muted-foreground">
                Times are in {tzLabel(tz, slot.start)}. After you book, we text you a confirmation{form.email ? ' and email you one' : ''}, then send a reminder before the appointment.
              </p>
              <Button type="submit" disabled={busy} style={accent ? { background: accent } : undefined}>
                {busy ? 'Booking…' : t.requires_confirmation ? 'Request time' : 'Confirm booking'}
              </Button>
            </form>
          ) : (
            <div className="grid gap-8 md:grid-cols-[1fr_200px]">
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-section-title">{title}</h2>
                  <div className="flex gap-1">
                    <Button variant="custom" type="button" className="grid size-9 place-items-center rounded-[var(--radius-control)] hover:bg-muted" onClick={() => setCursor((c) => c.m === 0 ? { y: c.y - 1, m: 11 } : { y: c.y, m: c.m - 1 })} aria-label="Previous month">‹</Button>
                    <Button variant="custom" type="button" className="grid size-9 place-items-center rounded-[var(--radius-control)] hover:bg-muted" onClick={() => setCursor((c) => c.m === 11 ? { y: c.y + 1, m: 0 } : { y: c.y, m: c.m + 1 })} aria-label="Next month">›</Button>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
                  {['M','T','W','T','F','S','S'].map((d, i) => <div key={i} className="py-1">{d}</div>)}
                  {cells.map((n, i) => {
                    const date = n ? ymd(new Date(Date.UTC(cursor.y, cursor.m, n))) : ''
                    const on = day === date
                    // U38-03: days before today (business clock) cannot be booked, so they are not clickable.
                    const past = !!n && date < todayIn(tz)
                    return (
                      <Button variant="custom"
                        key={i}
                        type="button"
                        disabled={!n || past}
                        aria-disabled={past || undefined}
                        onClick={() => n && !past && (setDay(date), setSlot(null))}
                        className={cn('grid size-10 place-items-center rounded-full text-sm', n && !past && 'hover:bg-muted', past && 'cursor-not-allowed text-muted-foreground/40', on && 'bg-primary text-primary-foreground')}
                        style={on && accent ? { background: accent, color: '#fff' } : undefined}
                      >
                        {n ?? ''}
                      </Button>
                    )
                  })}
                </div>
              </div>
              <div>
                <h2 className="text-section-title">{day ? pretty(`${day}T12:00:00Z`, tz) : 'Pick a day'}</h2>
                <div className="mt-3 flex flex-col gap-1.5">
                  {!day && <p className="text-sm text-muted-foreground">Choose a day to see open times.</p>}
                  {day && slots.length === 0 && <p className="text-sm text-muted-foreground">No times on this day.</p>}
                  {slots.map((s) => (
                    <Button variant="custom"
                      key={s.start}
                      type="button"
                      onClick={() => { setSlot(s); setSeats(1); if (t.team_mode === 'pick') setHostId(s.hosts?.[0]?.id ?? '') }}
                      className="rounded-[var(--radius-control)] border border-border px-3 py-2.5 text-left text-sm hover:border-primary max-md:min-h-11"
                    >
                      {hm(s.start, tz)}
                      {s.seats_remaining != null && <span className="block text-meta text-muted-foreground">{s.seats_remaining} {s.seats_remaining === 1 ? 'seat' : 'seats'} left</span>}
                      {t.team_mode === 'round_robin' && s.host_name && <span className="block text-meta text-muted-foreground">with {s.host_name}</span>}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function ManageBookingPage({ token }: { token: string }) {
  const [info, setInfo] = useState<{
    title: string; start_at: string; end_at: string; tz: string; status: string; meet_url?: string | null
    type_title?: string; branding?: Branding; type?: BookingType; duration_min?: number
    payment_status?: string; deposit_due_cents?: number | null; deposit_paid_cents?: number; checkout_url?: string | null; seats_booked?: number
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<'view' | 'reschedule'>('view')
  const [confirm, setConfirm] = useState<{ kind: 'cancel' } | { kind: 'reschedule'; at: string } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [day, setDay] = useState<string | null>(null)
  const [slots, setSlots] = useState<Slot[]>([])
  const [busy, setBusy] = useState(false)
  const business = info?.branding?.business_slug || 'transovo'
  const slug = info?.type?.slug

  useEffect(() => {
    bookApi<typeof info>(`public/manage/${token}`).then(setInfo).catch((e) => setError(e instanceof Error ? e.message : 'This link is not valid'))
  }, [token])

  useEffect(() => {
    if (!day || !slug) return
    const from = `${day}T00:00:00.000Z`
    const to = new Date(`${day}T00:00:00.000Z`)
    to.setUTCDate(to.getUTCDate() + 1)
    bookApi<{ items: Slot[] }>(`public/${business}/${slug}/slots?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to.toISOString())}`)
      .then((r) => setSlots(r.items ?? []))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load times'))
  }, [day, slug, business])

  async function act(action: 'cancel' | 'reschedule', at?: string) {
    setBusy(true)
    setError(null)
    try {
      const next = await bookApi<typeof info>(`public/manage/${token}`, { method: 'POST', body: { action, at } })
      setInfo(next)
      setMode('view')
      setConfirm(null)
      setNotice(action === 'cancel' ? 'Your booking is canceled. We sent you a confirmation by text and email.' : 'Your booking moved to the new time. We sent you a confirmation by text and email.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update this booking')
    } finally {
      setBusy(false)
    }
  }

  if (error && !info) return <div className="mx-auto max-w-lg px-6 py-16 text-center text-sm text-muted-foreground">{error}</div>
  if (!info) return <div className="mx-auto max-w-lg p-8"><div className="skeleton-shimmer h-40 rounded-[var(--radius-card)]" /></div>
  const tz = info.tz || 'America/New_York'
  const canceled = info.status === 'canceled'
  // U39-02: a booking whose time has passed cannot be moved or canceled any more.
  const past = new Date(info.start_at).getTime() < Date.now()
  return (
    <div className="min-h-svh bg-background text-foreground">
      <div className="h-1.5 bg-brand-gradient" />
      <div className="mx-auto max-w-lg px-6 py-12">
        <p className="text-meta text-muted-foreground">{info.branding?.business_name || 'Transovo'}</p>
        <h1 className="mt-1 text-page-title tracking-tight">{info.title}</h1>
        <p className="mt-2 text-sm">{canceled ? 'Canceled' : `${pretty(info.start_at, tz)} · ${hm(info.start_at, tz)}`}</p>
        {!canceled && <p className="mt-1 text-meta text-muted-foreground">Times are in {tzLabel(tz, info.start_at)}.</p>}
        {notice && <p role="status" className="mt-4 rounded-[var(--radius-control)] border border-border bg-surface-raised px-3 py-2 text-sm">{notice}</p>}
        {!canceled && info.payment_status === 'deposit_pending' && info.checkout_url && (
          <div className="mt-4 rounded-[var(--radius-control)] border border-border bg-surface-raised px-3 py-2 text-sm">
            <p className="font-medium">Deposit due: ${((info.deposit_due_cents ?? 0) / 100).toFixed(2)}</p>
            <a className="mt-1 inline-block text-primary" href={info.checkout_url}>Pay the deposit</a>
          </div>
        )}
        {!canceled && (info.payment_status === 'deposit_paid' || info.payment_status === 'paid') && (
          <p className="mt-4 text-sm text-muted-foreground">Deposit paid: ${((info.deposit_paid_cents ?? info.deposit_due_cents ?? 0) / 100).toFixed(2)}. Thank you.</p>
        )}
        {info.meet_url && !canceled && <a className="mt-3 inline-block text-sm text-primary" href={info.meet_url}>Join video call</a>}
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
        {!canceled && !past && confirm && (
          <div role="alertdialog" aria-label="Confirm" className="mt-8 rounded-[var(--radius-panel)] border border-border p-4">
            <p className="text-sm font-medium">
              {confirm.kind === 'cancel' ? 'Cancel this booking?' : `Move this booking to ${pretty(confirm.at, tz)} at ${hm(confirm.at, tz)}?`}
            </p>
            <p className="mt-1 text-meta text-muted-foreground">
              {confirm.kind === 'cancel'
                ? `${pretty(info.start_at, tz)} · ${hm(info.start_at, tz)} will be released. We will send you a confirmation.`
                : `Times are in ${tzLabel(tz, confirm.at)}. We will send you a confirmation.`}
            </p>
            <div className="mt-4 flex gap-2">
              <Button disabled={busy} onClick={() => void act(confirm.kind, confirm.kind === 'reschedule' ? confirm.at : undefined)}>
                {busy ? 'Working…' : confirm.kind === 'cancel' ? 'Yes, cancel booking' : 'Confirm new time'}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>
                {confirm.kind === 'cancel' ? 'Keep my booking' : 'Choose another time'}
              </Button>
            </div>
          </div>
        )}
        {!canceled && past && <p className="mt-8 text-sm text-muted-foreground" data-testid="booking-passed">This appointment has passed, so it can no longer be rescheduled or canceled here. To book again, contact {info.branding?.business_name || 'the business'}.</p>}
        {!canceled && !past && !confirm && mode === 'view' && (
          <div className="mt-8 flex gap-2">
            <Button variant="outline" disabled={busy} onClick={() => (setNotice(null), setMode('reschedule'))}>Reschedule</Button>
            <Button variant="outline" disabled={busy} onClick={() => (setNotice(null), setConfirm({ kind: 'cancel' }))}>Cancel</Button>
          </div>
        )}
        {!canceled && !past && !confirm && mode === 'reschedule' && (
          <div className="mt-8 flex flex-col gap-3">
            <Button variant="custom" type="button" className="self-start text-sm text-primary" onClick={() => setMode('view')}>← Back</Button>
            <Input type="date" className={inputCls} min={todayIn(tz)} onChange={(e) => setDay(e.target.value)} />
            {slots.map((s) => (
              <Button variant="custom" key={s.start} type="button" disabled={busy} onClick={() => setConfirm({ kind: 'reschedule', at: s.start })} className="rounded-[var(--radius-control)] border border-border px-3 py-2.5 text-left text-sm hover:border-primary">
                {hm(s.start, tz)}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
