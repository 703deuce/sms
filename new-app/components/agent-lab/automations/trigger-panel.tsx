'use client'

import { useEffect, useState } from 'react'
import { Plus, Repeat, Sparkles, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { auto } from './api'
import { ConditionBuilder, type Condition } from './condition'
import { useApp, useConnected } from './connect'
import { Block, SaveState, useAutosave } from './panel-bits'
import { SchemaForm, type JsonSchema } from './schema-form'
import type { Automation, Catalog, Trigger } from './types'
import { Field, inputCls, KIND_CHIP, triggerIcon } from './ui'
import type { VarOpt } from './vars'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// Same zone list as the texting pages (sms/campaign-shared TIMEZONES).
const ZONES = [
  { id: 'America/New_York', label: 'Eastern (ET)' },
  { id: 'America/Chicago', label: 'Central (CT)' },
  { id: 'America/Denver', label: 'Mountain (MT)' },
  { id: 'America/Phoenix', label: 'Arizona (MST)' },
  { id: 'America/Los_Angeles', label: 'Pacific (PT)' },
  { id: 'America/Anchorage', label: 'Alaska (AKT)' },
  { id: 'Pacific/Honolulu', label: 'Hawaii (HT)' },
  { id: 'UTC', label: 'UTC' },
]

function cfgToSchema(fields: { name: string; type?: string; description?: string; default?: unknown }[] | undefined, required?: string[]): JsonSchema {
  const properties: JsonSchema['properties'] = {}
  for (const f of fields ?? []) properties![f.name] = { type: (f.type as string) ?? 'string', description: f.description, default: f.default, title: f.name }
  return { properties, required: Array.isArray(required) ? required : [] }
}

function AppEvent({ t, set, vars }: { t: Trigger; set: (p: Trigger) => void; vars: VarOpt[] }) {
  const conn = useConnected()
  const appRow = useApp(String(t.toolkit ?? ''))
  const [pollSchema, setPollSchema] = useState<JsonSchema | null>(null)
  const [trigs, setTrigs] = useState<{ slug: string; name: string; description: string; config_fields?: any[]; required?: string[] }[]>([])
  const [notSup, setNotSup] = useState<{ slug: string; name: string }[]>([])
  const [sugg, setSugg] = useState<{ poll_tool: string; items_path: string; id_path: string } | null>(null)
  useEffect(() => {
    if (t.mode === 'poll' && t.poll_tool) auto<{ schema: { input_parameters?: JsonSchema } }>(`composio/schema?tool=${encodeURIComponent(t.poll_tool)}`).then((d) => setPollSchema(d.schema?.input_parameters ?? null)).catch(() => setPollSchema(null))
    if (t.toolkit) auto<{ items: typeof trigs; not_supported?: typeof notSup; poll_suggestion?: typeof sugg }>(`composio/triggers?toolkit=${encodeURIComponent(t.toolkit)}`).then((d) => { setTrigs(d.items ?? []); setNotSup(d.not_supported ?? []); setSugg(d.poll_suggestion ?? null) }).catch(() => { setTrigs([]); setNotSup([]); setSugg(null) })
  }, [t.mode, t.poll_tool, t.toolkit])
  const cur = trigs.find((x) => x.slug === t.trigger_slug)
  const contact = (t.contact ?? {}) as Record<string, string>
  return (
    <>
      {!conn.isConnected(String(t.toolkit)) && conn.ready && (
        <Block title="Not connected">
          <div className="rounded-lg border border-warning/30 bg-warning/10 p-3">
            <p className="text-sm text-warning-foreground">{appRow?.name ?? String(t.toolkit)} isn’t connected right now, so this can’t watch it yet. Connections are managed on the Connections page — once it’s connected there, this trigger works as it is.</p>
          </div>
        </Block>
      )}
      {t.mode === 'native' ? (
        <>
          <Block title={cur?.name ?? String(t.trigger_slug)} hint={cur?.description || 'The app tells us the moment this happens.'}>
            <SchemaForm schema={cfgToSchema(cur?.config_fields, cur?.required)} value={(t.trigger_config ?? {}) as Record<string, unknown>} onChange={(c) => set({ ...t, trigger_config: c })} vars={vars} />
          </Block>
          {notSup.length > 0 && (
            <p className="text-meta text-muted-foreground">Not supported yet: {notSup.map((x) => x.name).join(', ')} — these need setup on the provider’s side.</p>
          )}
          <ContactMatch t={t} set={set} contact={contact} />
        </>
      ) : (
        <>
          <Block title="What to watch" hint="This app has no live event for this, so your agent checks the list every few minutes and starts for each new item. The first check only remembers what is already there.">
            {sugg && !t.poll_tool && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3">
                <p className="flex-1 text-sm text-muted-foreground">Suggested check for this app: <span className="font-medium text-foreground">{sugg.poll_tool}</span></p>
                <Button type="button" size="sm" variant="outline" onClick={() => set({ ...t, poll_tool: sugg.poll_tool, items_path: sugg.items_path, id_path: sugg.id_path })}>Use this check</Button>
              </div>
            )}
            {pollSchema && <SchemaForm schema={pollSchema} value={(t.poll_args ?? {}) as Record<string, unknown>} onChange={(c) => set({ ...t, poll_args: c })} vars={vars} />}
            <Field label="Check every">
              <NativeSelect value={t.interval_minutes ?? 5} onChange={(e) => set({ ...t, interval_minutes: Number(e.target.value) })} className={inputCls}>
                {[5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{m === 60 ? 'hour' : `${m} minutes`}</option>)}
              </NativeSelect>
            </Field>
          </Block>
          <Block title="Reading each item" hint="Where to find things in each item the app returns. Leave blank if you are not sure and ask your agent to fill it in.">
            <div className="grid grid-cols-2 gap-3">
              <Field label="List is at"><Input value={String(t.items_path ?? '')} onChange={(e) => set({ ...t, items_path: e.target.value })} placeholder="data.leads" className={inputCls} /></Field>
              <Field label="Unique id is"><Input value={String(t.id_path ?? 'id')} onChange={(e) => set({ ...t, id_path: e.target.value })} placeholder="id" className={inputCls} /></Field>
            </div>
          </Block>
          <ContactMatch t={t} set={set} contact={contact} />
        </>
      )}
    </>
  )
}

/**
 * F-AUTO-APPCONTACT: the engine turns each app item into a contact from trigger.contact.{phone,email,name} (paths in
 * the item), finding or creating the contact, in both live-event and checking modes. Only Phone and Name were shown,
 * and only in checking mode, so live-event automations could never match a contact.
 */
function ContactMatch({ t, set, contact }: { t: Trigger; set: (p: Trigger) => void; contact: Record<string, string> }) {
  const put = (k: 'phone' | 'email' | 'name', v: string) => set({ ...t, contact: { ...contact, [k]: v } })
  return (
    <Block title="Who it is about" hint="Where each item keeps the person’s phone, email or name. Your agent finds that contact, or adds them, so text, email and contact steps know who to act on. Leave all blank if this automation has no contact steps.">
      <div className="grid grid-cols-2 gap-3" data-testid="contact-match">
        <Field label="Phone is"><Input value={contact.phone ?? ''} onChange={(e) => put('phone', e.target.value)} placeholder="phone_number" className={inputCls} /></Field>
        <Field label="Email is"><Input value={contact.email ?? ''} onChange={(e) => put('email', e.target.value)} placeholder="email" className={inputCls} /></Field>
        <Field label="Name is"><Input value={contact.name ?? ''} onChange={(e) => put('name', e.target.value)} placeholder="full_name" className={inputCls} /></Field>
      </div>
    </Block>
  )
}

function Schedule({ t, set }: { t: Trigger; set: (p: Trigger) => void }) {
  const freq = t.frequency ?? 'daily'
  const none = !!t.audience?.none
  const days: number[] = t.days ?? [1, 2, 3, 4, 5]
  return (
    <Block title="When it runs">
      <div className="grid grid-cols-2 gap-3">
        <Field label="How often">
          <NativeSelect value={freq} onChange={(e) => set({ ...t, frequency: e.target.value })} className={inputCls}>
            <option value="daily">Every day</option><option value="weekly">Certain weekdays</option><option value="monthly">Once a month</option>
          </NativeSelect>
        </Field>
        <Field label="At"><Input type="time" value={t.at ?? '09:00'} onChange={(e) => set({ ...t, at: e.target.value })} className={inputCls} /></Field>
      </div>
      {freq === 'weekly' && (
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((d, i) => {
            const on = days.includes(i + 1)
            return <Button variant="custom" key={d} type="button" onClick={() => set({ ...t, days: on ? days.filter((x) => x !== i + 1) : [...days, i + 1].sort() })} className={cn('h-9 rounded-md border px-3 text-sm font-medium transition-colors max-md:h-11', on ? 'border-primary bg-accent text-accent-foreground' : 'border-border text-muted-foreground hover:text-foreground')}>{d}</Button>
          })}
        </div>
      )}
      {freq === 'monthly' && <Field label="Day of the month"><Input type="number" min={1} max={28} value={t.day_of_month ?? 1} onChange={(e) => set({ ...t, day_of_month: Number(e.target.value) })} className={cn(inputCls, 'w-24')} /></Field>}
      <label className="flex items-start gap-3 rounded-lg border border-border p-3">
        <Switch checked={none} onCheckedChange={(c) => set({ ...t, audience: c ? { none: true } : {} })} />
        <span>
          <span className="block text-sm font-medium">Run once, not for each contact</span>
          <span className="block text-meta text-muted-foreground">For jobs like “check a website” or “weekly report”. Texts and contact steps need someone to send to, so use this with agent, notify, app and AI steps.</span>
        </span>
      </label>
      {!none && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Only contacts tagged"><Input value={t.audience?.tag ?? ''} onChange={(e) => set({ ...t, audience: { ...t.audience, tag: e.target.value || undefined } })} placeholder="any" className={inputCls} /></Field>
          <Field label="Only this stage">
            <NativeSelect value={t.audience?.lifecycle ?? ''} onChange={(e) => set({ ...t, audience: { ...t.audience, lifecycle: e.target.value || undefined } })} className={inputCls}>
              <option value="">Anyone</option>{['lead', 'prospect', 'customer', 'past'].map((x) => <option key={x} value={x}>{x}</option>)}
            </NativeSelect>
          </Field>
        </div>
      )}
    </Block>
  )
}

export function TriggerPanel({ autoDef, label, cat, vars, onPatch, onChange, onAsk, onClose, onLive }: {
  autoDef: Automation; label?: string; cat: Catalog | null; vars: VarOpt[]; onPatch: (p: Record<string, unknown>) => Promise<unknown>; onChange: () => void; onAsk: () => void; onClose: () => void
  /** The panel's in-progress trigger, reported up on every change so the trigger node's face can show it before the autosave lands (same pattern as NodePanel). */
  onLive?: (info: { id: string; config: Record<string, any>; dirty: boolean } | null) => void
}) {
  const { val: t, update, state, flush } = useAutosave<Trigger>(autoDef.trigger, (v) => onPatch({ trigger: v }))
  const liveDirty = JSON.stringify(t) !== JSON.stringify(autoDef.trigger)
  useEffect(() => { onLive?.({ id: 'trigger', config: t as unknown as Record<string, any>, dirty: liveDirty }) }, [onLive, t, liveDirty])
  useEffect(() => () => { onLive?.(null) }, [onLive])
  const def = cat?.triggers.find((x) => x.type === t.type)
  const TIcon = triggerIcon(t.type)
  const filterFields = ((def as unknown as { data_fields?: { key: string; label: string }[] })?.data_fields ?? []).map((f) => ({ tag: f.key, label: f.label }))
  const canFilter = !['manual', 'schedule', 'app_event', 'webhook.received'].includes(t.type)
  const set = (p: Trigger) => update(p)
  return (
    <div className="flex h-full flex-col bg-card" data-testid="trigger-panel" onBlur={() => flush()}>
      <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <span className={cn('grid size-10 shrink-0 place-items-center', KIND_CHIP.start)}><TIcon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Starts when</p>
          <p className="truncate text-sm font-semibold">{t.type === 'app_event' && label ? label.replace(/^When /, '') .replace(/^./, (c) => c.toUpperCase()) : def?.label ?? t.type}</p>
        </div>
        <SaveState state={state} />
        <Button variant="custom" type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11"><X className="size-4" /></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Block title="What starts it" hint={def?.description}>
          <Button type="button" variant="outline" size="sm" onClick={onChange} className="self-start max-md:h-11"><Repeat className="size-3.5" />Change what starts it</Button>
        </Block>
        {t.type === 'schedule' && <Schedule t={t} set={set} />}
        {t.type === 'app_event' && <AppEvent t={t} set={set} vars={vars} />}
        {t.type === 'webhook.received' && (
          <Block title="Webhook address" hint="Another app posts JSON to this address to start it. The address is secret; anyone with it can start this automation.">
            {t.token ? <code className="rounded-lg bg-muted p-2.5 text-[12px] break-all">{typeof window !== 'undefined' ? window.location.origin : ''}/api/hooks/automations/{String(t.token)}</code> : <p className="text-sm text-muted-foreground">The address appears here once the automation is saved.</p>}
          </Block>
        )}
        {canFilter && (
          <Block title="Only when" hint="Leave empty to start for every one. For example, a text that contains a keyword.">
            <ConditionBuilder value={t.when as Condition | undefined} onChange={(c) => set({ ...t, when: c })} vars={vars} cat={cat} fields={filterFields} empty="Starts every time." />
          </Block>
        )}
        {(def as unknown as { data_fields?: unknown[] })?.data_fields?.length ? (
          <Block title="What later steps can use">
            <ul className="flex flex-col gap-1 text-sm">{filterFields.map((f) => <li key={f.tag} className="flex justify-between gap-3"><span>{f.label}</span><code className="text-[11px] text-muted-foreground">{f.tag}</code></li>)}</ul>
          </Block>
        ) : null}
      </div>
      <div className="flex items-center gap-2 border-t border-border px-5 py-3">
        <Button type="button" size="sm" variant="outline" onClick={onAsk} className="max-md:h-11"><Sparkles className="size-3.5 text-primary" />Change with agent</Button>
        <Button type="button" size="sm" onClick={() => { flush(); onClose() }} className="ml-auto max-md:h-11">Done</Button>
      </div>
    </div>
  )
}

export function SettingsPanel({ autoDef, cat, vars, onPatch, onClose }: { autoDef: Automation; cat: Catalog | null; vars: VarOpt[]; onPatch: (p: Record<string, unknown>) => Promise<unknown>; onClose: () => void }) {
  const init = { reentry: autoDef.reentry, reentry_days: autoDef.reentry_days, freq_hours: autoDef.freq_hours, quiet: autoDef.quiet ?? {}, tz: autoDef.tz ?? '', exit: autoDef.exit ?? [], description: autoDef.description ?? '', stop_on_response: autoDef.stop_on_response ?? false, concurrency: autoDef.concurrency ?? 'allow' }
  const { val, update, state, flush } = useAutosave(init, (v) => onPatch(v))
  const exits = cat?.exit_events ?? []
  return (
    <div className="flex h-full flex-col bg-card" data-testid="settings-panel" onBlur={() => flush()}>
      <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold">Settings</p><p className="text-meta text-muted-foreground">Who can enter, when it may send, when it stops.</p></div>
        <SaveState state={state} />
        <Button variant="custom" type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11"><X className="size-4" /></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Block title="What it is for"><Textarea value={val.description} onChange={(e) => update({ ...val, description: e.target.value })} rows={2} className="w-full rounded-[var(--radius-control)] border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary max-md:text-base" /></Block>
        <Block title="Can the same person enter again?">
          <NativeSelect value={val.reentry} onChange={(e) => update({ ...val, reentry: e.target.value as Automation['reentry'] })} className={inputCls}>{(cat?.reentry ?? []).map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</NativeSelect>
          {val.reentry === 'after_days' && <div className="flex items-center gap-2 text-sm">After <Input type="number" min={1} value={val.reentry_days} onChange={(e) => update({ ...val, reentry_days: Number(e.target.value) })} className={cn(inputCls, 'w-20')} /> days</div>}
          <label className="flex items-start gap-3 rounded-lg border border-border p-3">
            <Switch checked={val.concurrency === 'one_per_contact'} onCheckedChange={(c) => update({ ...val, concurrency: c ? 'one_per_contact' : 'allow' })} />
            <span>
              <span className="block text-sm font-medium">One run at a time per person</span>
              <span className="block text-meta text-muted-foreground">If they start this again while a run is still going, the new start is skipped instead of piling up.</span>
            </span>
          </label>
          <label className="flex items-start gap-3 rounded-lg border border-border p-3">
            <Switch checked={!!val.stop_on_response} onCheckedChange={(c) => update({ ...val, stop_on_response: c })} />
            <span>
              <span className="block text-sm font-medium">Stop when they reply</span>
              <span className="block text-meta text-muted-foreground">Any reply from the person ends their run right away, whatever step it is on. The classic for follow-up sequences.</span>
            </span>
          </label>
        </Block>
        <Block title="Quiet hours" hint="Texts wait until the window ends. Leave empty to send any time.">
          <div className="grid grid-cols-2 gap-3">
            <Field label="No texts from"><Input type="time" value={val.quiet.start ?? ''} onChange={(e) => update({ ...val, quiet: { ...val.quiet, start: e.target.value || undefined } })} className={inputCls} /></Field>
            <Field label="Until"><Input type="time" value={val.quiet.end ?? ''} onChange={(e) => update({ ...val, quiet: { ...val.quiet, end: e.target.value || undefined } })} className={inputCls} /></Field>
          </div>
          <Field label="At most one marketing text every" hint="Hours. 0 means no limit."><Input type="number" min={0} value={val.freq_hours} onChange={(e) => update({ ...val, freq_hours: Number(e.target.value) })} className={cn(inputCls, 'w-24')} /></Field>
          <Field label="Timezone" hint="Quiet hours and schedules for this automation use this zone.">
            <NativeSelect value={val.tz} onChange={(e) => update({ ...val, tz: e.target.value })} className={inputCls} aria-label="Timezone">
              <option value="">Business default</option>
              {ZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
              {val.tz && !ZONES.some((z) => z.id === val.tz) && <option value={val.tz}>{val.tz}</option>}
            </NativeSelect>
          </Field>
        </Block>
        <Block title="Stop when" hint="Anyone running this stops the moment one of these happens.">
          {val.exit.map((x, i) => (
            <div key={i} className="flex items-center gap-2">
              <NativeSelect value={x.event} onChange={(e) => update({ ...val, exit: val.exit.map((y, j) => (j === i ? { ...y, event: e.target.value, label: exits.find((z: any) => z.event === e.target.value)?.label ?? y.label } : y)) })} className={cn(inputCls, 'flex-1')}>
                {exits.map((e: any) => <option key={e.event} value={e.event}>{e.label}</option>)}
              </NativeSelect>
              <Button variant="custom" type="button" onClick={() => update({ ...val, exit: val.exit.filter((_, j) => j !== i) })} aria-label="Remove" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11"><Trash2 className="size-4" /></Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => update({ ...val, exit: [...val.exit, { event: 'message.received', label: 'They reply', same_record: false }] })} className="self-start max-md:h-11"><Plus className="size-3.5" />Add a stop rule</Button>
        </Block>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
        <Button type="button" size="sm" onClick={() => { flush(); onClose() }} className="max-md:h-11">Done</Button>
      </div>
      <p className="hidden">{vars.length}</p>
    </div>
  )
}
