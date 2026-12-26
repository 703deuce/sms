'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Check, Copy, ExternalLink, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cal, useCal } from '@/lib/calendar/client'
import type { BookingPreview, BookingType, Host, Schedule, Settings } from '@/lib/calendar/types'
import { cn } from '@/lib/utils'
import { CalFrame, inputCls } from './cal-frame'
import { ConfirmDialog } from './cal-dialogs'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'

export function slugifyTitle(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function humanizeMinutes(min: number): string {
  if (min <= 0) return 'None'
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'}`
  if (min % 1440 === 0) { const d = min / 1440; return `${d} day${d === 1 ? '' : 's'}` }
  if (min % 60 === 0) { const h = min / 60; return `${h} hour${h === 1 ? '' : 's'}` }
  const h = Math.round(min / 60)
  return `${h} hour${h === 1 ? '' : 's'}`
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}

type NewKind = 'single' | 'group' | 'team'

export function BookingTypesPage() {
  const { data, error, loading, reload } = useCal<{ items: BookingType[] }>('booking-types', ['booking_type'])
  const archived = useCal<{ items: BookingType[] }>('booking-types?archived=1', ['booking_type'])
  const settings = useCal<Settings>('settings', ['settings'])
  const hostsList = useCal<{ items: Host[] }>('hosts?all=1', ['host'])
  const bizSlug = settings.data?.business_slug || 'transovo'
  const base = (settings.data?.public_base || `https://transovo.ai/book/${bizSlug}`).replace(/\/$/, '')
  const [baseCopied, setBaseCopied] = useState(false)
  const items = data?.items ?? []
  const archivedItems = archived.data?.items ?? []
  const router = useRouter()
  const [restoring, setRestoring] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('New booking type')
  const [newKind, setNewKind] = useState<NewKind>('single')
  const [creating, setCreating] = useState(false)
  // A new type is only created once the owner confirms a title — clicking "New type"
  // used to create a blank record immediately, which left blank types behind.
  async function add() {
    const title = newTitle.trim() || 'New booking type'
    setCreating(true)
    try {
      const body: Record<string, unknown> = { title, duration_min: 30, location_kind: 'google_meet' }
      if (newKind === 'group') body.seat_capacity = 10
      if (newKind === 'team') {
        body.team_mode = 'round_robin'
        body.team_host_ids = (hostsList.data?.items ?? []).filter((h) => h.active).map((h) => h.id)
      }
      const t = await cal<BookingType>('booking-types', { method: 'POST', body })
      setNewOpen(false)
      const focus = newKind === 'group' ? '?focus=group' : newKind === 'team' ? '?focus=team' : ''
      router.push(`/app/agent-lab/calendar/booking/${t.id}${focus}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create')
    } finally {
      setCreating(false)
    }
  }
  async function restore(t: BookingType) {
    setRestoring(t.id)
    try {
      await cal(`booking-types/${t.id}`, { method: 'PATCH', body: { archived: false, active: true } })
      toast.success(`Restored “${t.title}”`)
      reload()
      archived.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not restore')
    } finally {
      setRestoring(null)
    }
  }
  return (
    <CalFrame
      title="Booking types"
      subtitle="What people can book, with a live preview of the public page."
      actions={
        <Button onClick={() => { setNewTitle('New booking type'); setNewKind('single'); setNewOpen(true) }}>
          <Plus className="size-4" />
          New type
        </Button>
      }
    >
      <div className="mb-5 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Your booking page:</span>
        <span className="font-medium">{base}</span>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            if (await copyText(base)) {
              setBaseCopied(true)
              setTimeout(() => setBaseCopied(false), 1500)
            } else {
              toast.error('Could not copy — select the address and copy it yourself')
            }
          }}
        >
          {baseCopied ? <Check className="size-4" /> : <Copy className="size-4" />} {baseCopied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {loading && !data ? (
        <div className="divide-y divide-border border-y border-border">{[0, 1, 2].map((i) => <div key={i} className="skeleton-shimmer h-14" />)}</div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No booking types yet. Add one to publish a booking page.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {items.map((t) => (
            <li key={t.id} className="flex items-center gap-2 pr-2">
              <Link href={`/app/agent-lab/calendar/booking/${t.id}`} className="flex flex-1 items-center gap-4 px-2 py-3.5 hover:bg-muted/50 max-md:min-h-11">
                <span className="size-2.5 rounded-sm" style={{ background: t.color }} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{t.title}</div>
                  <div className="text-meta text-muted-foreground">
                    {t.duration_min} min{t.price_cents ? ` · $${(t.price_cents / 100).toFixed(2).replace(/\.00$/, '')}` : ''} · {t.location_kind.replaceAll('_', ' ')} · /{t.slug}
                    {t.deposit_kind && t.deposit_kind !== 'none' ? ` · deposit ${t.deposit_kind === 'fixed' ? `$${((t.deposit_value ?? 0) / 100).toFixed(2).replace(/\.00$/, '')}` : t.deposit_kind === 'percent' ? `${t.deposit_value ?? 0}%` : 'full price'}` : ''}
                    {t.seat_capacity ? ` · ${t.seat_capacity} seats` : ''}
                    {t.team_mode === 'round_robin' ? ' · round robin' : t.team_mode === 'pick' ? ' · booker picks the host' : ''}
                  </div>
                </div>
                <span className={cn('text-meta', t.active ? 'text-success' : 'text-muted-foreground')}>{t.active ? 'On' : 'Off'}</span>
              </Link>
              <RowActions url={`${base}/${t.slug}`} />
            </li>
          ))}
        </ul>
      )}
      {archivedItems.length > 0 && (
        <section className="mt-10">
          <h2 className="text-section-title">Archived</h2>
          <p className="mt-1 text-sm text-muted-foreground">Taken off the booking page. Appointments already booked are kept. Restore puts a type back on the list, set to Active.</p>
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {archivedItems.map((t) => (
              <li key={t.id} className="flex items-center gap-4 px-2 py-3.5">
                <span className="size-2.5 rounded-sm opacity-50" style={{ background: t.color }} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-muted-foreground">{t.title}</div>
                  <div className="text-meta text-muted-foreground">
                    {t.duration_min} min · {t.location_kind.replaceAll('_', ' ')} · /{t.slug}
                  </div>
                </div>
                <Button variant="outline" size="sm" disabled={restoring === t.id} onClick={() => void restore(t)}>
                  {restoring === t.id ? 'Restoring…' : 'Restore'}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {newOpen && (
        <ConfirmDialog
          title="New booking type"
          description="Give it a name first — nothing is created until you confirm."
          confirmLabel="Create booking type"
          cancelLabel="Cancel"
          busy={creating}
          onConfirm={() => void add()}
          onClose={() => setNewOpen(false)}
        >
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-meta font-medium text-muted-foreground">Title</span>
              <Input className={inputCls} value={newTitle} autoFocus onChange={(e) => setNewTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void add() }} />
              <span className="text-meta text-muted-foreground">Your address will be: {base}/{slugifyTitle(newTitle.trim() || 'new-booking-type')}</span>
            </label>
            <div className="flex flex-col gap-2" role="radiogroup" aria-label="How does this booking work?">
              {([
                { kind: 'single' as NewKind, head: 'Just me', line: 'one customer books time with one host. Good for: estimates, consultations, service calls.' },
                { kind: 'group' as NewKind, head: 'A class or group', line: 'several customers book the same time, up to a seat limit. Good for: classes, inspection days, group sessions.' },
                { kind: 'team' as NewKind, head: 'My team', line: "bookings are shared across team members, fairly or by the customer's pick. Good for: shops with more than one tech." },
              ]).map((o) => (
                <label key={o.kind} className={cn('flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border p-3 text-sm', newKind === o.kind ? 'border-primary bg-muted/50' : 'border-border')}>
                  <input type="radio" name="new-kind" className="mt-0.5" checked={newKind === o.kind} onChange={() => setNewKind(o.kind)} />
                  <span><span className="font-medium">{o.head}</span> — {o.line}</span>
                </label>
              ))}
            </div>
          </div>
        </ConfirmDialog>
      )}
    </CalFrame>
  )
}

function RowActions({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <span className="flex shrink-0 items-center gap-1">
      <Button
        variant="outline"
        size="sm"
        onClick={async () => {
          if (await copyText(url)) {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          } else {
            toast.error('Could not copy — open the page and copy the address yourself')
          }
        }}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? 'Copied' : 'Copy link'}
      </Button>
      <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2 text-sm text-primary">
        View page <ExternalLink className="size-3.5" />
      </a>
    </span>
  )
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

export function BookingTypeEditor() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { data, error } = useCal<BookingType>(id ? `booking-types/${id}` : null, ['booking_type'])
  const schedules = useCal<{ items: Schedule[] }>('schedules', ['schedule'])
  const hostsList = useCal<{ items: Host[] }>('hosts?all=1', ['host'])
  const settings = useCal<Settings>('settings', ['settings'])
  const [t, setT] = useState<Partial<BookingType> | null>(null)
  const [price, setPrice] = useState('')
  const [depDollars, setDepDollars] = useState('')
  const [depPct, setDepPct] = useState('')
  const [state, setState] = useState<SaveState>('idle')
  const [errMsg, setErrMsg] = useState('')
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const loadedFor = useRef<string | null>(null)
  // Autosave is per field: each edit sends only that field, debounced, one request at a time per field, and a
  // server reply never replaces text the user is still typing.
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const latest = useRef<Record<string, unknown>>({})
  const chain = useRef<Record<string, Promise<unknown>>>({})
  const inflight = useRef(0)
  const dirty = useRef<Set<string>>(new Set())
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!data || loadedFor.current === data.id) return
    loadedFor.current = data.id
    setT(data)
    setPrice(data.price_cents != null ? (data.price_cents / 100).toFixed(2).replace(/\.00$/, '') : '')
    setDepDollars(data.deposit_kind === 'fixed' && data.deposit_value ? (data.deposit_value / 100).toFixed(2).replace(/\.00$/, '') : '')
    setDepPct(data.deposit_kind === 'percent' && data.deposit_value ? String(data.deposit_value) : '')
  }, [data])

  const focusDone = useRef(false)
  useEffect(() => {
    if (!t || focusDone.current || typeof window === 'undefined') return
    const focus = new URLSearchParams(window.location.search).get('focus')
    if (focus !== 'group' && focus !== 'team') return
    focusDone.current = true
    const el = document.getElementById(focus === 'group' ? 'section-group' : 'section-team')
    if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
  }, [t])

  function send(field: string) {
    if (timers.current[field]) {
      clearTimeout(timers.current[field])
      delete timers.current[field]
    }
    if (!(field in latest.current)) return
    const value = latest.current[field]
    delete latest.current[field]
    inflight.current += 1
    setState('saving')
    chain.current[field] = (chain.current[field] ?? Promise.resolve()).then(async () => {
      try {
        const next = await cal<BookingType>(`booking-types/${id}`, { method: 'PATCH', body: { [field]: value } })
        if (field === 'slug' && next?.slug && !dirty.current.has('slug') && next.slug !== value) setT((cur) => (cur ? { ...cur, slug: next.slug } : cur))
        if (!(field in latest.current)) dirty.current.delete(field)
        inflight.current -= 1
        if (inflight.current === 0) {
          setState('saved')
          if (savedTimer.current) clearTimeout(savedTimer.current)
          savedTimer.current = setTimeout(() => setState((s) => (s === 'saved' ? 'idle' : s)), 2500)
        }
      } catch (e) {
        inflight.current -= 1
        setErrMsg(e instanceof Error ? e.message : 'Could not save')
        setState('error')
        toast.error(e instanceof Error ? e.message : 'Could not save')
      }
    })
  }
  function edit(field: string, value: unknown, mode: 'now' | 'debounce' | 'blur' = 'debounce') {
    setT((cur) => (cur ? { ...cur, [field]: value } : cur))
    latest.current[field] = value
    dirty.current.add(field)
    if (timers.current[field]) clearTimeout(timers.current[field])
    if (mode === 'now') send(field)
    else if (mode === 'debounce') timers.current[field] = setTimeout(() => send(field), 700)
  }
  const flush = (field: string) => {
    if (field in latest.current) send(field)
  }
  useEffect(
    () => () => {
      for (const f of Object.keys(latest.current)) send(f)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  async function archive() {
    setArchiving(true)
    try {
      await cal(`booking-types/${id}`, { method: 'DELETE' })
      toast.success('Booking type archived')
      router.push('/app/agent-lab/calendar/booking')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not archive')
      setArchiving(false)
    }
  }

  // Deposit kind and value must travel together (a percent is not a cent
  // amount), so these save with one PATCH instead of the per-field autosave.
  async function saveDeposit(kind: string, value: number) {
    setT((cur) => (cur ? { ...cur, deposit_kind: kind, deposit_value: value } : cur))
    try {
      await cal(`booking-types/${id}`, { method: 'PATCH', body: { deposit_kind: kind, deposit_value: value } })
      setState('saved')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the deposit')
      setState('error')
    }
  }
  // CA-42 (F-CA42): picking Round robin / Let the booker choose used to save the mode at once, before any member was
  // picked, and the service rejects team mode with no members (400). The mode is now held on the page until at least
  // one member is ticked, then mode and members are saved together.
  const [pendingMode, setPendingMode] = useState<string | null>(null)
  const shownMode = pendingMode ?? t?.team_mode ?? 'single'
  function chooseMode(mode: string) {
    const ids = t?.team_host_ids ?? []
    if (mode !== 'single' && ids.length === 0) { setPendingMode(mode); return }
    setPendingMode(null)
    void saveTeam(mode, ids)
  }
  function toggleMember(hostId: string, on: boolean) {
    const ids = t?.team_host_ids ?? []
    const next = on ? [...ids, hostId] : ids.filter((x) => x !== hostId)
    if (next.length === 0) {
      // Removing the last member would leave team mode with nobody; keep it on the page and ask for one.
      setT((cur) => (cur ? { ...cur, team_host_ids: next } : cur))
      setPendingMode(shownMode)
      return
    }
    setPendingMode(null)
    void saveTeam(shownMode, next)
  }
  async function saveTeam(mode: string, hostIds: string[]) {
    setT((cur) => (cur ? { ...cur, team_mode: mode, team_host_ids: hostIds } : cur))
    try {
      await cal(`booking-types/${id}`, { method: 'PATCH', body: { team_mode: mode, team_host_ids: hostIds } })
      setState('saved')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save team scheduling')
      setState('error')
    }
  }

  const slug = settings.data?.business_slug || 'transovo'
  const base = (settings.data?.public_base || `https://transovo.ai/book/${slug}`).replace(/\/$/, '')
  const publicUrl = `${base}/${t?.slug || ''}`
  const num = (field: string, fallback: number | null, nullable = false) => ({
    type: 'number' as const,
    className: inputCls,
    value: (t as Record<string, unknown> | null)?.[field] == null ? (fallback ?? '') : String((t as Record<string, unknown>)[field]),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => edit(field, e.target.value === '' ? (nullable ? null : 0) : Number(e.target.value)),
    onBlur: () => flush(field),
  })
  if (error) return <CalFrame title="Booking type"><p className="text-sm text-destructive">{error}</p></CalFrame>
  if (!t) return <CalFrame title="Booking type"><div className="skeleton-shimmer h-40 rounded-[var(--radius-panel)]" /></CalFrame>
  return (
    <CalFrame
      title={t.title || 'Booking type'}
      subtitle="Changes here are the same settings the agent can change with `cal`."
      actions={
        <div className="flex items-center gap-4">
          <span role="status" aria-live="polite" className={cn('min-w-20 text-right text-meta', state === 'error' ? 'text-destructive' : 'text-muted-foreground')} title={errMsg || undefined}>
            {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : state === 'error' ? 'Not saved' : ''}
          </span>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={Boolean(t.active)} onChange={(e) => edit('active', e.target.checked, 'now')} />
            Active
          </label>
        </div>
      }
    >
      <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-6">
          <Field label="Title"><Input className={inputCls} value={t.title ?? ''} onChange={(e) => edit('title', e.target.value)} onBlur={() => flush('title')} /></Field>
          <Field label="Public address">
            <Input className={inputCls} value={t.slug ?? ''} onChange={(e) => edit('slug', e.target.value, 'blur')} onBlur={() => flush('slug')} />
          </Field>
          <Field label="Description">
            <Textarea className={cn(inputCls, 'h-auto py-2')} rows={3} value={t.description ?? ''} onChange={(e) => edit('description', e.target.value)} onBlur={() => flush('description')} />
          </Field>
          <div className="flex flex-col divide-y divide-border border-y border-border">
            <RuleRow name="Duration" consequence="How long each appointment lasts." valueWords={`${t.duration_min || 30} minutes`}>
              <Input {...num('duration_min', 30)} />
            </RuleRow>
            <RuleRow name="Slot interval" consequence="How often start times are offered." valueWords={`Every ${t.slot_interval_min || 30} minutes`}>
              <Input {...num('slot_interval_min', 30)} />
            </RuleRow>
            <RuleRow name="Buffer before" consequence="Free time kept clear before each appointment." valueWords={humanizeMinutes(t.buffer_before_min ?? 0)}>
              <Input {...num('buffer_before_min', 0)} />
            </RuleRow>
            <RuleRow name="Buffer after" consequence="Free time kept clear after each appointment." valueWords={humanizeMinutes(t.buffer_after_min ?? 0)}>
              <Input {...num('buffer_after_min', 0)} />
            </RuleRow>
            <RuleRow name="Minimum notice" consequence={`Customers can't book within ${humanizeMinutes(t.min_notice_min ?? 120).toLowerCase()} of the start.`} valueWords={humanizeMinutes(t.min_notice_min ?? 120)}>
              <Input {...num('min_notice_min', 120)} />
            </RuleRow>
            <RuleRow name="Days ahead" consequence="How far ahead customers can book." valueWords={`${t.days_ahead ?? 60} days`}>
              <Input {...num('days_ahead', 60)} />
            </RuleRow>
            <RuleRow name="Max per day" consequence="The most bookings you'll take in one day." valueWords={t.max_per_day == null ? 'No limit' : `${t.max_per_day} bookings`}>
              <Input {...num('max_per_day', null, true)} />
            </RuleRow>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Price (USD, blank for free)">
              <Input
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                className={inputCls}
                value={price}
                placeholder="0.00"
                onChange={(e) => {
                  setPrice(e.target.value)
                  const n = parseFloat(e.target.value)
                  edit('price_cents', e.target.value.trim() === '' || !Number.isFinite(n) ? null : Math.max(0, Math.round(n * 100)))
                }}
                onBlur={() => flush('price_cents')}
              />
            </Field>
            <Field label="Location">
              <NativeSelect className={inputCls} value={t.location_kind ?? 'phone'} onChange={(e) => edit('location_kind', e.target.value, 'now')}>
                <option value="phone">Phone</option>
                <option value="in_person">In person</option>
                <option value="google_meet">Google Meet</option>
                <option value="video_link">Video link</option>
                <option value="custom">Custom</option>
              </NativeSelect>
            </Field>
          </div>
          <Field label="Schedule">
            <NativeSelect className={inputCls} value={t.schedule_id ?? 'sc_default'} onChange={(e) => edit('schedule_id', e.target.value, 'now')}>
              {(schedules.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Host">
            <NativeSelect className={inputCls} value={t.host_id ?? 'ht_owner'} onChange={(e) => edit('host_id', e.target.value, 'now')}>
              {(hostsList.data?.items ?? []).filter((h) => h.active).map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </NativeSelect>
          </Field>
          <div className="border-t border-border pt-5">
            <p className="text-section-title">Deposit at booking</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Collected when the booking is made, through your Stripe account. The calendar service works out the exact amount — a percentage is taken from the price above.
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field label="Deposit">
                <NativeSelect
                  className={inputCls}
                  value={t.deposit_kind ?? 'none'}
                  onChange={(e) => {
                    const kind = e.target.value
                    if (kind === 'fixed') void saveDeposit('fixed', depDollars ? Math.round(parseFloat(depDollars) * 100) || 0 : 2500)
                    else if (kind === 'percent') void saveDeposit('percent', depPct ? Number(depPct) || 25 : 25)
                    else void saveDeposit(kind, 0)
                  }}
                >
                  <option value="none">No deposit</option>
                  <option value="fixed">Fixed amount</option>
                  <option value="percent">Percent of the price</option>
                  <option value="full">Full price at booking</option>
                </NativeSelect>
              </Field>
              {t.deposit_kind === 'fixed' && (
                <Field label="Deposit amount (USD)">
                  <Input
                    type="number" min={0} step="0.01" inputMode="decimal" className={inputCls} value={depDollars} placeholder="25.00"
                    onChange={(e) => setDepDollars(e.target.value)}
                    onBlur={() => void saveDeposit('fixed', depDollars ? Math.max(0, Math.round(parseFloat(depDollars) * 100) || 0) : 0)}
                  />
                </Field>
              )}
              {t.deposit_kind === 'percent' && (
                <Field label="Deposit percent">
                  <Input
                    type="number" min={1} max={100} className={inputCls} value={depPct} placeholder="25"
                    onChange={(e) => setDepPct(e.target.value)}
                    onBlur={() => void saveDeposit('percent', Math.min(100, Math.max(1, Number(depPct) || 25)))}
                  />
                </Field>
              )}
            </div>
            {(t.deposit_kind === 'percent' || t.deposit_kind === 'full') && !t.price_cents && (
              <p className="mt-2 text-sm text-muted-foreground">Set a price above — a percentage or full-price deposit needs one.</p>
            )}
            {t.deposit_kind === 'percent' && t.price_cents ? (
              <p className="mt-2 text-sm text-muted-foreground">Due at booking: ${(((t.price_cents * (t.deposit_value ?? 0)) / 100) / 100).toFixed(2)} of the ${((t.price_cents ?? 0) / 100).toFixed(2)} price.</p>
            ) : null}
          </div>
          <div id="section-group" className="border-t border-border pt-5">
            <p className="text-section-title">Group / class</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Give the session a seat capacity and several people can book the same time. When every seat is taken, the time closes. Leave blank for one-to-one bookings.
            </p>
            <div className="mt-3 max-w-55">
              <Field label="Seats per session (blank = one-to-one)">
                <Input {...num('seat_capacity', null, true)} min={1} placeholder="e.g. 12" />
              </Field>
            </div>
          </div>
          <div id="section-team" className="border-t border-border pt-5">
            <p className="text-section-title">Who takes the booking</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Round robin shares bookings fairly across the team — each new booking goes to the member with the fewest bookings who is free at that time. Or let the booker pick their person.
            </p>
            <div className="mt-3">
              <Field label="Assignment">
                <NativeSelect
                  className={inputCls}
                  value={shownMode}
                  onChange={(e) => chooseMode(e.target.value)}
                >
                  <option value="single">Just the host</option>
                  <option value="round_robin">Round robin across the team</option>
                  <option value="pick">Let the booker choose</option>
                </NativeSelect>
              </Field>
            </div>
            {(shownMode === 'round_robin' || shownMode === 'pick') && (
              <div className="mt-3 flex flex-col gap-2">
                {pendingMode && <p className="text-sm text-warning-foreground" data-testid="team-pick-members">Tick at least one team member to turn this on. Nothing is saved until you do.</p>}
                {(hostsList.data?.items ?? []).filter((h) => h.active).map((h) => {
                  const on = (t.team_host_ids ?? []).includes(h.id)
                  return (
                    <label key={h.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => toggleMember(h.id, e.target.checked)}
                      />
                      {h.name}
                      {typeof h.assignments_count === 'number' && <span className="text-meta text-muted-foreground">· {h.assignments_count} assigned</span>}
                    </label>
                  )
                })}
                {(hostsList.data?.items ?? []).filter((h) => h.active).length === 0 && (
                  <p className="text-sm text-muted-foreground">No team members yet — add them with the agent (`cal hosts add`) or the API.</p>
                )}
              </div>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(t.requires_confirmation)} onChange={(e) => edit('requires_confirmation', e.target.checked, 'now')} /> Requires confirmation</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(t.bot_default)} onChange={(e) => edit('bot_default', e.target.checked, 'now')} /> Send the meeting bot by default</label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Cancel cutoff (minutes before)"><Input {...num('cancel_min', null, true)} /></Field>
            <Field label="Reschedule cutoff (minutes before)"><Input {...num('reschedule_min', null, true)} /></Field>
          </div>
          <QuestionsEditor questions={t.questions ?? []} onChange={(questions) => edit('questions', questions)} />
          <EmbedSnippet url={publicUrl} business={slug} slug={t.slug || ''} />
          <div className="border-t border-border pt-5">
            <p className="text-section-title">Archive</p>
            <p className="mt-1 text-sm text-muted-foreground">Takes this type off your booking page and the list. Existing appointments stay on the calendar.</p>
            <Button variant="outline" className="mt-3 text-destructive" onClick={() => setConfirmArchive(true)}>
              Archive booking type
            </Button>
          </div>
        </div>
        <LivePreview typeId={id} t={t} businessName={settings.data?.business_name || 'Your business'} logoUrl={settings.data?.logo_url} />
      </div>
      {confirmArchive && (
        <ConfirmDialog
          title="Archive this booking type?"
          description={`“${t.title ?? ''}” will no longer be bookable. Appointments already booked are kept.`}
          confirmLabel="Archive"
          cancelLabel="Keep it"
          destructive
          busy={archiving}
          onConfirm={() => void archive()}
          onClose={() => setConfirmArchive(false)}
        />
      )}
    </CalFrame>
  )
}


function QuestionsEditor({ questions, onChange }: { questions: { label: string; type?: 'text' | 'textarea' | 'select' | 'checkbox'; required?: boolean; options?: string[] }[]; onChange: (q: typeof questions) => void }) {
  // A new question starts as a local draft: it is only saved once it has a label
  // (on blur or Enter). Before this, "Add a question" auto-saved a default question
  // immediately, and clearing a label left an empty row persisted on the server.
  // Every row also has a remove button — there used to be no way to remove one.
  type Draft = { label: string; type: 'text' | 'textarea' | 'select' | 'checkbox'; required: boolean }
  const [draft, setDraft] = useState<Draft | null>(null)
  function commitDraft() {
    if (!draft) return
    if (draft.label.trim()) onChange([...questions, { ...draft, label: draft.label.trim() }])
    setDraft(null)
  }
  const removeAt = (i: number) => onChange(questions.filter((_, j) => j !== i))
  return (
    <div className="flex flex-col gap-3">
      <p className="text-section-title">Booking questions</p>
      {questions.map((q, i) => (
        <div key={i} className="grid gap-2 rounded-[var(--radius-control)] border border-border p-3 sm:grid-cols-[1fr_140px_auto_auto]">
          <Input
            className={inputCls}
            value={q.label}
            placeholder="Question"
            onChange={(e) => onChange(questions.map((x, j) => j === i ? { ...x, label: e.target.value } : x))}
            onBlur={() => { if (!q.label.trim()) removeAt(i) }}
          />
          <NativeSelect className={inputCls} value={q.type ?? 'text'} onChange={(e) => onChange(questions.map((x, j) => j === i ? { ...x, type: e.target.value as typeof q.type } : x))}>
            <option value="text">Short answer</option>
            <option value="textarea">Long answer</option>
            <option value="select">Dropdown</option>
            <option value="checkbox">Checkbox</option>
          </NativeSelect>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(q.required)} onChange={(e) => onChange(questions.map((x, j) => j === i ? { ...x, required: e.target.checked } : x))} /> Required</label>
          <Button variant="custom" type="button" aria-label="Remove question" title="Remove question" className="grid size-9 place-items-center self-center text-muted-foreground hover:text-destructive" onClick={() => removeAt(i)}>
            <X className="size-4" />
          </Button>
        </div>
      ))}
      {draft && (
        <div className="grid gap-2 rounded-[var(--radius-control)] border border-border p-3 sm:grid-cols-[1fr_140px_auto_auto]">
          <Input
            className={inputCls}
            value={draft.label}
            placeholder="Question"
            autoFocus
            onChange={(e) => setDraft({ ...draft, label: e.target.value })}
            onBlur={() => commitDraft()}
            onKeyDown={(e) => { if (e.key === 'Enter') commitDraft() }}
          />
          <NativeSelect className={inputCls} value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as Draft['type'] })}>
            <option value="text">Short answer</option>
            <option value="textarea">Long answer</option>
            <option value="select">Dropdown</option>
            <option value="checkbox">Checkbox</option>
          </NativeSelect>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.required} onChange={(e) => setDraft({ ...draft, required: e.target.checked })} /> Required</label>
          <Button variant="custom" type="button" aria-label="Discard question" title="Discard question" className="grid size-9 place-items-center self-center text-muted-foreground hover:text-destructive" onClick={() => setDraft(null)}>
            <X className="size-4" />
          </Button>
        </div>
      )}
      {!draft && <Button variant="custom" type="button" className="self-start text-sm text-primary" onClick={() => setDraft({ label: '', type: 'text', required: false })}>Add a question</Button>}
    </div>
  )
}

function RuleRow({ name, consequence, valueWords, children }: { name: string; consequence: string; valueWords: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="py-3.5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium">{name} <span className="font-normal text-muted-foreground">— {valueWords}</span></p>
          <p className="mt-0.5 text-sm text-muted-foreground">{consequence}</p>
        </div>
        <Button variant="custom" type="button" className="shrink-0 text-sm text-primary" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Done' : 'Edit'}
        </Button>
      </div>
      {open && <div className="mt-3 max-w-55">{children}</div>}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="text-meta font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

function EmbedSnippet({ url, business, slug }: { url: string; business: string; slug: string }) {
  const [copied, setCopied] = useState<'link' | 'script' | null>(null)
  const script = `<script src="https://transovo.ai/embed/book.js" data-transovo-book="${business}/${slug}" data-mode="inline"></script>`
  async function copy(which: 'link' | 'script', text: string) {
    // Clipboard access can be denied (e.g. embedded contexts) — without a
    // fallback the click did nothing at all and showed no feedback.
    let ok = false
    try {
      await navigator.clipboard.writeText(text)
      ok = true
    } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = text
        document.body.appendChild(ta)
        ta.select()
        ok = document.execCommand('copy')
        ta.remove()
      } catch {
        ok = false
      }
    }
    if (!ok) {
      toast.error('Could not copy — select the text below and copy it yourself')
      return
    }
    setCopied(which)
    toast.success(which === 'link' ? 'Booking link copied' : 'Embed code copied')
    setTimeout(() => setCopied(null), 1500)
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-section-title">Share and embed</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => void copy('link', url)}>{copied === 'link' ? <Check className="size-4" /> : <Copy className="size-4" />} {copied === 'link' ? 'Copied' : 'Copy link'}</Button>
        <Button variant="outline" size="sm" onClick={() => void copy('script', script)}>{copied === 'script' ? <Check className="size-4" /> : <Copy className="size-4" />} {copied === 'script' ? 'Copied' : 'Copy embed'}</Button>
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary">Open page <ExternalLink className="size-3.5" /></a>
      </div>
      <pre className="overflow-x-auto rounded-[var(--radius-control)] border border-border bg-surface-raised p-3 text-xs">{script}</pre>
    </div>
  )
}

function LivePreview({ typeId, t, businessName, logoUrl }: { typeId: string; t: Partial<BookingType>; businessName: string; logoUrl?: string }) {
  const [data, setData] = useState<BookingPreview | null>(null)
  const [fetching, setFetching] = useState(false)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const seq = useRef(0)
  const typeKey = JSON.stringify({
    title: t.title ?? '', slug: t.slug ?? '', duration_min: t.duration_min ?? 30, slot_interval_min: t.slot_interval_min ?? 30,
    buffer_before_min: t.buffer_before_min ?? 0, buffer_after_min: t.buffer_after_min ?? 0, min_notice_min: t.min_notice_min ?? 120,
    max_per_day: t.max_per_day ?? null, days_ahead: t.days_ahead ?? 60, schedule_id: t.schedule_id ?? null, host_id: t.host_id ?? null,
    seat_capacity: t.seat_capacity ?? null, team_mode: t.team_mode ?? 'single', team_host_ids: t.team_host_ids ?? [],
  })
  useEffect(() => {
    if (!typeId) return
    const parsed = JSON.parse(typeKey) as Record<string, unknown>
    const timer = setTimeout(() => {
      const n = ++seq.current
      setFetching(true)
      const now = new Date()
      const to = new Date(now.getTime() + 35 * 24 * 60 * 60 * 1000)
      cal<BookingPreview>('booking-types/preview', {
        method: 'POST',
        body: { type_id: typeId, type: parsed, from: now.toISOString(), to: to.toISOString() },
      })
        .then((d) => {
          if (n !== seq.current) return
          setData(d)
          setFailed(false)
          setSelected((cur) => (cur && d.days.some((day) => day.date === cur) ? cur : d.days.find((day) => day.bookable)?.date ?? d.days[0]?.date ?? null))
        })
        .catch(() => {
          if (n === seq.current) setFailed(true)
        })
        .finally(() => {
          if (n === seq.current) setFetching(false)
        })
    }, 800)
    return () => clearTimeout(timer)
  }, [typeId, typeKey])

  const tz = data?.tz ?? 'America/New_York'
  const days = data?.days ?? []
  const sel = days.find((d) => d.date === selected) ?? days.find((d) => d.bookable) ?? days[0]
  const todayStr = (() => {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date()) } catch { return '' }
  })()
  const firstWeekday = days.length ? (new Date(`${days[0].date}T12:00:00Z`).getUTCDay() + 6) % 7 : 0
  const monthLabel = days.length
    ? new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'long', year: 'numeric' }).format(new Date(`${days[0].date}T12:00:00Z`))
    : ''
  const slotFmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })
  return (
    <div className="lg:sticky lg:top-6">
      <p className="mb-3 text-meta font-medium uppercase tracking-wide text-muted-foreground">Preview — this is the page your customers book on.</p>
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-background">
        <div className="h-1.5 bg-brand-gradient" />
        <div className="p-6">
          {logoUrl ? <img src={logoUrl} alt={businessName} className="mb-2 h-9 w-auto object-contain" /> : null}
          <p className="text-meta text-muted-foreground">{businessName}</p>
          <h3 className="mt-1 text-page-title tracking-tight">{t.title || ''}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t.duration_min || 30} minutes{t.price_cents ? ` · $${(t.price_cents / 100).toFixed(2).replace(/\.00$/, '')}` : ''}</p>
          {t.description && <p className="mt-3 text-sm">{t.description}</p>}
          {fetching && <p className="mt-3 text-meta text-muted-foreground">Updating…</p>}
          {failed && <p className="mt-3 text-meta text-muted-foreground">{data ? 'Preview could not refresh — showing the last update.' : 'Preview is unavailable right now.'}</p>}
          {days.length > 0 && (
            <>
              <p className="mt-5 text-sm font-medium">{monthLabel}</p>
              <div className="mt-2 grid grid-cols-7 gap-1 text-center text-xs">
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <div key={i} className="text-muted-foreground">{d}</div>)}
                {Array.from({ length: firstWeekday }, (_, i) => <div key={`blank-${i}`} />)}
                {days.map((day) => {
                  const isPast = todayStr !== '' && day.date < todayStr
                  const isSel = sel?.date === day.date
                  return (
                    <Button variant="custom"
                      key={day.date}
                      type="button"
                      title={day.bookable ? undefined : day.reason ?? undefined}
                      onClick={() => setSelected(day.date)}
                      className={cn(
                        'grid size-8 place-items-center rounded-full',
                        isSel && 'bg-primary text-primary-foreground',
                        !day.bookable && !isSel && 'text-muted-foreground/50 line-through decoration-transparent',
                        isPast && 'opacity-40',
                      )}
                    >
                      {Number(day.date.slice(8, 10))}
                    </Button>
                  )
                })}
              </div>
              {sel && (
                <div className="mt-4">
                  {sel.bookable ? (
                    sel.slots.length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        {sel.slots.map((slot, i) => (
                          <div key={i} className="rounded-[var(--radius-control)] border border-border px-3 py-2 text-sm">
                            {slotFmt.format(new Date(slot.start))}
                            {slot.host_name ? <span className="text-muted-foreground"> · {slot.host_name}</span> : null}
                            {typeof slot.seats_remaining === 'number' ? <span className="text-muted-foreground"> · {slot.seats_remaining} seats left</span> : null}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No times left on this day.</p>
                    )
                  ) : (
                    <p className="text-sm text-muted-foreground">{sel.reason ?? 'Not available on this day.'}</p>
                  )}
                </div>
              )}
            </>
          )}
          {!days.length && !failed && <p className="mt-5 text-sm text-muted-foreground">Loading the live preview…</p>}
          <p className="mt-4 text-meta text-muted-foreground">/{t.slug || ''}</p>
        </div>
      </div>
    </div>
  )
}
