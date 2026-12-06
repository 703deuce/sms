'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Pause, Play } from 'lucide-react'
import { ReceptionistFrame, Card, FieldRow, Cards } from './frame'
import { Button, Field, Seg, Status, DAYS, DAY_LABEL, fmtPhone, useReceptionistConfig } from './shared'
import { rtApi } from '@/lib/agent-lab/receptionist-api'

export function GreetingPage() {
  const { cfg, err, saving, patch } = useReceptionistConfig()
  const [voices, setVoices] = useState<any[]>([])
  useEffect(() => { rtApi<{ items: any[] }>('voices').then((r) => setVoices(r.items)).catch(() => {}) }, [])
  if (!cfg) {
    return <ReceptionistFrame title="Greeting & hours"><Status err={err} saving /></ReceptionistFrame>
  }
  const hours = cfg.business_hours || {}
  return (
    <ReceptionistFrame title="Greeting & hours" subtitle="How it sounds, when it answers, and who it can transfer to.">
      <Status err={err} saving={saving} />
      <Cards>
        <Card title="Greeting" hint="If the open greeting is empty, it is built from the business brain.">
          <FieldRow label="Assistant name">
            <Field value={cfg.assistant_name} onSave={(v) => patch({ assistant_name: v })} />
          </FieldRow>
          <FieldRow label="Open greeting">
            <Field multiline value={cfg.greeting} onSave={(v) => patch({ greeting: v })} placeholder="Leave empty to use the business-brain greeting" />
          </FieldRow>
          <FieldRow label="Closed greeting">
            <Field multiline value={cfg.closed_greeting} onSave={(v) => patch({ closed_greeting: v })} placeholder="When a closure is in effect" />
          </FieldRow>
          <FieldRow label="Overflow greeting">
            <Field multiline value={cfg.overflow_greeting} onSave={(v) => patch({ overflow_greeting: v })} placeholder="Optional" />
          </FieldRow>
          <FieldRow label="Extra instructions" hint="Phone-only. Company facts stay in the business brain.">
            <Field multiline value={cfg.extra_instructions} onSave={(v) => patch({ extra_instructions: v })} />
          </FieldRow>
        </Card>
        <Card title="Voice" hint="GPT Live voices. Play a preview when one has been cached.">
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {voices.map((v) => {
              const selected = cfg.voice === v.id
              return (
                <li key={v.id} className="flex items-center gap-3 px-4 py-3">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => patch({ voice: v.id }, `voice ${v.id}`)}>
                    <span className="text-[15px] font-medium">{v.label}</span>
                    <span className="ml-2 text-sm text-muted-foreground">{v.gender} · {v.accent}</span>
                  </button>
                  <PreviewButton id={v.id} enabled={Boolean(v.has_preview)} />
                  {selected && <Check className="size-4 text-primary" aria-label="Selected" />}
                </li>
              )
            })}
          </ul>
        </Card>
        <Card title="Hours" hint="After hours, always, or overflow (forwarded on busy or no-answer).">
          <FieldRow label="When it answers">
            <Seg value={cfg.mode} options={[{ id: 'after_hours', label: 'After hours' }, { id: 'always', label: 'Always' }, { id: 'overflow', label: 'Overflow' }]} onChange={(mode) => patch({ mode })} />
          </FieldRow>
          <FieldRow label="Timezone">
            <Field value={cfg.timezone} onSave={(v) => patch({ timezone: v })} />
          </FieldRow>
          <div className="space-y-2.5">
            {DAYS.map((d) => {
              const v = hours[d]
              const closed = v == null
              return (
                <div key={d} className="flex flex-wrap items-center gap-3">
                  <span className="w-28 text-[15px] text-muted-foreground">{DAY_LABEL[d]}</span>
                  <button type="button" className="text-[15px] text-primary" onClick={() => patch({ business_hours: { ...hours, [d]: closed ? ['09:00', '17:00'] : null } })}>{closed ? 'Closed' : 'Open'}</button>
                  {!closed && (
                    <>
                      <input type="time" className="rounded-md border border-border bg-background px-2 py-2 text-[15px]" value={v[0]} onChange={(e) => patch({ business_hours: { ...hours, [d]: [e.target.value, v[1]] } })} />
                      <span className="text-muted-foreground">–</span>
                      <input type="time" className="rounded-md border border-border bg-background px-2 py-2 text-[15px]" value={v[1]} onChange={(e) => patch({ business_hours: { ...hours, [d]: [v[0], e.target.value] } })} />
                    </>
                  )}
                </div>
              )
            })}
          </div>
          <Closures list={cfg.closures || []} onChange={(closures) => patch({ closures })} />
          <FieldRow label="During business hours" hint="What it does if a call still reaches it while you are open.">
            <Field value={cfg.during_business_hours} onSave={(during_business_hours) => patch({ during_business_hours })} placeholder="answer" />
          </FieldRow>
        </Card>
        <Card title="Transfers" hint="Warm briefs the person who picks up. Cold connects immediately. Browser tests cannot transfer.">
          <FieldRow label="Transfers">
            <Seg value={cfg.options?.transfer ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ options: { ...cfg.options, transfer: v === 'on' } })} />
          </FieldRow>
          <div className="flex flex-wrap gap-3">
            <Seg value={cfg.transfer?.mode || 'warm'} options={[{ id: 'warm', label: 'Warm' }, { id: 'cold', label: 'Cold' }]} onChange={(mode) => patch({ transfer: { ...cfg.transfer, mode } })} />
            <Seg value={['disabled','always','business_hours','after_hours'].includes(cfg.transfer?.when) ? cfg.transfer.when : 'disabled'} options={[{ id: 'disabled', label: 'When: off' }, { id: 'always', label: 'Always' }, { id: 'business_hours', label: 'Business hours' }, { id: 'after_hours', label: 'After hours' }]} onChange={(when) => patch({ transfer: { ...cfg.transfer, when } })} />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <FieldRow label="Confirm">
              <Seg value={cfg.transfer?.confirm || 'press1'} options={[{ id: 'press1', label: 'Press 1' }, { id: 'verbal', label: 'Verbal' }]} onChange={(confirm) => patch({ transfer: { ...cfg.transfer, confirm } })} />
            </FieldRow>
            <FieldRow label="Ring seconds">
              <RingSeconds value={cfg.transfer?.ring_seconds ?? 28} onSave={(ring_seconds) => patch({ transfer: { ...cfg.transfer, ring_seconds } })} />
            </FieldRow>
          </div>
          <FieldRow label="Whisper">
            <Field value={cfg.transfer?.whisper} onSave={(whisper) => patch({ transfer: { ...cfg.transfer, whisper } })} placeholder="Spoken to the person taking the transfer" />
          </FieldRow>
          <Targets list={cfg.transfer?.targets || []} onChange={(targets) => patch({ transfer: { ...cfg.transfer, targets, number: targets[0]?.number || cfg.transfer?.number } })} />
        </Card>
      </Cards>
    </ReceptionistFrame>
  )
}

function RingSeconds({ value, onSave }: { value: number; onSave: (n: number) => void }) {
  const [v, setV] = useState(String(value))
  useEffect(() => setV(String(value)), [value])
  return <input type="number" min={5} max={60} className="w-24 rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { const n = Number(v); if (n !== value) onSave(n) }} />
}

function PreviewButton({ id, enabled }: { id: string; enabled: boolean }) {
  const ref = useRef<HTMLAudioElement | null>(null)
  const [on, setOn] = useState(false)
  if (!enabled) return <span className="text-sm text-muted-foreground">No preview yet</span>
  return (
    <button type="button" className="rounded-md border border-border p-1.5 text-muted-foreground hover:text-foreground" aria-label={on ? 'Pause preview' : 'Play preview'} onClick={async () => {
      if (!ref.current) ref.current = new Audio(`/api/agent-lab/receptionist/voices/${id}/preview`)
      if (on) { ref.current.pause(); setOn(false) }
      else { await ref.current.play(); setOn(true); ref.current.onended = () => setOn(false) }
    }}>
      {on ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
    </button>
  )
}

function Closures({ list, onChange }: { list: any[]; onChange: (v: any[]) => void }) {
  const [date, setDate] = useState('')
  const [name, setName] = useState('')
  return (
    <FieldRow label="Closures" hint="Holidays and time off.">
      <ul className="mb-2 space-y-1 text-[15px]">
        {list.map((c, i) => (
          <li key={i} className="flex items-center justify-between gap-2">
            <span>{c.date || `${c.start}–${c.end}`} {c.name && `· ${c.name}`}</span>
            <button type="button" className="text-sm text-muted-foreground hover:text-foreground" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
        {list.length === 0 && <li className="text-muted-foreground">No closures</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        <input type="date" className="rounded-md border border-border bg-background px-3 py-2 text-[15px]" value={date} onChange={(e) => setDate(e.target.value)} />
        <input className="rounded-md border border-border bg-background px-3 py-2 text-[15px]" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="button" variant="outline" size="sm" disabled={!date} onClick={() => { onChange([...list, { date, name }]); setDate(''); setName('') }}>Add</Button>
      </div>
    </FieldRow>
  )
}

function Targets({ list, onChange }: { list: any[]; onChange: (v: any[]) => void }) {
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  return (
    <FieldRow label="Targets">
      <ul className="mb-2 space-y-1 text-[15px]">
        {list.map((t, i) => (
          <li key={i} className="flex items-center justify-between gap-2">
            <span>{t.name || 'Target'} · {fmtPhone(t.number)}</span>
            <button type="button" className="text-sm text-muted-foreground" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
        {list.length === 0 && <li className="text-muted-foreground">No transfer targets</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        <input className="rounded-md border border-border bg-background px-3 py-2 text-[15px]" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="rounded-md border border-border bg-background px-3 py-2 text-[15px]" placeholder="+1…" value={number} onChange={(e) => setNumber(e.target.value)} />
        <Button type="button" variant="outline" size="sm" disabled={!number.startsWith('+')} onClick={() => { onChange([...list, { name: name || 'Target', number }]); setName(''); setNumber('') }}>Add</Button>
      </div>
    </FieldRow>
  )
}

