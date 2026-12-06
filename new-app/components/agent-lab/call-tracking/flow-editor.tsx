'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ct } from '@/lib/calltrack/client'
import type { Flow } from '@/lib/calltrack/types'
import { parseSchedule } from '@/lib/calltrack/format'
import { cn } from '@/lib/utils'
import { Field, Toggle, inputCls, textareaCls } from './ct-ui'

const DAYS: [string, string][] = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']]
type Weekly = Record<string, [string, string][]>
const DEFAULT_WEEK: Weekly = { mon: [['09:00', '17:00']], tue: [['09:00', '17:00']], wed: [['09:00', '17:00']], thu: [['09:00', '17:00']], fri: [['09:00', '17:00']] }

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-border/70 px-5 py-5 first:border-t-0">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-4"><span className="text-sm">{label}</span>{children}</div>
}

/** Edits one call flow: where the call rings, what the caller hears, recording, voicemail and business hours. */
export function FlowEditor({ flow, onSaved, receptionistNumber }: { flow: Flow; onSaved?: (f: Flow) => void; receptionistNumber?: string }) {
  const [d, setD] = useState<Flow>(flow)
  const [week, setWeek] = useState<Weekly | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setD(flow)
    const s = parseSchedule(flow.schedule)
    setWeek(s?.weekly && Object.keys(s.weekly).length ? s.weekly : null)
  }, [flow])
  const set = <K extends keyof Flow>(k: K, v: Flow[K]) => setD((x) => ({ ...x, [k]: v }))
  const dirty = JSON.stringify({ ...d, schedule: 0 }) !== JSON.stringify({ ...flow, schedule: 0 }) || JSON.stringify(week) !== JSON.stringify(parseSchedule(flow.schedule)?.weekly ?? null)

  async function save() {
    setSaving(true)
    try {
      const body: Record<string, unknown> = {
        name: d.name, forward_kind: d.forward_kind, forward_to: d.forward_kind === 'e164' ? d.forward_to || null : null, ring_timeout_s: d.ring_timeout_s,
        whisper: d.whisper, whisper_text: d.whisper_text, record: d.record, record_announcement: d.record_announcement, transcribe: d.transcribe,
        voicemail: d.voicemail, voicemail_greeting: d.voicemail_greeting, after_hours_kind: d.after_hours_kind, after_hours_to: d.after_hours_kind === 'forward' ? d.after_hours_to || null : null,
        schedule: week ? { tz: parseSchedule(flow.schedule)?.tz ?? 'America/New_York', weekly: week } : null,
      }
      const saved = await ct<Flow>(`flows/${flow.id}`, { method: 'PATCH', body })
      toast.success('Call flow saved')
      onSaved?.(saved)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <Group title="Where the call rings">
        <div role="radiogroup" aria-label="Forward calls to" className="grid gap-2 sm:grid-cols-3">
          {([['e164', 'A phone number'], ['receptionist', 'AI receptionist'], ['softphone', 'Browser phone']] as const).map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={d.forward_kind === k}
              disabled={k === 'softphone'}
              onClick={() => set('forward_kind', k)}
              className={cn('h-11 rounded-[var(--radius-control)] border px-3 text-sm font-medium transition-colors', d.forward_kind === k ? 'border-primary bg-primary/5 text-foreground' : 'border-border text-muted-foreground hover:bg-muted', k === 'softphone' && 'cursor-not-allowed opacity-50')}
            >
              {l}{k === 'softphone' ? ' (soon)' : ''}
            </button>
          ))}
        </div>
        {d.forward_kind === 'e164' && (
          <Field label="Forward to"><input value={d.forward_to ?? ''} onChange={(e) => set('forward_to', e.target.value)} placeholder="(703) 555-0142" inputMode="tel" className={inputCls} /></Field>
        )}
        {d.forward_kind === 'receptionist' && <p className="text-xs text-muted-foreground">Calls ring {receptionistNumber ?? 'your AI receptionist'}, which answers and takes a message.</p>}
        <Field label={`Ring for ${d.ring_timeout_s} seconds before voicemail`}>
          <input type="range" min={5} max={60} step={1} value={d.ring_timeout_s} onChange={(e) => set('ring_timeout_s', Number(e.target.value))} className="h-11 w-full accent-primary md:h-6" />
        </Field>
      </Group>

      <Group title="What you and the caller hear" hint="Played only to the person who answers, before the caller is connected.">
        <Row label="Whisper who is calling"><Toggle checked={d.whisper} onChange={(v) => set('whisper', v)} label="Whisper" /></Row>
        {d.whisper && <Field label="Whisper message"><input value={d.whisper_text ?? ''} onChange={(e) => set('whisper_text', e.target.value)} placeholder="Call from the website" className={inputCls} /></Field>}
        <Row label="Record the call"><Toggle checked={d.record} onChange={(v) => set('record', v)} label="Record" /></Row>
        {d.record && <Field label="Recording notice the caller hears" hint="Leave empty to play nothing."><input value={d.record_announcement ?? ''} onChange={(e) => set('record_announcement', e.target.value)} placeholder="This call may be recorded for quality." className={inputCls} /></Field>}
        <Row label="Transcribe the call"><Toggle checked={d.transcribe} onChange={(v) => set('transcribe', v)} label="Transcribe" /></Row>
      </Group>

      <Group title="When nobody answers">
        <Row label="Take a voicemail"><Toggle checked={d.voicemail} onChange={(v) => set('voicemail', v)} label="Voicemail" /></Row>
        {d.voicemail && <Field label="Greeting" hint="Spoken to the caller. Leave empty for the default."><textarea value={d.voicemail_greeting ?? ''} onChange={(e) => set('voicemail_greeting', e.target.value)} placeholder="Sorry we missed you. Leave your name and number after the tone." className={textareaCls} /></Field>}
      </Group>

      <Group title="Business hours" hint="Outside these hours the call follows the after-hours choice instead of ringing.">
        <Row label="Always open"><Toggle checked={!week} onChange={(v) => setWeek(v ? null : DEFAULT_WEEK)} label="Always open" /></Row>
        {week && (
          <ul className="flex flex-col gap-2">
            {DAYS.map(([k, l]) => {
              const r = week[k]?.[0]
              return (
                <li key={k} className="flex items-center gap-3">
                  <span className="w-10 text-sm text-muted-foreground">{l}</span>
                  <Toggle checked={!!r} onChange={(v) => setWeek((w) => { const n = { ...(w ?? {}) }; if (v) n[k] = [['09:00', '17:00']]; else delete n[k]; return n })} label={`Open ${l}`} />
                  {r ? (
                    <span className="flex items-center gap-2">
                      <input type="time" aria-label={`${l} opens`} value={r[0]} onChange={(e) => setWeek((w) => ({ ...(w ?? {}), [k]: [[e.target.value, r[1]]] }))} className={cn(inputCls, 'w-32')} />
                      <span className="text-muted-foreground">to</span>
                      <input type="time" aria-label={`${l} closes`} value={r[1]} onChange={(e) => setWeek((w) => ({ ...(w ?? {}), [k]: [[r[0], e.target.value]] }))} className={cn(inputCls, 'w-32')} />
                    </span>
                  ) : <span className="text-sm text-muted-foreground">Closed</span>}
                </li>
              )
            })}
          </ul>
        )}
        {week && (
          <>
            <Field label="After hours">
              <select value={d.after_hours_kind} onChange={(e) => set('after_hours_kind', e.target.value as Flow['after_hours_kind'])} className={inputCls}>
                <option value="voicemail">Take a voicemail</option><option value="receptionist">AI receptionist answers</option><option value="forward">Forward to another number</option>
              </select>
            </Field>
            {d.after_hours_kind === 'forward' && <Field label="After-hours number"><input value={d.after_hours_to ?? ''} onChange={(e) => set('after_hours_to', e.target.value)} inputMode="tel" className={inputCls} /></Field>}
          </>
        )}
      </Group>

      <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-border bg-popover px-5 py-3">
        {dirty && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
        <Button onClick={() => void save()} disabled={!dirty || saving}>{saving ? 'Saving' : 'Save call flow'}</Button>
      </div>
    </div>
  )
}
