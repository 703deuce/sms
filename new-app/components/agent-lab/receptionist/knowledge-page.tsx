'use client'

import { useEffect, useState } from 'react'
import { ReceptionistFrame, Card, FieldRow, Cards } from './frame'
import { Button, Field, Seg, Status, useReceptionistConfig } from './shared'
import { rtApi } from '@/lib/agent-lab/receptionist-api'

const STANDARD = [
  { id: 'name', label: 'Name' },
  { id: 'callback_number', label: 'Callback number' },
  { id: 'email', label: 'Email' },
  { id: 'reason', label: 'Reason' },
]

export function KnowledgePage() {
  const { cfg, err, saving, patch } = useReceptionistConfig()
  const [integrations, setIntegrations] = useState<any[]>([])
  useEffect(() => { rtApi<{ items: any[] }>('integrations').then((r) => setIntegrations(r.items)).catch(() => {}) }, [])
  if (!cfg) {
    return <ReceptionistFrame title="Knowledge & booking"><Status err={err} saving /></ReceptionistFrame>
  }
  const intake = cfg.intake || {}
  const booking = cfg.booking || {}
  const appt = cfg.options?.appointments || 'off'
  const apptMode = typeof appt === 'string' ? appt : appt ? 'live' : 'off'
  return (
    <ReceptionistFrame title="Knowledge & booking" subtitle="What it knows, what it asks, and how it books.">
      <Status err={err} saving={saving} />
      <Cards>
        <Card title="Phone information" hint="Phone-only facts go into the prompt. Company facts stay in the business brain.">
          <FieldRow label="Phone-only facts">
            <Field multiline value={cfg.business_info} onSave={(business_info) => patch({ business_info })} />
          </FieldRow>
          <Faq list={cfg.faq || []} onChange={(faq) => patch({ faq })} />
        </Card>
        <Card title="Knowledge base" hint="Long documents are searched during a call when this is on. Upload them from chat with phone kb.">
          <Seg
            value={(cfg.knowledge_base || {}).enabled !== false ? 'on' : 'off'}
            options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]}
            onChange={(v) => patch({ knowledge_base: { ...(cfg.knowledge_base || {}), enabled: v === 'on' } })}
          />
        </Card>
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
        <Card title="Appointments" hint="Live books on the connected business calendar. Request only collects a time. Link texts a booking URL. We do not use a Transovo Microsoft account.">
          <FieldRow label="Booking">
            <Seg
              value={typeof appt === 'string' ? appt : appt ? 'live' : 'off'}
              options={[{ id: 'off', label: 'Off' }, { id: 'request', label: 'Request' }, { id: 'live', label: 'Live book' }, { id: 'link', label: 'Send link' }]}
              onChange={(appointments) => patch({ options: { ...cfg.options, appointments } })}
            />
          </FieldRow>
          {apptMode === 'live' && (() => {
            // Same picker as the main Receptionist page's Appointments row:
            // only calendars this business has connected, saved to the same
            // shared booking.calendar_toolkit.
            const calendars = integrations.filter((i) => i.group === 'booking' && i.status === 'connected')
            if (!calendars.length) {
              return (
                <FieldRow label="Book into">
                  <p className="text-[15px] text-muted-foreground">No calendar is connected yet, so there is nothing to book into. Live booking turns on as soon as a calendar is connected on the Connections page.</p>
                </FieldRow>
              )
            }
            return (
              <FieldRow label="Book into">
                <Seg
                  value={booking.calendar_toolkit || calendars[0].toolkit}
                  options={calendars.map((c) => ({ id: c.toolkit as string, label: c.name as string }))}
                  onChange={(calendar_toolkit) => patch({ booking: { ...booking, calendar_toolkit } })}
                />
              </FieldRow>
            )
          })()}
          {appt === 'link' && (
            <FieldRow label="Booking link">
              <Field value={booking.booking_link} onSave={(booking_link) => patch({ booking: { ...booking, booking_link } })} placeholder="https://" />
            </FieldRow>
          )}
          <FieldRow label="Booking rules" hint="The calendar service enforces real availability. These are the receptionist’s limits.">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {([
                ['appointment_minutes', 'Minutes'],
                ['buffer_minutes', 'Buffer'],
                ['slot_hold_minutes', 'Hold (min)'],
                ['min_notice_hours', 'Min notice (h)'],
                ['days_ahead', 'Days ahead'],
              ] as const).map(([k, label]) => (
                <NumField key={k} label={label} value={booking[k]} onSave={(n) => patch({ booking: { ...booking, [k]: n } })} />
              ))}
            </div>
          </FieldRow>
        </Card>
      </Cards>
    </ReceptionistFrame>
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

function NumField({ label, value, onSave }: { label: string; value?: number; onSave: (n: number) => void }) {
  const [v, setV] = useState(value == null ? '' : String(value))
  return (
    <label className="text-sm text-muted-foreground">
      {label}
      <input
        type="number"
        className="mt-1.5 w-full rounded-md border border-border bg-background px-3 py-2.5 text-[15px] text-foreground"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => { const n = Number(v); if (!Number.isNaN(n) && n !== value) onSave(n) }}
      />
    </label>
  )
}

function Faq({ list, onChange }: { list: any[]; onChange: (v: any[]) => void }) {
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
