'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { ReceptionistFrame, Card, FieldRow, Cards } from './frame'
import { Button, Field, Seg, Status, useReceptionistConfig } from './shared'

export function FollowUpPage() {
  const { cfg, err, saving, patch } = useReceptionistConfig()
  if (!cfg) {
    return <ReceptionistFrame title="Follow-up"><Status err={err} saving /></ReceptionistFrame>
  }
  const after = cfg.after_call || {}
  const notify = cfg.notify || {}
  const sms = cfg.sms || {}
  const spam = cfg.spam || {}
  const rules = cfg.caller_rules || {}
  const emergency = cfg.emergency || {}
  return (
    <ReceptionistFrame title="Follow-up" subtitle="What happens after the call, plus advanced rules when you need them.">
      <Status err={err} saving={saving} />
      <Cards>
        <Card title="After-call summaries" hint="The follow-up agent writes into the same thread as a real conversation. Browser tests stay off unless you turn that on.">
          <FieldRow label="Run after live calls">
            <Seg value={after.run_agent ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ after_call: { ...after, run_agent: v === 'on' } })} />
          </FieldRow>
          <FieldRow label="Also run on browser tests">
            <Seg value={after.run_on_web_test ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ after_call: { ...after, run_on_web_test: v === 'on' } })} />
          </FieldRow>
          <FieldRow label="Instructions">
            <Field multiline value={after.instructions} onSave={(instructions) => patch({ after_call: { ...after, instructions } })} />
          </FieldRow>
          <FollowUps list={after.follow_ups || []} onChange={(follow_ups) => patch({ after_call: { ...after, follow_ups } })} />
        </Card>
        <Card title="Texts & notifications" hint="SMS goes out on a number you already have. We do not buy numbers here.">
          <FieldRow label="SMS from this receptionist">
            <Seg value={sms.enabled ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ sms: { ...sms, enabled: v === 'on' } })} />
          </FieldRow>
          <FieldRow label="From number">
            <Field value={sms.from} onSave={(from) => patch({ sms: { ...sms, from } })} placeholder="+1…" />
          </FieldRow>
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-[15px]">
              <input type="checkbox" checked={Boolean(sms.text_caller_confirmation)} onChange={(e) => patch({ sms: { ...sms, text_caller_confirmation: e.target.checked } })} />
              Confirm to the caller
            </label>
            <label className="flex items-center gap-2 text-[15px]">
              <input type="checkbox" checked={Boolean(sms.text_booking_link)} onChange={(e) => patch({ sms: { ...sms, text_booking_link: e.target.checked } })} />
              Text a booking link
            </label>
          </div>
          <FieldRow label="Notify you">
            <Seg
              value={notify.when || 'off'}
              options={[{ id: 'off', label: 'Off' }, { id: 'urgent', label: 'Urgent' }, { id: 'messages', label: 'Messages' }, { id: 'every_call', label: 'Every call' }]}
              onChange={(when) => patch({ notify: { ...notify, when } })}
            />
          </FieldRow>
          <FieldRow label="Owner email">
            <Field value={(notify.owner_email || []).join(', ')} onSave={(v) => patch({ notify: { ...notify, owner_email: v.split(',').map((s) => s.trim()).filter(Boolean) } })} />
          </FieldRow>
          <FieldRow label="Owner SMS">
            <Field value={(notify.owner_sms || []).join(', ')} onSave={(v) => patch({ notify: { ...notify, owner_sms: v.split(',').map((s) => s.trim()).filter(Boolean) } })} placeholder="+1…" />
          </FieldRow>
        </Card>
      </Cards>
      <details className="group mt-8 rounded-xl border border-border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-6 py-5 sm:px-8 [&::-webkit-details-marker]:hidden">
          <div>
            <h2 className="text-xl font-light tracking-[-0.02em] sm:text-[1.35rem]">Advanced</h2>
            <p className="mt-1 text-[15px] text-muted-foreground">Spam, caller rules, emergency, and temporary overrides.</p>
          </div>
          <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="grid gap-6 border-t border-border p-6 sm:p-8 xl:grid-cols-2">
          <div className="space-y-5">
            <h3 className="text-[15px] font-medium">Spam</h3>
            <Seg value={spam.enabled ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ spam: { ...spam, enabled: v === 'on' } })} />
            <label className="flex items-center gap-2 text-[15px]">
              <input type="checkbox" checked={Boolean(spam.notify_owner)} onChange={(e) => patch({ spam: { ...spam, notify_owner: e.target.checked } })} />
              Notify you when a call is marked spam
            </label>
            <h3 className="pt-2 text-[15px] font-medium">Emergency</h3>
            <FieldRow label="Policy">
              <Seg
                value={emergency.policy || 'message'}
                options={[{ id: 'transfer', label: 'Transfer' }, { id: 'text', label: 'Text' }, { id: 'email', label: 'Email' }, { id: 'message', label: 'Take a message' }]}
                onChange={(policy) => patch({ emergency: { ...emergency, policy } })}
              />
            </FieldRow>
          </div>
          <div className="space-y-5">
            <h3 className="text-[15px] font-medium">Caller rules</h3>
            <Rule label="Existing callers" value={rules.existing || {}} onChange={(existing) => patch({ caller_rules: { ...rules, existing } })} />
            <Rule label="New callers" value={rules.new || {}} onChange={(newr) => patch({ caller_rules: { ...rules, new: newr } })} />
            <h3 className="pt-2 text-[15px] font-medium">Overrides</h3>
            <p className="text-sm text-muted-foreground">Temporary patches on top of the live config. The chat agent can also set these.</p>
            <Overrides list={cfg.overrides || []} onChange={(overrides) => patch({ overrides })} />
          </div>
        </div>
      </details>
    </ReceptionistFrame>
  )
}

function FollowUps({ list, onChange }: { list: any[]; onChange: (v: any[]) => void }) {
  const [t, setT] = useState('')
  const items = (list || []).map((x) => (typeof x === 'string' ? x : x.instruction || x.body || JSON.stringify(x)))
  return (
    <FieldRow label="Follow-up tasks">
      <ul className="mb-3 space-y-2 text-[15px]">
        {items.map((s, i) => (
          <li key={i} className="flex items-start justify-between gap-2">
            <span>{s}</span>
            <button type="button" className="text-sm text-muted-foreground" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
        {list.length === 0 && <li className="text-muted-foreground">No follow-up tasks yet</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        <input className="min-w-[12rem] flex-1 rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" placeholder="After every call, …" value={t} onChange={(e) => setT(e.target.value)} />
        <Button type="button" variant="outline" size="sm" disabled={!t} onClick={() => { onChange([...list, t]); setT('') }}>Add</Button>
      </div>
    </FieldRow>
  )
}

function Rule({ label, value, onChange }: { label: string; value: any; onChange: (v: any) => void }) {
  const opts = [{ id: 'receptionist', label: 'Receptionist' }, { id: 'transfer', label: 'Transfer' }]
  return (
    <FieldRow label={label}>
      <div className="flex flex-wrap items-center gap-4">
        <span className="text-sm text-muted-foreground">Emergency</span>
        <Seg value={value.emergency || 'receptionist'} options={opts} onChange={(emergency) => onChange({ ...value, emergency })} />
        <span className="text-sm text-muted-foreground">Booking</span>
        <Seg value={value.booking || 'receptionist'} options={opts} onChange={(booking) => onChange({ ...value, booking })} />
      </div>
    </FieldRow>
  )
}

function Overrides({ list, onChange }: { list: any[]; onChange: (v: any[]) => void }) {
  const [note, setNote] = useState('')
  const [until, setUntil] = useState('')
  const [patchText, setPatchText] = useState('{}')
  return (
    <div>
      <ul className="mb-3 space-y-2 text-[15px]">
        {list.map((o, i) => (
          <li key={i} className="rounded-lg border border-border p-3">
            <p>{o.note || 'Override'}{o.until ? ` · until ${o.until}` : ''}</p>
            <button type="button" className="mt-1 text-sm text-muted-foreground" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
        {list.length === 0 && <li className="text-muted-foreground">No overrides</li>}
      </ul>
      <div className="grid gap-2">
        <input className="rounded-md border border-border bg-background px-3 py-2 text-[15px]" placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        <input type="datetime-local" className="rounded-md border border-border bg-background px-3 py-2 text-[15px]" value={until} onChange={(e) => setUntil(e.target.value)} />
        <textarea className="min-h-16 rounded-md border border-border bg-background px-3 py-2 font-mono text-sm" value={patchText} onChange={(e) => setPatchText(e.target.value)} />
        <div>
          <Button type="button" variant="outline" size="sm" disabled={!note} onClick={() => {
            let p: any = {}
            try { p = JSON.parse(patchText || '{}') } catch { return }
            onChange([...list, { note, until: until || null, patch: p }])
            setNote(''); setUntil(''); setPatchText('{}')
          }}>Add override</Button>
        </div>
      </div>
    </div>
  )
}

