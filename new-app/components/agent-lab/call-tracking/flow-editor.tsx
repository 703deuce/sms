'use client'

import { useEffect, useState } from 'react'
import { ChevronDown, Clock, LayoutGrid, MapPin, Megaphone, PhoneForwarded, Plus, Trash2, Voicemail, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ct } from '@/lib/calltrack/client'
import type { Flow, FlowTarget, GeoRule, Ivr, IvrOption } from '@/lib/calltrack/types'
import { parseSchedule, phoneFmt } from '@/lib/calltrack/format'
import { cn } from '@/lib/utils'
import { Field, Toggle, inputCls, textareaCls } from './ct-ui'

const DAYS: [string, string][] = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']]
type Weekly = Record<string, [string, string][]>
const DEFAULT_WEEK: Weekly = { mon: [['09:00', '17:00']], tue: [['09:00', '17:00']], wed: [['09:00', '17:00']], thu: [['09:00', '17:00']], fri: [['09:00', '17:00']] }

/** One step of the call, in the order the caller lives it: a card with the step's
 * name, what it is for in one line, and its state in words while collapsed. */
function Step({ icon: Icon, title, purpose, summary, muted, open, onToggle, children }: {
  icon: LucideIcon; title: string; purpose: string; summary: string; muted?: boolean
  open: boolean; onToggle: () => void; children: React.ReactNode
}) {
  return (
    <section className={cn('overflow-hidden rounded-card border border-border bg-card', muted && 'border-border/70')}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/40 max-md:min-h-14">
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', muted ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary')}>
          <Icon className="size-4.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('block text-sm font-semibold', muted && 'text-muted-foreground')}>{title}</span>
          <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{purpose}</span>
          {!open && <span className={cn('mt-1.5 block truncate text-sm', muted ? 'text-muted-foreground' : 'font-medium')}>{summary}</span>}
        </span>
        <ChevronDown className={cn('mt-1 size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && <div className="flex flex-col gap-3 border-t border-border/70 px-4 py-4">{children}</div>}
    </section>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-4"><span className="text-sm">{label}</span>{children}</div>
}

function fmtTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  if (Number.isNaN(h)) return t
  const ap = h >= 12 ? 'PM' : 'AM'
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m || 0).padStart(2, '0')} ${ap}`
}

const AFTER_HOURS_WORDS: Record<Flow['after_hours_kind'], string> = { voicemail: 'goes to voicemail', receptionist: 'the AI receptionist answers', forward: 'forwards on' }

/** Edits one call flow: where the call rings, what the caller hears, recording, voicemail and business hours. */
export function FlowEditor({ flow, onSaved, receptionistNumber }: { flow: Flow; onSaved?: (f: Flow) => void; receptionistNumber?: string }) {
  const [d, setD] = useState<Flow>(flow)
  const [week, setWeek] = useState<Weekly | null>(null)
  const [mode, setMode] = useState<NonNullable<Flow['routing_mode']>>('single')
  const [targets, setTargets] = useState<FlowTarget[]>([])
  const [geo, setGeo] = useState<GeoRule[]>([])
  const [ivr, setIvr] = useState<Ivr>({ enabled: false, options: [] })
  const [saving, setSaving] = useState(false)
  const [openStep, setOpenStep] = useState<string | null>('greeting')
  useEffect(() => {
    setD(flow)
    const s = parseSchedule(flow.schedule)
    setWeek(s?.weekly && Object.keys(s.weekly).length ? s.weekly : null)
    setMode(flow.routing_mode ?? 'single')
    setTargets(flow.forward_targets?.length ? flow.forward_targets : flow.forward_to ? [{ kind: 'e164', to: flow.forward_to }] : [])
    setGeo(flow.geo_rules ?? [])
    setIvr(flow.ivr ?? { enabled: false, options: [] })
  }, [flow])
  const set = <K extends keyof Flow>(k: K, v: Flow[K]) => setD((x) => ({ ...x, [k]: v }))
  const routingDirty = JSON.stringify({ mode, targets, geo, ivr }) !== JSON.stringify({ mode: flow.routing_mode ?? 'single', targets: flow.forward_targets?.length ? flow.forward_targets : flow.forward_to ? [{ kind: 'e164', to: flow.forward_to }] : [], geo: flow.geo_rules ?? [], ivr: flow.ivr ?? { enabled: false, options: [] } })
  const dirty = JSON.stringify({ ...d, schedule: 0 }) !== JSON.stringify({ ...flow, schedule: 0 }) || JSON.stringify(week) !== JSON.stringify(parseSchedule(flow.schedule)?.weekly ?? null) || routingDirty

  async function save() {
    setSaving(true)
    try {
      const body: Record<string, unknown> = {
        name: d.name, forward_kind: d.forward_kind, forward_to: d.forward_kind === 'e164' ? d.forward_to || null : null, ring_timeout_s: d.ring_timeout_s,
        whisper: d.whisper, whisper_text: d.whisper_text, record: d.record, record_announcement: d.record_announcement, transcribe: d.transcribe,
        voicemail: d.voicemail, voicemail_greeting: d.voicemail_greeting, after_hours_kind: d.after_hours_kind, after_hours_to: d.after_hours_kind === 'forward' ? d.after_hours_to || null : null,
        schedule: week ? { tz: parseSchedule(flow.schedule)?.tz ?? 'America/New_York', weekly: week } : null,
        routing_mode: mode,
        forward_targets: mode === 'single' ? null : targets.filter((t) => t.kind === 'receptionist' || (t.to ?? '').trim()),
        geo_rules: geo.filter((g) => g.match.trim() && g.to.trim()).length ? geo.filter((g) => g.match.trim() && g.to.trim()) : null,
        ivr: ivr.enabled || ivr.options.length ? ivr : null,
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

  const step = (id: string) => ({ open: openStep === id, onToggle: () => setOpenStep((cur) => (cur === id ? null : id)) })

  // State of each step, in words, for the collapsed cards.
  const greetingSummary = [
    d.record ? (d.record_announcement ? `Callers hear “${d.record_announcement}”` : 'Recording on, no notice played') : 'Not recorded',
    d.whisper ? 'whisper on' : null,
    d.transcribe ? 'transcribed' : null,
  ].filter(Boolean).join(' · ')
  const menuSummary = !ivr.enabled
    ? 'Off — calls ring straight through'
    : ivr.greeting
      ? `On — “${ivr.greeting}”`
      : ivr.options.length
        ? `On — ${ivr.options.map((o) => `Press ${o.digit} for ${o.label || (o.action === 'forward' ? 'sales' : o.action)}`).join(', ')}`
        : 'On — no options yet'
  const openDays = week ? DAYS.filter(([k]) => week[k]?.length) : []
  const firstRange = openDays.length ? week?.[openDays[0][0]]?.[0] : undefined
  const scheduleSummary = !week
    ? 'Always open — calls ring at any hour'
    : `Open ${openDays.map(([, l]) => l).join(', ')}${firstRange ? ` ${fmtTime(firstRange[0])}–${fmtTime(firstRange[1])}` : ''} · after hours: ${AFTER_HOURS_WORDS[d.after_hours_kind]}${d.after_hours_kind === 'forward' && d.after_hours_to ? ` to ${phoneFmt(d.after_hours_to)}` : ''}`
  const destWords = mode === 'single'
    ? d.forward_kind === 'receptionist'
      ? `Rings ${receptionistNumber ?? 'your AI receptionist'}`
      : d.forward_kind === 'softphone'
        ? 'Rings the browser phone'
        : d.forward_to
          ? `Rings ${phoneFmt(d.forward_to)}`
          : 'No destination yet'
    : `Rings ${targets.length} destination${targets.length === 1 ? '' : 's'} ${mode === 'simulcall' ? 'at once' : 'in turn'}`
  const ringSummary = `${destWords} · rings for ${d.ring_timeout_s}s`
  const geoSummary = geo.length
    ? geo.slice(0, 2).map((g) => `${g.match} → ${phoneFmt(g.to)}`).join(' · ') + (geo.length > 2 ? ` · +${geo.length - 2} more` : '')
    : 'Off — everyone follows the routing above'
  const voicemailSummary = d.voicemail ? 'On — callers can leave a message' : 'Off — unanswered calls just end'

  return (
    <div>
      <div className="flex flex-col gap-3 px-5 py-5">
        <Step icon={Megaphone} title="Greeting" purpose="What the caller hears first, what the person answering hears, and whether the call is recorded and transcribed." summary={greetingSummary} {...step('greeting')}>
          <Row label="Record the call"><Toggle checked={d.record} onChange={(v) => set('record', v)} label="Record" /></Row>
          {d.record && <Field label="Recording notice the caller hears" hint="Leave empty to play nothing."><input value={d.record_announcement ?? ''} onChange={(e) => set('record_announcement', e.target.value)} placeholder="This call may be recorded for quality." className={inputCls} /></Field>}
          <Row label="Whisper who is calling"><Toggle checked={d.whisper} onChange={(v) => set('whisper', v)} label="Whisper" /></Row>
          {d.whisper && <Field label="Whisper message" hint="Played only to the person who answers, before the caller is connected. Use {source}, {campaign}, {keyword}, {caller} or {number} and they are filled in from the call — e.g. “Call from {source}” says which campaign sent it."><input value={d.whisper_text ?? ''} onChange={(e) => set('whisper_text', e.target.value)} placeholder="Call from {source}" className={inputCls} /></Field>}
          <Row label="Transcribe the call"><Toggle checked={d.transcribe} onChange={(v) => set('transcribe', v)} label="Transcribe" /></Row>
        </Step>

        <Step icon={LayoutGrid} title="Menu" purpose="The caller hears a short menu and presses a key before anyone rings." summary={menuSummary} muted={!ivr.enabled} {...step('menu')}>
          <Row label="Use a menu"><Toggle checked={ivr.enabled} onChange={(v) => setIvr((x) => ({ ...x, enabled: v }))} label="Menu on" /></Row>
          {ivr.enabled && (
            <>
              <Field label="Menu greeting" hint="Leave empty and the menu is read from the options below."><input value={ivr.greeting ?? ''} onChange={(e) => setIvr((x) => ({ ...x, greeting: e.target.value }))} placeholder="Thanks for calling. Press 1 for sales, 2 to leave a message." className={inputCls} /></Field>
              <div className="flex flex-col gap-2">
                {ivr.options.map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input aria-label={`Option ${i + 1} key`} value={o.digit} maxLength={1} onChange={(e) => setIvr((x) => ({ ...x, options: x.options.map((y, j) => (j === i ? { ...y, digit: e.target.value } : y)) }))} className={cn(inputCls, 'w-14 shrink-0 text-center')} />
                    <input aria-label={`Option ${i + 1} label`} value={o.label ?? ''} onChange={(e) => setIvr((x) => ({ ...x, options: x.options.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) }))} placeholder="Sales" className={cn(inputCls, 'w-32 shrink-0')} />
                    <select aria-label={`Option ${i + 1} action`} value={o.action} onChange={(e) => setIvr((x) => ({ ...x, options: x.options.map((y, j) => (j === i ? { ...y, action: e.target.value as IvrOption['action'] } : y)) }))} className={cn(inputCls, 'w-40 shrink-0')}>
                      <option value="forward">Ring a number</option><option value="receptionist">AI receptionist</option><option value="voicemail">Voicemail</option><option value="repeat">Repeat the menu</option><option value="hangup">Hang up</option>
                    </select>
                    {o.action === 'forward' && <input aria-label={`Option ${i + 1} number`} value={o.to ?? ''} onChange={(e) => setIvr((x) => ({ ...x, options: x.options.map((y, j) => (j === i ? { ...y, to: e.target.value } : y)) }))} placeholder="Number (blank = normal routing)" inputMode="tel" className={inputCls} />}
                    <button type="button" aria-label={`Remove option ${i + 1}`} onClick={() => setIvr((x) => ({ ...x, options: x.options.filter((_, j) => j !== i) }))} className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><Trash2 className="size-4" /></button>
                  </div>
                ))}
                <button type="button" onClick={() => setIvr((x) => ({ ...x, options: [...x.options, { digit: String(x.options.length + 1), label: '', action: 'forward' as const, to: '' }] }))} className="inline-flex h-9 items-center gap-1.5 self-start rounded-md border border-border px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><Plus className="size-4" />Add an option</button>
              </div>
              <Field label="If they press nothing">
                <select value={ivr.timeout_action ?? 'forward'} onChange={(e) => setIvr((x) => ({ ...x, timeout_action: e.target.value as Ivr['timeout_action'] }))} className={inputCls}>
                  <option value="forward">Ring through as normal</option><option value="voicemail">Take a voicemail</option><option value="receptionist">AI receptionist answers</option><option value="repeat">Repeat the menu once</option>
                </select>
              </Field>
            </>
          )}
        </Step>

        <Step icon={Clock} title="Schedule" purpose="When this flow rings. Outside these hours the call follows the after-hours choice instead of ringing." summary={scheduleSummary} muted={!week} {...step('schedule')}>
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
        </Step>

        <Step icon={PhoneForwarded} title="Where the call rings" purpose="One number, a group that rings together, or a rotation that takes turns — and for how long." summary={ringSummary} {...step('ring')}>
          <div role="radiogroup" aria-label="Routing mode" className="grid gap-2 sm:grid-cols-3">
            {([['single', 'One destination'], ['simulcall', 'Ring a group at once'], ['round_robin', 'Take turns (round robin)']] as const).map(([k, l]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={mode === k}
                onClick={() => setMode(k)}
                className={cn('h-11 rounded-[var(--radius-control)] border px-3 text-sm font-medium transition-colors', mode === k ? 'border-primary bg-primary/5 text-foreground' : 'border-border text-muted-foreground hover:bg-muted')}
              >
                {l}
              </button>
            ))}
          </div>
          {mode !== 'single' && (
            <div className="flex flex-col gap-2">
              {targets.map((t, i) => (
                <div key={i} className="flex items-center gap-2">
                  <select aria-label={`Destination ${i + 1} type`} value={t.kind} onChange={(e) => setTargets((x) => x.map((y, j) => (j === i ? { ...y, kind: e.target.value as FlowTarget['kind'] } : y)))} className={cn(inputCls, 'w-36 shrink-0')}>
                    <option value="e164">Phone number</option><option value="receptionist">AI receptionist</option>
                  </select>
                  {t.kind === 'e164'
                    ? <input aria-label={`Destination ${i + 1}`} value={t.to ?? ''} onChange={(e) => setTargets((x) => x.map((y, j) => (j === i ? { ...y, to: e.target.value } : y)))} placeholder="(703) 555-0142" inputMode="tel" className={inputCls} />
                    : <span className="flex-1 text-sm text-muted-foreground">Rings {receptionistNumber ?? 'your AI receptionist'}</span>}
                  <button type="button" aria-label={`Remove destination ${i + 1}`} onClick={() => setTargets((x) => x.filter((_, j) => j !== i))} className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><Trash2 className="size-4" /></button>
                </div>
              ))}
              <button type="button" onClick={() => setTargets((x) => [...x, { kind: 'e164', to: '' }])} className="inline-flex h-9 items-center gap-1.5 self-start rounded-md border border-border px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><Plus className="size-4" />Add a destination</button>
              <p className="text-xs text-muted-foreground">{mode === 'simulcall' ? 'Every destination rings at the same time. The first to answer gets the call; the rest stop ringing.' : 'Each new call rings the next destination in the list, so the team shares calls evenly.'}</p>
            </div>
          )}
          {mode === 'single' && (
          <>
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
          </>
          )}
          <Field label={`Ring for ${d.ring_timeout_s} seconds before voicemail`}>
            <input type="range" min={5} max={60} step={1} value={d.ring_timeout_s} onChange={(e) => set('ring_timeout_s', Number(e.target.value))} className="h-11 w-full accent-primary md:h-6" />
          </Field>
        </Step>

        <Step icon={MapPin} title="Location rules" purpose="Send callers to the nearest location by their phone's area code. The first matching rule wins; everyone else follows the routing above." summary={geoSummary} muted={!geo.length} {...step('location')}>
          <div className="flex flex-col gap-2">
            {geo.map((g, i) => (
              <div key={i} className="flex items-center gap-2">
                <input aria-label={`Rule ${i + 1} area code`} value={g.match} onChange={(e) => setGeo((x) => x.map((y, j) => (j === i ? { ...y, match: e.target.value } : y)))} placeholder="703" inputMode="numeric" className={cn(inputCls, 'w-24 shrink-0')} />
                <span className="text-sm text-muted-foreground">rings</span>
                <input aria-label={`Rule ${i + 1} number`} value={g.to} onChange={(e) => setGeo((x) => x.map((y, j) => (j === i ? { ...y, to: e.target.value } : y)))} placeholder="(703) 555-0142" inputMode="tel" className={inputCls} />
                <button type="button" aria-label={`Remove rule ${i + 1}`} onClick={() => setGeo((x) => x.filter((_, j) => j !== i))} className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><Trash2 className="size-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => setGeo((x) => [...x, { match: '', to: '' }])} className="inline-flex h-9 items-center gap-1.5 self-start rounded-md border border-border px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><Plus className="size-4" />Add a location rule</button>
          </div>
        </Step>

        <Step icon={Voicemail} title="Voicemail" purpose="What happens when nobody answers in time." summary={voicemailSummary} muted={!d.voicemail} {...step('voicemail')}>
          <Row label="Take a voicemail"><Toggle checked={d.voicemail} onChange={(v) => set('voicemail', v)} label="Voicemail" /></Row>
          {d.voicemail && <Field label="Greeting" hint="Spoken to the caller. Leave empty for the default."><textarea value={d.voicemail_greeting ?? ''} onChange={(e) => set('voicemail_greeting', e.target.value)} placeholder="Sorry we missed you. Leave your name and number after the tone." className={textareaCls} /></Field>}
        </Step>
      </div>

      <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-border bg-popover px-5 py-3">
        {dirty && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
        <Button onClick={() => void save()} disabled={!dirty || saving}>{saving ? 'Saving' : 'Save call flow'}</Button>
      </div>
    </div>
  )
}
