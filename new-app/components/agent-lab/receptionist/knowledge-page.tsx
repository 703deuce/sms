'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ReceptionistFrame, Card, FieldRow, Cards } from './frame'
import { Button, Field, Seg, Status, TOOLKIT_LABEL, relTime, useApptChoice, useReceptionistConfig, type BookingHealth, type Cfg } from './shared'
import { SettingsGroup, SettingsRow } from '@/components/app/settings-row'
import { rtApi } from '@/lib/agent-lab/receptionist-api'

const STANDARD = [
  { id: 'name', label: 'Name' },
  { id: 'callback_number', label: 'Callback number' },
  { id: 'email', label: 'Email' },
  { id: 'reason', label: 'Reason' },
]

export function KnowledgePage() {
  const { cfg, err, saving, patch } = useReceptionistConfig()
  if (!cfg) {
    return <ReceptionistFrame title="Knowledge & booking"><Status err={err} saving /></ReceptionistFrame>
  }
  const intake = cfg.intake || {}
  const booking = cfg.booking || {}
  const appt = cfg.options?.appointments || 'off'
  const choice = useApptChoice(cfg, patch)
  const apptMode = choice.mode
  return (
    <ReceptionistFrame title="Knowledge & booking" subtitle="What it knows, what it asks, and how it books. Changes save as a draft until you make them live from the Overview.">
      <Status err={err} saving={saving} />
      <Cards>
        <Card title="Phone information" hint="Phone-only facts go into the prompt. Company facts stay in the business brain.">
          <FieldRow label="Phone-only facts">
            <Field multiline value={cfg.business_info} onSave={(business_info) => patch({ business_info })} />
          </FieldRow>
          <Faq list={cfg.faq || []} onChange={(faq) => patch({ faq })} />
        </Card>
        <KbCard cfg={cfg} patch={patch} />
        <Card title="Intake" hint="Standard fields use the same on / required / ask flags as the chat agent.">
          <div className="space-y-5">
            {STANDARD.map(({ id, label }) => {
              const f = intake.standard?.[id] || { on: true, required: id !== 'email', ask: '' }
              return (
                <div key={id} className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="w-36 text-[15px] font-medium">{label}</p>
                    <Seg value={f.on !== false ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ intake: { ...intake, standard: { ...intake.standard, [id]: { ...f, on: v === 'on' } } } })} />
                    <Seg value={f.required ? 'required' : 'optional'} options={[{ id: 'required', label: 'Required' }, { id: 'optional', label: 'Optional' }]} onChange={(v) => patch({ intake: { ...intake, standard: { ...intake.standard, [id]: { ...f, required: v === 'required' } } } })} />
                  </div>
                  <AskField value={f.ask || ''} onSave={(ask) => patch({ intake: { ...intake, standard: { ...intake.standard, [id]: { ...f, ask } } } })} />
                </div>
              )
            })}
          </div>
          <CustomFields intake={intake} onChange={(next) => patch({ intake: next })} />
          <FieldRow label="Take a message">
            <Seg value={cfg.options?.take_message ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ options: { ...cfg.options, take_message: v === 'on' } })} />
          </FieldRow>
        </Card>
        <Card title="Appointments" hint="Live book puts the appointment on the calendar during the call. Request only collects a time. Link texts a booking URL. We do not use a Transovo Microsoft account.">
          <FieldRow label="Booking">
            <Seg
              value={apptMode}
              options={[{ id: 'off', label: 'Off' }, { id: 'request', label: 'Request' }, { id: 'live', label: 'Live book' }, { id: 'link', label: 'Send link' }]}
              onChange={choice.choose}
            />
          </FieldRow>
          {apptMode === 'live' && (
            <FieldRow label="Book into" hint="The calendar live bookings land on. Each target shows whether live booking can actually reach it right now.">
              <BookIntoPicker booking={booking} onChange={(calendar_toolkit) => patch({ booking: { ...booking, calendar_toolkit } })} />
            </FieldRow>
          )}
          {apptMode === 'link' && (
            <FieldRow label="Booking link" hint={choice.waitingForLink ? 'Add the link to turn on Send link. Nothing is saved until you do.' : 'This exact link is texted to callers who ask to book.'}>
              <Field value={booking.booking_link} onSave={choice.saveLink} placeholder="https://" />
            </FieldRow>
          )}
          <FieldRow label="Booking rules" hint="The calendar service enforces real availability. These are the receptionist’s limits.">
            <BookingRules booking={booking} onSave={(next) => patch({ booking: next })} />
          </FieldRow>
        </Card>
      </Cards>
    </ReceptionistFrame>
  )
}

/* ------------------------------------------------------------------ */
/* Book into — the one canonical picker (Knowledge & booking + wizard) */
/* ------------------------------------------------------------------ */

export type BookIntoOption = { id: string; label: string; hint: string }

/**
 * Every booking target there is — booking.calendar_toolkit is validated by
 * the service to exactly these four values, so all four are always shown.
 * Whether live booking can actually reach a target is stated per option
 * from the booking-health snapshot. Options are never hidden because a
 * connection-status fetch failed or was slow (that gate is how Google
 * Calendar and Outlook used to vanish from this picker).
 */
export const BOOK_INTO_OPTIONS: BookIntoOption[] = [
  { id: 'microsoft', label: 'Microsoft 365 (direct)', hint: 'Books directly into the Microsoft calendar already connected to your phone line.' },
  { id: 'googlecalendar', label: 'Google Calendar', hint: 'Books into Google Calendar through your connected apps.' },
  { id: 'outlook', label: 'Outlook', hint: 'Books into Outlook through your connected apps.' },
  { id: 'cal', label: 'Transovo Calendar', hint: 'Books into your Transovo Calendar.' },
]

/** One target's booking health, in words: working / the real reason it isn't / not checked yet. */
export function toolkitHealthWords(health: BookingHealth | null, toolkit: string): { words: string; ok: boolean | null } {
  const item = health?.items?.[toolkit]
  if (!health || !item) return { words: 'Booking health hasn’t been checked yet.', ok: null }
  if (item.ok) return { words: `Live booking is working — last checked ${relTime(health.checked_at)}.`, ok: true }
  return { words: item.detail || `Live booking can’t reach ${TOOLKIT_LABEL[toolkit] || toolkit} right now.`, ok: false }
}

export function useBookingHealth() {
  const [health, setHealth] = useState<BookingHealth | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const load = useCallback(() => {
    rtApi<BookingHealth>('booking-health').then(setHealth).catch(() => setHealth(null))
  }, [])
  useEffect(() => { load() }, [load])
  async function refresh() {
    setRefreshing(true)
    try {
      const r = await rtApi<BookingHealth>('booking-health/refresh', { method: 'POST', body: {} })
      setHealth(r)
    } catch {
      toast.error('Could not re-check booking just now.')
    } finally {
      setRefreshing(false)
    }
  }
  return { health, refresh, refreshing }
}

/** The health line for one toolkit, in words, with when it was last checked. */
export function BookingHealthLine({ health, toolkit, onRefresh, refreshing }: { health: BookingHealth | null; toolkit: string; onRefresh?: () => void; refreshing?: boolean }) {
  if (!health) return <p className="text-sm text-muted-foreground">Booking health hasn’t been checked yet.</p>
  const item = health.items?.[toolkit]
  const name = TOOLKIT_LABEL[toolkit] || toolkit
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {item?.ok ? (
        <span>Live booking is working — last checked {relTime(health.checked_at)}.</span>
      ) : (
        <span className="text-destructive">{item?.detail || `Live booking can’t reach ${name} right now.`} Callers can only request a time until this is fixed — check it on the <Link className="text-primary hover:underline" href="/app/agent-lab/connections">Connections page</Link>.</span>
      )}
      {onRefresh && (
        <button type="button" className="text-primary hover:underline" disabled={refreshing} onClick={onRefresh}>
          {refreshing ? 'Checking…' : 'Check again'}
        </button>
      )}
    </p>
  )
}

export function BookIntoPicker({ booking, onChange }: { booking: Cfg; onChange: (toolkit: string) => void }) {
  const { health, refresh, refreshing } = useBookingHealth()
  const value = BOOK_INTO_OPTIONS.some((o) => o.id === booking.calendar_toolkit) ? (booking.calendar_toolkit as string) : 'microsoft'
  return (
    <div className="space-y-3">
      <div className="grid gap-2" role="radiogroup" aria-label="Book into">
        {BOOK_INTO_OPTIONS.map((o) => {
          const h = toolkitHealthWords(health, o.id)
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={value === o.id}
              onClick={() => onChange(o.id)}
              className={`rounded-lg border px-4 py-3 text-left transition-colors ${value === o.id ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'}`}
            >
              <span className="text-[15px] font-medium">{o.label}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{o.hint}</span>
              <span className={`mt-1 block text-sm ${h.ok === false ? 'text-destructive' : 'text-muted-foreground'}`}>{h.words}</span>
            </button>
          )
        })}
      </div>
      <p className="text-sm">
        <button type="button" className="text-primary hover:underline" disabled={refreshing} onClick={refresh}>
          {refreshing ? 'Checking…' : 'Check again'}
        </button>
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Booking rules — each rule stated as a sentence, edit to change it   */
/* ------------------------------------------------------------------ */

const RULES: { key: string; name: string; unit: string; fallback: number; sentence: (n: number) => string }[] = [
  { key: 'appointment_minutes', name: 'Appointment length', unit: 'minutes', fallback: 30, sentence: (n) => `each booking takes ${n} minutes` },
  { key: 'buffer_minutes', name: 'Buffer', unit: 'minutes', fallback: 0, sentence: (n) => (n === 0 ? 'No buffer — bookings can run back to back' : `${n} minutes left free around each booking`) },
  { key: 'slot_hold_minutes', name: 'Hold', unit: 'minutes', fallback: 5, sentence: (n) => `a time is held for ${n} minutes while the caller decides` },
  { key: 'min_notice_hours', name: 'Minimum notice', unit: 'hours', fallback: 2, sentence: (n) => `callers can’t book within ${n} hours of the start` },
  { key: 'days_ahead', name: 'Booking window', unit: 'days', fallback: 14, sentence: (n) => `callers can book up to ${n} days ahead` },
]

export function BookingRules({ booking, onSave }: { booking: Cfg; onSave: (next: Cfg) => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  return (
    <SettingsGroup>
      {RULES.map((r) => {
        const n = typeof booking[r.key] === 'number' ? booking[r.key] : r.fallback
        return (
          <SettingsRow key={r.key} label={r.name} description={`${r.name} — ${r.sentence(n)}`}>
            {editing === r.key ? (
              <RuleEditor
                value={n}
                unit={r.unit}
                onDone={(v) => { setEditing(null); if (v !== n) onSave({ ...booking, [r.key]: v }) }}
              />
            ) : (
              <>
                <span className="text-[15px] tabular-nums">{n} {r.unit}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(r.key)}>Edit</Button>
              </>
            )}
          </SettingsRow>
        )
      })}
    </SettingsGroup>
  )
}

function RuleEditor({ value, unit, onDone }: { value: number; unit: string; onDone: (n: number) => void }) {
  const [v, setV] = useState(String(value))
  return (
    <span className="flex items-center gap-2">
      <input
        type="number"
        min={0}
        autoFocus
        className="w-24 rounded-md border border-border bg-background px-3 py-2 text-[15px]"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { const n = Number(v); if (!Number.isNaN(n)) onDone(n) } }}
      />
      <span className="text-sm text-muted-foreground">{unit}</span>
      <Button type="button" size="sm" onClick={() => { const n = Number(v); if (!Number.isNaN(n)) onDone(n) }}>Done</Button>
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* Knowledge base — documents managed on the page (archive, not delete) */
/* ------------------------------------------------------------------ */

type KbDoc = { title: string; added_at?: string; chars?: number; chunks?: number; business?: string }

function KbCard({ cfg, patch }: { cfg: Cfg; patch: (p: Cfg, note?: string) => void }) {
  const [items, setItems] = useState<KbDoc[] | null>(null)
  const [archived, setArchived] = useState<KbDoc[]>([])
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(() => {
    rtApi<{ items: KbDoc[]; archived: KbDoc[] }>('kb')
      .then((r) => { setItems(r.items || []); setArchived(r.archived || []) })
      .catch(() => setItems([]))
  }, [])
  useEffect(() => { load() }, [load])

  async function act(path: string, body: any, okMsg: string) {
    setBusy(true)
    try {
      await rtApi(path, { method: 'POST', body })
      toast.success(okMsg)
      load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  async function add() {
    if (!title.trim() || !text.trim()) return
    await act('kb', { title: title.trim(), text }, 'Document added — the receptionist can search it on calls.')
    setTitle('')
    setText('')
  }

  function onFile(f: File | undefined) {
    if (!f) return
    const reader = new FileReader()
    reader.onload = () => {
      setText(String(reader.result || ''))
      if (!title) setTitle(f.name.replace(/\.(txt|md)$/i, ''))
    }
    reader.readAsText(f)
  }

  return (
    <Card title="Knowledge base" hint="Long documents the receptionist searches during a call when this is on. Add them here — no chat commands needed.">
      <Seg
        value={(cfg.knowledge_base || {}).enabled !== false ? 'on' : 'off'}
        options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]}
        onChange={(v) => patch({ knowledge_base: { ...(cfg.knowledge_base || {}), enabled: v === 'on' } })}
      />
      <div className="space-y-2">
        {(items || []).map((d) => (
          <div key={d.title} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border px-4 py-3">
            <p className="min-w-0 flex-1">
              <span className="text-[15px] font-medium">{d.title}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">
                {[d.chars != null ? `${d.chars.toLocaleString()} characters` : null, d.chunks != null ? `${d.chunks} searchable chunks` : null, d.added_at ? `added ${new Date(d.added_at).toLocaleDateString()}` : null].filter(Boolean).join(' · ') || ' '}
              </span>
            </p>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => act('kb/archive', { title: d.title }, 'Archived. It stays saved and can be restored any time.')}>Archive</Button>
          </div>
        ))}
        {items?.length === 0 && <p className="text-[15px] text-muted-foreground">No documents yet. Add your price list, policies or service notes below and the receptionist will answer from them.</p>}
        {items == null && <p className="text-[15px] text-muted-foreground">Loading documents…</p>}
      </div>
      <div className="grid gap-2 rounded-lg border border-dashed border-border p-4">
        <p className="text-[15px] font-medium">Add a document</p>
        <input className="rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" placeholder="Title — e.g. Price list 2026" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="min-h-28 rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" placeholder="Paste the document text here, or choose a .txt / .md file below." value={text} onChange={(e) => setText(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" disabled={busy || !title.trim() || !text.trim()} onClick={add}>Add document</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>Choose a .txt / .md file</Button>
          <input ref={fileRef} type="file" accept=".txt,.md,text/plain,text/markdown" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
        </div>
      </div>
      {archived.length > 0 && (
        <div className="space-y-2">
          <p className="text-[15px] font-medium">Archived</p>
          {archived.map((d) => (
            <div key={d.title} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border px-4 py-3 opacity-75">
              <p className="min-w-0 flex-1">
                <span className="text-[15px] font-medium">{d.title}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">Archived documents are not searched on calls.</span>
              </p>
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => act('kb/restore', { title: d.title }, 'Restored — the receptionist can search it again.')}>Restore</Button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

function AskField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value)
  return (
    <input
      className="w-full rounded-md border border-border bg-background px-3 py-2.5 text-[15px] outline-none focus:border-primary"
      placeholder="How it asks"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { if (v !== value) onSave(v) }}
    />
  )
}

export function Faq({ list, onChange }: { list: any[]; onChange: (v: any[]) => void }) {
  const [q, setQ] = useState('')
  const [a, setA] = useState('')
  return (
    <FieldRow label="FAQ">
      <ul className="mb-3 space-y-3">
        {list.map((item, i) => (
          <li key={i} className="rounded-lg border border-border p-3">
            <p className="text-[15px] font-medium">{item.q}</p>
            <p className="mt-1 text-sm text-muted-foreground">{item.a}</p>
            <button type="button" className="mt-2 text-sm text-muted-foreground" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
        {list.length === 0 && <li className="text-[15px] text-muted-foreground">No FAQ entries yet</li>}
      </ul>
      <div className="grid gap-2">
        <input className="rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" placeholder="Question" value={q} onChange={(e) => setQ(e.target.value)} />
        <textarea className="min-h-20 rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" placeholder="Answer" value={a} onChange={(e) => setA(e.target.value)} />
        <div><Button type="button" variant="outline" size="sm" disabled={!q || !a} onClick={() => { onChange([...list, { q, a }]); setQ(''); setA('') }}>Add FAQ</Button></div>
      </div>
    </FieldRow>
  )
}

function CustomFields({ intake, onChange }: { intake: any; onChange: (v: any) => void }) {
  const [key, setKey] = useState('')
  const [ask, setAsk] = useState('')
  const custom = intake.custom || []
  return (
    <FieldRow label="Custom fields" hint="Same fields as phone field / phone intent.">
      <ul className="mb-2 space-y-1 text-[15px]">
        {custom.map((f: any, i: number) => (
          <li key={f.key || i} className="flex items-center justify-between gap-2">
            <span>{f.key} · {f.ask}{f.required ? ' · required' : ''}</span>
            <button type="button" className="text-sm text-muted-foreground" onClick={() => onChange({ ...intake, custom: custom.filter((_: any, j: number) => j !== i) })}>Remove</button>
          </li>
        ))}
        {custom.length === 0 && <li className="text-muted-foreground">No custom fields</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        <input className="w-32 rounded-md border border-border bg-background px-3 py-2 text-[15px]" placeholder="key" value={key} onChange={(e) => setKey(e.target.value)} />
        <input className="min-w-[12rem] flex-1 rounded-md border border-border bg-background px-3 py-2 text-[15px]" placeholder="How it asks" value={ask} onChange={(e) => setAsk(e.target.value)} />
        <Button type="button" variant="outline" size="sm" disabled={!key || !ask} onClick={() => { onChange({ ...intake, custom: [...custom, { key, label: key, ask, required: false, intents: [] }] }); setKey(''); setAsk('') }}>Add</Button>
      </div>
    </FieldRow>
  )
}
