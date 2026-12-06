'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Check, Copy, ExternalLink, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cal, useCal } from '@/lib/calendar/client'
import type { BookingType, Schedule, Settings } from '@/lib/calendar/types'
import { cn } from '@/lib/utils'
import { CalFrame, inputCls } from './cal-frame'

export function BookingTypesPage() {
  const { data, error, loading, reload } = useCal<{ items: BookingType[] }>('booking-types', ['booking_type'])
  const items = data?.items ?? []
  const router = useRouter()
  async function add() {
    try {
      const t = await cal<BookingType>('booking-types', { method: 'POST', body: { title: 'New booking type', duration_min: 30, location_kind: 'google_meet' } })
      router.push(`/app/agent-lab/calendar/booking/${t.id}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create')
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
                    {t.duration_min} min · {t.location_kind.replaceAll('_', ' ')} · /{t.slug}
                  </div>
                </div>
                <span className={cn('text-meta', t.active ? 'text-success' : 'text-muted-foreground')}>{t.active ? 'On' : 'Off'}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </CalFrame>
  )
}

export function BookingTypeEditor() {
  const { id } = useParams<{ id: string }>()
  const { data, error, reload } = useCal<BookingType>(id ? `booking-types/${id}` : null, ['booking_type'])
  const schedules = useCal<{ items: Schedule[] }>('schedules', ['schedule'])
  const settings = useCal<Settings>('settings', ['settings'])
  const [t, setT] = useState<Partial<BookingType> | null>(null)
  useEffect(() => {
    if (data) setT(data)
  }, [data])
  async function save(patch: Partial<BookingType> = {}) {
    if (!id) return
    try {
      const next = { ...t, ...patch }
      setT(next)
      await cal(`booking-types/${id}`, { method: 'PATCH', body: next })
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  const slug = settings.data?.business_slug || 'transovo'
  const publicUrl = settings.data?.sites_base ? `${settings.data.sites_base}/book/${t?.slug || ''}` : `https://transovo.ai/book/${slug}/${t?.slug || ''}`
  if (error) return <CalFrame title="Booking type"><p className="text-sm text-destructive">{error}</p></CalFrame>
  if (!t) return <CalFrame title="Booking type"><div className="skeleton-shimmer h-40 rounded-[var(--radius-panel)]" /></CalFrame>
  return (
    <CalFrame
      title={t.title || 'Booking type'}
      subtitle="Changes here are the same settings the agent can change with `cal`."
      actions={
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={Boolean(t.active)} onChange={(e) => void save({ active: e.target.checked })} />
          Active
        </label>
      }
    >
      <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-6">
          <Field label="Title"><input className={inputCls} value={t.title ?? ''} onChange={(e) => setT({ ...t, title: e.target.value })} onBlur={() => void save()} /></Field>
          <Field label="Public address">
            <input className={inputCls} value={t.slug ?? ''} onChange={(e) => setT({ ...t, slug: e.target.value })} onBlur={() => void save()} />
          </Field>
          <Field label="Description">
            <textarea className={cn(inputCls, 'h-auto py-2')} rows={3} value={t.description ?? ''} onChange={(e) => setT({ ...t, description: e.target.value })} onBlur={() => void save()} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Duration (minutes)"><input type="number" className={inputCls} value={t.duration_min ?? 30} onChange={(e) => setT({ ...t, duration_min: Number(e.target.value) })} onBlur={() => void save()} /></Field>
            <Field label="Slot interval"><input type="number" className={inputCls} value={t.slot_interval_min ?? 30} onChange={(e) => setT({ ...t, slot_interval_min: Number(e.target.value) })} onBlur={() => void save()} /></Field>
            <Field label="Buffer before"><input type="number" className={inputCls} value={t.buffer_before_min ?? 0} onChange={(e) => setT({ ...t, buffer_before_min: Number(e.target.value) })} onBlur={() => void save()} /></Field>
            <Field label="Buffer after"><input type="number" className={inputCls} value={t.buffer_after_min ?? 0} onChange={(e) => setT({ ...t, buffer_after_min: Number(e.target.value) })} onBlur={() => void save()} /></Field>
            <Field label="Minimum notice (min)"><input type="number" className={inputCls} value={t.min_notice_min ?? 120} onChange={(e) => setT({ ...t, min_notice_min: Number(e.target.value) })} onBlur={() => void save()} /></Field>
            <Field label="Days ahead"><input type="number" className={inputCls} value={t.days_ahead ?? 60} onChange={(e) => setT({ ...t, days_ahead: Number(e.target.value) })} onBlur={() => void save()} /></Field>
            <Field label="Max per day"><input type="number" className={inputCls} value={t.max_per_day ?? ''} onChange={(e) => setT({ ...t, max_per_day: e.target.value === '' ? null : Number(e.target.value) })} onBlur={() => void save()} /></Field>
            <Field label="Location">
              <select className={inputCls} value={t.location_kind ?? 'phone'} onChange={(e) => void save({ location_kind: e.target.value })}>
                <option value="phone">Phone</option>
                <option value="in_person">In person</option>
                <option value="google_meet">Google Meet</option>
                <option value="video_link">Video link</option>
                <option value="custom">Custom</option>
              </select>
            </Field>
          </div>
          <Field label="Schedule">
            <select className={inputCls} value={t.schedule_id ?? 'sc_default'} onChange={(e) => void save({ schedule_id: e.target.value })}>
              {(schedules.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(t.requires_confirmation)} onChange={(e) => void save({ requires_confirmation: e.target.checked })} /> Requires confirmation</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(t.bot_default)} onChange={(e) => void save({ bot_default: e.target.checked })} /> Send the meeting bot by default</label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Cancel cutoff (minutes before)"><input type="number" className={inputCls} value={t.cancel_min ?? ''} onChange={(e) => setT({ ...t, cancel_min: e.target.value === '' ? null : Number(e.target.value) })} onBlur={() => void save()} /></Field>
            <Field label="Reschedule cutoff (minutes before)"><input type="number" className={inputCls} value={t.reschedule_min ?? ''} onChange={(e) => setT({ ...t, reschedule_min: e.target.value === '' ? null : Number(e.target.value) })} onBlur={() => void save()} /></Field>
          </div>
          <QuestionsEditor questions={t.questions ?? []} onChange={(questions) => void save({ questions })} />
          <EmbedSnippet url={publicUrl} business={slug} slug={t.slug || ''} />
        </div>
        <LivePreview slug={t.slug || ''} title={t.title || ''} duration={t.duration_min || 30} description={t.description || ''} accent={settings.data?.accent} />
      </div>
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

function LivePreview({ slug, title, duration, description, accent }: { slug: string; title: string; duration: number; description: string; accent?: string }) {
  return (
    <div className="lg:sticky lg:top-6">
      <p className="mb-3 text-meta font-medium uppercase tracking-wide text-muted-foreground">Live preview</p>
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-background">
        <div className="h-1.5 bg-brand-gradient" />
        <div className="p-6">
          <p className="text-meta text-muted-foreground">Transovo</p>
          <h3 className="mt-1 text-page-title tracking-tight">{title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{duration} minutes</p>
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
