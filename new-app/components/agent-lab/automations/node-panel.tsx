'use client'

import { useEffect, useState } from 'react'
import { Copy, EyeOff, Eye, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { auto } from './api'
import { ConditionBuilder, type Condition } from './condition'
import { ConnectButton, useApp, useConnected } from './connect'
import { Block, SaveState, StepIO, useAutosave } from './panel-bits'
import { SchemaForm, TagInput, type JsonSchema } from './schema-form'
import type { Automation, Catalog, Step, StepRun } from './types'
import { Field, humanTool, inputCls, STEP_ICON, STEP_LABEL } from './ui'
import type { VarOpt } from './vars'

export type NodeActions = {
  patchNode: (id: string, patch: Record<string, unknown>) => Promise<unknown>
  patchPath: (id: string, idx: number, patch: Record<string, unknown>) => Promise<unknown>
  addPath: (id: string) => Promise<unknown>
  removePath: (id: string, idx: number) => Promise<unknown>
  remove: (id: string) => void
  duplicate: (id: string) => void
  ask: (s: Step) => void
  addInside: (id: string, path: number | 'else' | 'fallback') => void
  addAfter: (id: string) => void
}

type Cfg = Record<string, any>
type SetCfg = (p: Cfg) => void
type EP = { cfg: Cfg; set: SetCfg; vars: VarOpt[]; cat: Catalog | null; step: Step; auto: Automation }

const UNITS = ['minutes', 'hours', 'days', 'weeks']

function Num({ value, onChange, min = 0, className }: { value: unknown; onChange: (n: number) => void; min?: number; className?: string }) {
  return <input type="number" min={min} value={value === undefined || value === null ? '' : String(value)} onChange={(e) => onChange(Number(e.target.value))} className={cn(inputCls, 'w-24', className)} />
}

function smsInfo(body: string) {
  const plain = /[^\x00-\x7F]/.test(body)
  const per = plain ? 70 : 160
  return { len: body.length, parts: Math.max(1, Math.ceil(body.length / per)), unicode: plain }
}

function SmsEditor({ cfg, set, vars }: EP) {
  const body = String(cfg.body ?? '')
  const i = smsInfo(body)
  return (
    <Block title="Message" hint="Merge tags like first name fill in per person. Use the { } button to add one.">
      <TagInput value={body} onChange={(v) => set({ body: v })} vars={vars} multiline rows={5} placeholder="Hi {{contact.first_name|there}}, …" />
      <p className="text-meta text-muted-foreground tabular-nums">{i.len} characters · {i.parts} {i.parts === 1 ? 'text' : 'texts'}{i.unicode ? ' · special characters shorten each text' : ''}</p>
      <label className="flex items-start gap-3 rounded-lg border border-border p-3">
        <Switch checked={!!cfg.marketing} onCheckedChange={(c) => set({ marketing: c })} />
        <span>
          <span className="block text-sm font-medium">This is a marketing message</span>
          <span className="block text-meta text-muted-foreground">Adds the STOP footer and honours the frequency cap. Only you can turn marketing on for a live automation; your agent cannot.</span>
        </span>
      </label>
    </Block>
  )
}

function EmailEditor({ cfg, set, vars }: EP) {
  return (
    <Block title="Email" hint="Sent from your business address.">
      <Field label="Subject"><TagInput value={String(cfg.subject ?? '')} onChange={(v) => set({ subject: v })} vars={vars} /></Field>
      <Field label="Message"><TagInput value={String(cfg.body ?? '')} onChange={(v) => set({ body: v })} vars={vars} multiline rows={6} /></Field>
    </Block>
  )
}

function WaitEditor({ cfg, set, cat }: EP) {
  const mode = String(cfg.mode ?? 'duration')
  const anchors = (cat?.wait_modes.find((m) => m.mode === 'until_anchor')?.anchors ?? []) as { label: string; path: string }[]
  const events = (cat?.wait_modes.find((m) => m.mode === 'until_event')?.events ?? []) as { event: string; label: string }[]
  const offMin = (cfg.offset_minutes ?? 0) + (cfg.offset_hours ?? 0) * 60 + (cfg.offset_days ?? 0) * 1440
  const offUnit = cfg.offset_days !== undefined ? 'days' : cfg.offset_minutes !== undefined ? 'minutes' : 'hours'
  const offN = Math.abs(offUnit === 'days' ? cfg.offset_days ?? 0 : offUnit === 'minutes' ? cfg.offset_minutes ?? 0 : cfg.offset_hours ?? 0)
  const setOffset = (n: number, unit: string, before: boolean) => set({ offset_minutes: null, offset_hours: null, offset_days: null, [`offset_${unit}`]: (before ? -1 : 1) * n })
  const tm = Number(cfg.timeout_minutes ?? 0)
  const tUnit = tm && tm % 1440 === 0 ? 'days' : tm && tm % 60 === 0 ? 'hours' : 'minutes'
  const tN = tUnit === 'days' ? tm / 1440 : tUnit === 'hours' ? tm / 60 : tm
  const mult = (u: string) => (u === 'days' ? 1440 : u === 'hours' ? 60 : 1)
  return (
    <Block title="How long to wait">
      <select value={mode} onChange={(e) => set({ mode: e.target.value })} className={inputCls}>
        <option value="duration">For a set time</option>
        <option value="until_time">Until a time of day</option>
        <option value="until_anchor">Until before or after a date</option>
        <option value="until_event">Until something happens</option>
      </select>
      {mode === 'duration' && (
        <>
          <div className="flex items-center gap-2">
            <Num value={cfg.amount ?? 1} min={0} onChange={(n) => set({ amount: n })} />
            <select value={cfg.unit ?? 'days'} onChange={(e) => set({ unit: e.target.value })} className={cn(inputCls, 'flex-1')}>{UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</select>
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={!!cfg.window} onCheckedChange={(c) => set({ window: c ? { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' } : null })} />
            Then wait for working hours (weekdays 9 to 5)
          </label>
        </>
      )}
      {mode === 'until_time' && <Field label="At" hint="In your business time zone. If that time has passed today, it waits until tomorrow."><input type="time" value={cfg.at ?? '09:00'} onChange={(e) => set({ at: e.target.value })} className={inputCls} /></Field>}
      {mode === 'until_anchor' && (
        <>
          <Field label="Relative to"><select value={cfg.anchor ?? ''} onChange={(e) => set({ anchor: e.target.value })} className={inputCls}><option value="">Choose…</option>{anchors.map((a) => <option key={a.path} value={a.path}>{a.label}</option>)}</select></Field>
          <div className="flex items-center gap-2">
            <Num value={offN} onChange={(n) => setOffset(n, offUnit, offMin < 0)} />
            <select value={offUnit} onChange={(e) => setOffset(offN, e.target.value, offMin < 0)} className={cn(inputCls, 'w-28')}>{['minutes', 'hours', 'days'].map((u) => <option key={u} value={u}>{u}</option>)}</select>
            <select value={offMin < 0 ? 'before' : 'after'} onChange={(e) => setOffset(offN, offUnit, e.target.value === 'before')} className={cn(inputCls, 'flex-1')}><option value="before">before</option><option value="after">after</option></select>
          </div>
        </>
      )}
      {mode === 'until_event' && (
        <>
          <Field label="Until"><select value={cfg.event ?? ''} onChange={(e) => set({ event: e.target.value })} className={inputCls}><option value="">Choose…</option>{events.map((e) => <option key={e.event} value={e.event}>{e.label}</option>)}</select></Field>
          <Field label="Give up after" hint="After this the contact carries on. Branch on “wait timed out” to treat it differently.">
            <div className="flex items-center gap-2">
              <Num value={tN || ''} onChange={(n) => set({ timeout_minutes: n * mult(tUnit) })} />
              <select value={tUnit} onChange={(e) => set({ timeout_minutes: tN * mult(e.target.value) })} className={cn(inputCls, 'flex-1')}>{['minutes', 'hours', 'days'].map((u) => <option key={u} value={u}>{u}</option>)}</select>
            </div>
          </Field>
        </>
      )}
    </Block>
  )
}

function PathsEditor({ ep, actions }: { ep: EP; actions: NodeActions }) {
  const { step, vars, cat } = ep
  const split = step.type === 'split'
  const paths = (step.config.paths ?? []) as { id: string; name: string; condition?: Condition; weight?: number; steps?: Step[] }[]
  return (
    <Block title={split ? 'Groups' : 'Paths'} hint={split ? 'Each person goes down one group at random, in these proportions.' : 'The first path whose conditions match runs. Everyone else takes “Otherwise”.'}>
      <div className="flex flex-col gap-3">
        {paths.map((p, i) => (
          <PathCard key={p.id ?? i} p={p} i={i} split={split} vars={vars} cat={cat} stepId={step.id} actions={actions} />
        ))}
        {!split && (
          <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Otherwise</span> — everyone who matches none of the above.
            <button type="button" onClick={() => actions.addInside(step.id, 'else')} className="ml-2 text-primary hover:underline">Add a step</button>
          </div>
        )}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => void actions.addPath(step.id)} className="self-start max-md:h-11"><Plus className="size-3.5" />Add {split ? 'a group' : 'a path'}</Button>
    </Block>
  )
}

function PathCard({ p, i, split, vars, cat, stepId, actions }: { p: { name: string; condition?: Condition; weight?: number; steps?: Step[] }; i: number; split: boolean; vars: VarOpt[]; cat: Catalog | null; stepId: string; actions: NodeActions }) {
  const { val, update, state, flush } = useAutosave({ name: p.name, condition: p.condition, weight: p.weight }, (v) => actions.patchPath(stepId, i, v))
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3" id={`path-${i}`} onBlur={() => flush()}>
      <div className="flex items-center gap-2">
        <input value={val.name} onChange={(e) => update({ ...val, name: e.target.value })} className={cn(inputCls, 'flex-1 font-medium')} aria-label="Name" />
        {split && (
          <div className="flex items-center gap-1">
            <Num value={val.weight ?? 50} min={0} onChange={(n) => update({ ...val, weight: n })} className="w-20" />
            <span className="text-sm text-muted-foreground">%</span>
          </div>
        )}
        <button type="button" onClick={() => void actions.removePath(stepId, i)} aria-label="Remove path" className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive max-md:size-11"><Trash2 className="size-4" /></button>
      </div>
      {!split && <ConditionBuilder value={val.condition} onChange={(c) => update({ ...val, condition: c })} vars={vars} cat={cat} empty="No conditions: this path always matches." />}
      <div className="flex items-center justify-between">
        <SaveState state={state} />
        <button type="button" onClick={() => actions.addInside(stepId, i)} className="ml-auto text-[13px] font-medium text-primary hover:underline max-md:min-h-11">Add a step to this path</button>
      </div>
    </div>
  )
}

function AppActionEditor({ cfg, set, vars, step }: EP) {
  const conn = useConnected()
  const appRow = useApp(String(cfg.toolkit ?? ''))
  const [schema, setSchema] = useState<{ name?: string; description?: string; input_parameters?: JsonSchema } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const tool = String(cfg.tool ?? '')
  const toolkit = String(cfg.toolkit ?? '')
  useEffect(() => {
    if (!tool) return
    setErr(null)
    auto<{ schema: typeof schema }>(`composio/schema?tool=${encodeURIComponent(tool)}`).then((d) => setSchema(d.schema)).catch((e) => setErr(e.message))
  }, [tool])
  let args: Record<string, unknown> = {}
  if (cfg.arguments && typeof cfg.arguments === 'object') args = cfg.arguments
  else if (typeof cfg.arguments === 'string') {
    try { args = JSON.parse(cfg.arguments) } catch { args = {} }
  }
  return (
    <>
      <Block title={humanTool(schema?.name, tool, toolkit)} hint={schema?.description || `${appRow?.name ?? toolkit}`}>
        {!conn.isConnected(toolkit) && conn.ready && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/10 p-3">
            <p className="text-sm text-warning-foreground">Connect {appRow?.name ?? toolkit} to run this. It uses your own account.</p>
            <ConnectButton app={appRow ?? { slug: toolkit, name: toolkit, connect: 'one_click' }} onDone={conn.reload} />
          </div>
        )}
        {err && <p className="text-sm text-destructive">{err}</p>}
        {!schema && !err && <div className="h-24 animate-pulse rounded-lg bg-muted" />}
        {schema && <SchemaForm schema={schema.input_parameters} value={args} onChange={(a) => set({ arguments: a })} vars={vars} showErrors />}
      </Block>
      <Block title="Keep the result" hint="Saves what came back so later steps can use it as a value.">
        <Field label="Save as"><input value={String(cfg.save_as ?? '')} onChange={(e) => set({ save_as: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_') })} placeholder="post" className={inputCls} /></Field>
      </Block>
      <p className="hidden">{step.id}</p>
    </>
  )
}

function AgentEditor({ cfg, set, vars }: EP) {
  return (
    <Block title="What the agent should do" hint="Write it like you would to a person. Your regular agent runs it with all its tools: it can browse the web, search, use your connected apps, a terminal on servers you have set up, email and more.">
      <TagInput value={String(cfg.prompt ?? '')} onChange={(v) => set({ prompt: v })} vars={vars} multiline rows={8} placeholder="Check the three competitor pricing pages and tell me if anything changed." />
      <p className="text-meta text-muted-foreground">Flights and trips are research and browser work: the agent can look and compare, but never books without your yes.</p>
    </Block>
  )
}

function FieldsEditor({ cfg, set, vars, cat, step }: EP) {
  const def = cat?.steps.find((s) => s.type === step.type)
  if (!def) return null
  return (
    <Block title={def.label} hint={def.description}>
      {def.fields.map((f) => {
        if (f.kind === 'toggle') return <label key={f.key} className="flex items-center gap-3 text-sm"><Switch checked={!!cfg[f.key]} onCheckedChange={(c) => set({ [f.key]: c })} />{f.label}</label>
        if (f.kind === 'select') return <Field key={f.key} label={f.label}><select value={String(cfg[f.key] ?? '')} onChange={(e) => set({ [f.key]: e.target.value })} className={inputCls}>{(f.options ?? []).map((o: any) => { const v = typeof o === 'string' ? o : o.value; const l = typeof o === 'string' ? o : o.label; return <option key={v} value={v}>{l}</option> })}</select></Field>
        if (f.kind === 'number') return <Field key={f.key} label={f.label}><Num value={cfg[f.key]} onChange={(n) => set({ [f.key]: n })} className="w-32" /></Field>
        return <Field key={f.key} label={f.label}><TagInput value={String(cfg[f.key] ?? '')} onChange={(v) => set({ [f.key]: v })} vars={vars} multiline={f.kind === 'textarea'} rows={4} /></Field>
      })}
      {['ai', 'formatter', 'webhook'].includes(step.type) && (
        <p className="text-meta text-muted-foreground">Later steps can use the result as {'{{vars.<save as>}}'} or {'{{steps.' + step.id + '.output}}'}.</p>
      )}
    </Block>
  )
}

export function NodePanel({ step, autoDef, cat, vars, runs, actions, onClose, focusPath }: {
  step: Step; autoDef: Automation; cat: Catalog | null; vars: VarOpt[]; runs: StepRun[]; actions: NodeActions; onClose: () => void; focusPath?: number | string | null
}) {
  const clean = (c: Cfg) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'paths' && k !== 'else'))
  const { val, update, state, flush } = useAutosave<Cfg>(clean(step.config), async (v) => {
    const base = clean(step.config)
    const patch: Cfg = {}
    for (const k of new Set([...Object.keys(base), ...Object.keys(v)])) if (JSON.stringify(base[k]) !== JSON.stringify(v[k])) patch[k] = v[k] === undefined ? null : v[k]
    if (Object.keys(patch).length) await actions.patchNode(step.id, { config: patch })
  })
  const name = useAutosave<string>(step.name ?? '', (n) => actions.patchNode(step.id, { name: n }))
  useEffect(() => {
    if (focusPath !== null && focusPath !== undefined) document.getElementById(`path-${focusPath}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focusPath, step.id])
  const set: SetCfg = (p) => update((c) => ({ ...c, ...p }))
  const ep: EP = { cfg: val, set, vars, cat, step, auto: autoDef }
  const Icon = STEP_ICON[step.type]
  const enabled = step.enabled !== false
  const container = ['branch', 'split', 'loop'].includes(step.type)
  const body = (() => {
    switch (step.type) {
      case 'sms': return <SmsEditor {...ep} />
      case 'email': return <EmailEditor {...ep} />
      case 'wait': return <WaitEditor {...ep} />
      case 'branch':
      case 'split': return <PathsEditor ep={ep} actions={actions} />
      case 'filter': return <Block title="Only continue if" hint="Anyone who does not match stops here."><ConditionBuilder value={val.condition} onChange={(c) => set({ condition: c })} vars={vars} cat={cat} /></Block>
      case 'app_action': return <AppActionEditor {...ep} />
      case 'agent': return <AgentEditor {...ep} />
      case 'loop': return (<><FieldsEditor {...ep} /><Block title="Steps for each item"><Button type="button" variant="outline" size="sm" onClick={() => actions.addInside(step.id, 0)} className="self-start max-md:h-11"><Plus className="size-3.5" />Add a step inside the loop</Button></Block></>)
      default: return <FieldsEditor {...ep} />
    }
  })()
  return (
    <div className="flex h-full flex-col bg-card" data-testid="node-panel" onBlur={() => { flush(); name.flush() }}>
      <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">{Icon && <Icon className="size-4.5" />}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{STEP_LABEL[step.type] ?? step.type}</p>
          <input value={name.val} onChange={(e) => name.update(e.target.value)} placeholder={`Name this step (optional)`} className="w-full truncate bg-transparent text-sm font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground" aria-label="Step name" />
        </div>
        <SaveState state={state === 'idle' ? name.state : state} />
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11"><X className="size-4" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {body}
        {!container && step.type !== 'end' && (
          <Block title="If this step fails" hint="Failed steps stop the run by default so nothing half-happens quietly.">
            <select value={step.on_error ?? 'stop'} onChange={(e) => void actions.patchNode(step.id, { on_error: e.target.value })} className={inputCls}>
              <option value="stop">Stop and tell me</option>
              <option value="continue">Keep going with the next step</option>
              <option value="fallback">Run a fallback step</option>
            </select>
            {step.on_error === 'fallback' && <Button type="button" variant="outline" size="sm" onClick={() => actions.addInside(step.id, 'fallback')} className="self-start max-md:h-11"><Plus className="size-3.5" />Add a fallback step</Button>}
          </Block>
        )}
        {container && <Block title="After everything above"><Button type="button" variant="outline" size="sm" onClick={() => actions.addAfter(step.id)} className="self-start max-md:h-11"><Plus className="size-3.5" />Add a step after this</Button></Block>}
        <StepIO runs={runs} />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
        <Button type="button" size="sm" variant="outline" onClick={() => actions.ask(step)} className="max-md:h-11"><Sparkles className="size-3.5 text-primary" />Change with agent</Button>
        <div className="ml-auto flex items-center gap-1">
          <Button type="button" size="icon" variant="ghost" title="Duplicate" aria-label="Duplicate this step" onClick={() => actions.duplicate(step.id)} className="max-md:size-11"><Copy className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" title={enabled ? 'Turn off (skip this step)' : 'Turn on'} aria-label={enabled ? 'Turn this step off' : 'Turn this step on'} onClick={() => void actions.patchNode(step.id, { enabled: !enabled })} className="max-md:size-11">{enabled ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button>
          <Button type="button" size="icon" variant="destructive" title="Delete" aria-label="Delete this step" onClick={() => actions.remove(step.id)} className="max-md:size-11"><Trash2 className="size-4" /></Button>
        </div>
      </div>
    </div>
  )
}

