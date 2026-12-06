'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Check, Copy, ExternalLink, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cal, useCal } from '@/lib/calendar/client'
import type { BookingType, Schedule, Settings } from '@/lib/calendar/types'
import { cn } from '@/lib/utils'
import { CalFrame, inputCls } from './cal-frame'
import { ConfirmDialog } from './cal-dialogs'

export function BookingTypesPage() {
  const { data, error, loading, reload } = useCal<{ items: BookingType[] }>('booking-types', ['booking_type'])
  const archived = useCal<{ items: BookingType[] }>('booking-types?archived=1', ['booking_type'])
  const items = data?.items ?? []
  const archivedItems = archived.data?.items ?? []
  const router = useRouter()
  const [restoring, setRestoring] = useState<string | null>(null)
  async function add() {
    try {
      const t = await cal<BookingType>('booking-types', { method: 'POST', body: { title: 'New booking type', duration_min: 30, location_kind: 'google_meet' } })
      router.push(`/app/agent-lab/calendar/booking/${t.id}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create')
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
        <Button onClick={() => void add()}>
          <Plus className="size-4" />
          New type
        </Button>
      }
    >
      {error && <p className="text-sm text-destructive">{error}</p>}
      {loading && !data ? (
        <div className="divide-y divide-border border-y border-border">{[0, 1, 2].map((i) => <div key={i} className="skeleton-shimmer h-14" />)}</div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No booking types yet. Add one to publish a booking page.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {items.map((t) => (
            <li key={t.id}>
              <Link href={`/app/agent-lab/calendar/booking/${t.id}`} className="flex items-center gap-4 px-2 py-3.5 hover:bg-muted/50 max-md:min-h-11">
                <span className="size-2.5 rounded-sm" style={{ background: t.color }} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{t.title}</div>
                  <div className="text-meta text-muted-foreground">
                    {t.duration_min} min{t.price_cents ? ` · $${(t.price_cents / 100).toFixed(2).replace(/\.00$/, '')}` : ''} · {t.location_kind.replaceAll('_', ' ')} · /{t.slug}
                  </div>
                </div>
                <span className={cn('text-meta', t.active ? 'text-success' : 'text-muted-foreground')}>{t.active ? 'On' : 'Off'}</span>
              </Link>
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
    </CalFrame>
  )
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

export function BookingTypeEditor() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { data, error } = useCal<BookingType>(id ? `booking-types/${id}` : null, ['booking_type'])
  const schedules = useCal<{ items: Schedule[] }>('schedules', ['schedule'])
  const settings = useCal<Settings>('settings', ['settings'])
  const [t, setT] = useState<Partial<BookingType> | null>(null)
  const [price, setPrice] = useState('')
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
  }, [data])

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
          <Field label="Title"><input className={inputCls} value={t.title ?? ''} onChange={(e) => edit('title', e.target.value)} onBlur={() => flush('title')} /></Field>
          <Field label="Public address">
            <input className={inputCls} value={t.slug ?? ''} onChange={(e) => edit('slug', e.target.value, 'blur')} onBlur={() => flush('slug')} />
          </Field>
          <Field label="Description">
            <textarea className={cn(inputCls, 'h-auto py-2')} rows={3} value={t.description ?? ''} onChange={(e) => edit('description', e.target.value)} onBlur={() => flush('description')} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Duration (minutes)"><input {...num('duration_min', 30)} /></Field>
            <Field label="Price (USD, blank for free)">
              <input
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
            <Field label="Slot interval"><input {...num('slot_interval_min', 30)} /></Field>
            <Field label="Buffer before"><input {...num('buffer_before_min', 0)} /></Field>
            <Field label="Buffer after"><input {...num('buffer_after_min', 0)} /></Field>
            <Field label="Minimum notice (min)"><input {...num('min_notice_min', 120)} /></Field>
            <Field label="Days ahead"><input {...num('days_ahead', 60)} /></Field>
            <Field label="Max per day"><input {...num('max_per_day', null, true)} /></Field>
            <Field label="Location">
              <select className={inputCls} value={t.location_kind ?? 'phone'} onChange={(e) => edit('location_kind', e.target.value, 'now')}>
                <option value="phone">Phone</option>
                <option value="in_person">In person</option>
                <option value="google_meet">Google Meet</option>
                <option value="video_link">Video link</option>
                <option value="custom">Custom</option>
              </select>
            </Field>
          </div>
          <Field label="Schedule">
            <select className={inputCls} value={t.schedule_id ?? 'sc_default'} onChange={(e) => edit('schedule_id', e.target.value, 'now')}>
              {(schedules.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(t.requires_confirmation)} onChange={(e) => edit('requires_confirmation', e.target.checked, 'now')} /> Requires confirmation</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(t.bot_default)} onChange={(e) => edit('bot_default', e.target.checked, 'now')} /> Send the meeting bot by default</label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Cancel cutoff (minutes before)"><input {...num('cancel_min', null, true)} /></Field>
            <Field label="Reschedule cutoff (minutes before)"><input {...num('reschedule_min', null, true)} /></Field>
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
        <LivePreview slug={t.slug || ''} title={t.title || ''} duration={t.duration_min || 30} description={t.description || ''} priceCents={t.price_cents ?? null} accent={settings.data?.accent} />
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
  return (
    <div className="flex flex-col gap-3">
      <p className="text-section-title">Booking questions</p>
      {questions.map((q, i) => (
        <div key={i} className="grid gap-2 rounded-[var(--radius-control)] border border-border p-3 sm:grid-cols-[1fr_140px_auto]">
          <input className={inputCls} value={q.label} placeholder="Question" onChange={(e) => onChange(questions.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
          <select className={inputCls} value={q.type ?? 'text'} onChange={(e) => onChange(questions.map((x, j) => j === i ? { ...x, type: e.target.value as typeof q.type } : x))}>
            <option value="text">Short answer</option>
            <option value="textarea">Long answer</option>
            <option value="select">Dropdown</option>
            <option value="checkbox">Checkbox</option>
          </select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(q.required)} onChange={(e) => onChange(questions.map((x, j) => j === i ? { ...x, required: e.target.checked } : x))} /> Required</label>
        </div>
      ))}
      <button type="button" className="self-start text-sm text-primary" onClick={() => onChange([...questions, { label: 'Anything we should know?', type: 'text', required: false }])}>Add a question</button>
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
    await navigator.clipboard.writeText(text)
    setCopied(which)
    setTimeout(() => setCopied(null), 1500)
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-section-title">Share and embed</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => void copy('link', url)}>{copied === 'link' ? <Check className="size-4" /> : <Copy className="size-4" />} Copy link</Button>
        <Button variant="outline" size="sm" onClick={() => void copy('script', script)}>{copied === 'script' ? <Check className="size-4" /> : <Copy className="size-4" />} Copy embed</Button>
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary">Open page <ExternalLink className="size-3.5" /></a>
      </div>
      <pre className="overflow-x-auto rounded-[var(--radius-control)] border border-border bg-surface-raised p-3 text-xs">{script}</pre>
    </div>
  )
}

function LivePreview({ slug, title, duration, description, priceCents, accent }: { slug: string; title: string; duration: number; description: string; priceCents: number | null; accent?: string }) {
  return (
    <div className="lg:sticky lg:top-6">
      <p className="mb-3 text-meta font-medium uppercase tracking-wide text-muted-foreground">Live preview</p>
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-background">
        <div className="h-1.5 bg-brand-gradient" />
        <div className="p-6">
          <p className="text-meta text-muted-foreground">Transovo</p>
          <h3 className="mt-1 text-page-title tracking-tight">{title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{duration} minutes{priceCents ? ` · $${(priceCents / 100).toFixed(2).replace(/\.00$/, '')}` : ''}</p>
          {description && <p className="mt-3 text-sm">{description}</p>}
          <div className="mt-6 grid grid-cols-7 gap-1 text-center text-xs">
            {['S','M','T','W','T','F','S'].map((d, i) => <div key={i} className="text-muted-foreground">{d}</div>)}
            {Array.from({ length: 35 }, (_, i) => (
              <div key={i} className={cn('grid size-8 place-items-center rounded-full', i === 15 && 'bg-primary text-primary-foreground')}>{((i + 1) % 31) || 31}</div>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-1.5">
            {['9:00 AM', '9:30 AM', '10:00 AM'].map((t) => (
              <div key={t} className="rounded-[var(--radius-control)] border border-border px-3 py-2 text-sm">{t}</div>
            ))}
          </div>
          <p className="mt-4 text-meta text-muted-foreground">/{slug}</p>
        </div>
      </div>
    </div>
  )
}
