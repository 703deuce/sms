'use client'

import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, EyeOff, Eye, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { auto } from './api'
import { ConditionBuilder, type Condition } from './condition'
import { useApp, useConnected } from './connect'
import { Block, SaveState, StepIO, useAutosave } from './panel-bits'
import { SchemaForm, TagInput, type JsonSchema } from './schema-form'
import { onErrorMode, onErrorRetry, type Automation, type Catalog, type Step, type StepRun, type WaitExit } from './types'
import { areaCls, Field, humanTool, inputCls, KIND_CHIP, stepIcon, stepKind, stepLabel } from './ui'
import { appEventWithoutContact, CONTACT_STEPS, flatten, type VarOpt } from './vars'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'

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
  /** Reorder within the step's own list (the service's move endpoint, or a whole-def write for wait exits). */
  move: (id: string, dir: 'up' | 'down') => void
  canMove: (id: string) => { up: boolean; down: boolean }
  /** Add a step into one of a wait step's outcome exits (keyed by exit index). */
  addInsideExit: (id: string, exitIdx: number) => void
  /** Remove a step that lives inside a wait exit (node endpoints don't address exits yet). */
  removeStep: (id: string) => void
}

type Cfg = Record<string, any>
type SetCfg = (p: Cfg) => void
type EP = { cfg: Cfg; set: SetCfg; vars: VarOpt[]; cat: Catalog | null; step: Step; auto: Automation; actions?: NodeActions }

const UNITS = ['minutes', 'hours', 'days', 'weeks']

function Num({ value, onChange, min = 0, className }: { value: unknown; onChange: (n: number) => void; min?: number; className?: string }) {
  return <Input type="number" min={min} value={value === undefined || value === null ? '' : String(value)} onChange={(e) => onChange(Number(e.target.value))} className={cn(inputCls, 'w-24', className)} />
}

function smsInfo(body: string) {
  const plain = /[^\x00-\x7F]/.test(body)
  const per = plain ? 70 : 160
  return { len: body.length, parts: Math.max(1, Math.ceil(body.length / per)), unicode: plain }
}

/**
 * The message as it lands on a phone (the SlickText pattern): a phone frame
 * with the bubble filled in, merge tags resolved to samples or their own
 * fallback, so the writer reads the real sentence instead of template
 * syntax. Display only — nothing here is sent or saved.
 */
function PhonePreview({ body }: { body: string }) {
  const sample = (body.trim() || 'Your message will appear here…').replace(
    /\{\{\s*([^}|]+?)\s*(?:\|([^}]*))?\}\}/g,
    (_m, path: string, fb?: string) => {
      if (fb && fb.trim()) return fb.trim()
      const p = path.trim().toLowerCase()
      if (p.endsWith('first_name')) return 'Alex'
      if (p.endsWith('last_name')) return 'Taylor'
      if (p.includes('business') || p.includes('company')) return 'Your business'
      if (p.endsWith('name')) return 'Alex Taylor'
      return '···'
    },
  )
  return (
    <div className="mx-auto w-52 rounded-[1.9rem] border border-border bg-muted/40 p-2 shadow-xs" aria-label="Preview of the text on a phone">
      <div className="rounded-[1.5rem] bg-card px-3 pt-2 pb-3">
        <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-muted" />
        <p className="mb-1.5 text-center text-[10px] font-medium tracking-wide text-muted-foreground uppercase">Text message</p>
        <div className="max-w-[92%] rounded-2xl rounded-bl-md bg-muted px-2.5 py-2 text-[12px] leading-snug break-words whitespace-pre-wrap">{sample}</div>
      </div>
    </div>
  )
}

function SmsEditor({ cfg, set, vars }: EP) {
  const body = String(cfg.body ?? '')
  const i = smsInfo(body)
  return (
    <Block title="Message" hint="Merge tags like first name fill in per person. Use the { } button to add one.">
      <TagInput value={body} onChange={(v) => set({ body: v })} vars={vars} multiline rows={5} placeholder="Hi {{contact.first_name|there}}, …" />
      <PhonePreview body={body} />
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

function WaitEditor({ cfg, set, cat, vars, step, actions }: EP) {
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
      <NativeSelect value={mode} onChange={(e) => set({ mode: e.target.value })} className={inputCls}>
        <option value="duration">For a set time</option>
        <option value="until_time">Until a time of day</option>
        <option value="until_anchor">Until before or after a date</option>
        <option value="until_event">Until something happens</option>
        <option value="until_condition">Until a condition is true</option>
      </NativeSelect>
      {mode === 'duration' && (
        <>
          <div className="flex items-center gap-2">
            <Num value={cfg.amount ?? 1} min={0} onChange={(n) => set({ amount: n })} />
            <NativeSelect value={cfg.unit ?? 'days'} onChange={(e) => set({ unit: e.target.value })} className={cn(inputCls, 'flex-1')}>{UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</NativeSelect>
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={!!cfg.window} onCheckedChange={(c) => set({ window: c ? { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' } : null })} />
            Then wait for working hours (weekdays 9 to 5)
          </label>
        </>
      )}
      {mode === 'until_time' && <Field label="At" hint="In your business time zone. If that time has passed today, it waits until tomorrow."><Input type="time" value={cfg.at ?? '09:00'} onChange={(e) => set({ at: e.target.value })} className={inputCls} /></Field>}
      {mode === 'until_anchor' && (
        <>
          <Field label="Relative to"><NativeSelect value={cfg.anchor ?? ''} onChange={(e) => set({ anchor: e.target.value })} className={inputCls}><option value="">Choose…</option>{anchors.map((a) => <option key={a.path} value={a.path}>{a.label}</option>)}</NativeSelect></Field>
          <div className="flex items-center gap-2">
            <Num value={offN} onChange={(n) => setOffset(n, offUnit, offMin < 0)} />
            <NativeSelect value={offUnit} onChange={(e) => setOffset(offN, e.target.value, offMin < 0)} className={cn(inputCls, 'w-28')}>{['minutes', 'hours', 'days'].map((u) => <option key={u} value={u}>{u}</option>)}</NativeSelect>
            <NativeSelect value={offMin < 0 ? 'before' : 'after'} onChange={(e) => setOffset(offN, offUnit, e.target.value === 'before')} className={cn(inputCls, 'flex-1')}><option value="before">before</option><option value="after">after</option></NativeSelect>
          </div>
        </>
      )}
      {mode === 'until_event' && (
        <>
          <Field label="Until"><NativeSelect value={cfg.event ?? ''} onChange={(e) => set({ event: e.target.value })} className={inputCls}><option value="">Choose…</option>{events.map((e) => <option key={e.event} value={e.event}>{e.label}</option>)}</NativeSelect></Field>
          <Field label="Give up after" hint="After this the contact carries on — or takes the “Timed out” outcome below, if you add steps there.">
            <div className="flex items-center gap-2">
              <Num value={tN || ''} onChange={(n) => set({ timeout_minutes: n * mult(tUnit) })} />
              <NativeSelect value={tUnit} onChange={(e) => set({ timeout_minutes: tN * mult(e.target.value) })} className={cn(inputCls, 'flex-1')}>{['minutes', 'hours', 'days'].map((u) => <option key={u} value={u}>{u}</option>)}</NativeSelect>
            </div>
          </Field>
        </>
      )}
      {mode === 'until_condition' && (
        <>
          <div>
            <p className="mb-2 text-[13px] font-medium">Keep waiting until</p>
            <ConditionBuilder value={cfg.condition} onChange={(c) => set({ condition: c })} vars={vars} cat={cat} empty="No conditions yet: add one, or this wait never ends on its own." />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Check every (minutes)" hint="How often the condition is re-checked."><Num value={cfg.poll_minutes ?? 15} min={1} onChange={(n) => set({ poll_minutes: n })} className="w-full" /></Field>
            <Field label="Give up after (minutes)" hint="0 means wait as long as it takes."><Num value={cfg.timeout_minutes ?? 0} min={0} onChange={(n) => set({ timeout_minutes: n })} className="w-full" /></Field>
          </div>
        </>
      )}
      {(mode === 'until_event' || mode === 'until_condition') && actions && <WaitExits cfg={cfg} set={set} step={step} actions={actions} mode={mode} />}
    </Block>
  )
}

/**
 * Outcome exits for event/condition waits: the steps that run when the wait
 * ends each way, instead of everyone simply carrying on. Stored on the wait's
 * config as exits:[{key, steps}] — the engine resumes into the matching exit.
 */
function WaitExits({ cfg, set, step, actions, mode }: { cfg: Cfg; set: SetCfg; step: Step; actions: NodeActions; mode: string }) {
  const exits = (cfg.exits ?? []) as WaitExit[]
  const wanted: { key: string; label: string; hint: string }[] =
    mode === 'until_event'
      ? [
          { key: 'event', label: 'When it happens', hint: 'Runs when the event arrives, then the automation continues after the wait.' },
          { key: 'timeout', label: 'If it never happens', hint: 'Runs when the wait gives up, then the automation continues after the wait.' },
        ]
      : [
          { key: 'met', label: 'When the condition turns true', hint: 'Runs as soon as a check finds the condition true.' },
          { key: 'timeout', label: 'If it never turns true', hint: 'Runs when the wait gives up.' },
        ]
  const ensure = (key: string): WaitExit[] => (exits.some((x) => x.key === key) ? exits : [...exits, { key, steps: [] }])
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <div>
        <p className="text-[13px] font-semibold">Different steps for each outcome</p>
        <p className="mt-0.5 text-meta text-muted-foreground">Optional. Without steps here, the run just carries on to the next step either way.</p>
      </div>
      {wanted.map((w) => {
        const ex = exits.find((x) => x.key === w.key)
        const count = ex?.steps?.length ?? 0
        return (
          <div key={w.key} className="rounded-lg border border-border bg-muted/20 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{w.label}</p>
                <p className="text-meta text-muted-foreground">{count ? `${count} ${count === 1 ? 'step' : 'steps'} here` : w.hint}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 max-md:h-11"
                onClick={() => {
                  if (!ex) set({ exits: ensure(w.key) })
                  // Let the config write land before the picker inserts into the exit.
                  setTimeout(() => actions.addInsideExit(step.id, ensure(w.key).findIndex((x) => x.key === w.key)), ex ? 0 : 450)
                }}
              >
                <Plus className="size-3.5" />Add a step
              </Button>
            </div>
            {!!count && (
              <ul className="mt-2.5 flex flex-col gap-1">
                {(ex?.steps ?? []).map((s) => (
                  <li key={s.id} className="flex items-center gap-2 rounded-md bg-card px-2.5 py-1.5 text-[13px]">
                    <span className="min-w-0 flex-1 truncate">{s.name || stepLabel(s.type)}</span>
                    <Button variant="custom" type="button" onClick={() => actions.removeStep(s.id)} aria-label={`Remove ${s.name || stepLabel(s.type)}`} className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive max-md:size-9"><Trash2 className="size-3.5" /></Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Paths for every container that branches: if/else (first match + Otherwise),
 * router (every match runs), split (weighted groups), approve (the person's
 * answer) and goal (the steps that run when the goal fires).
 */
function PathsEditor({ ep, actions }: { ep: EP; actions: NodeActions }) {
  const { step, vars, cat } = ep
  const kind = step.type
  const split = kind === 'split'
  const approve = kind === 'approve'
  const goal = kind === 'goal'
  const paths = (step.config.paths ?? []) as { id: string; name: string; condition?: Condition; weight?: number; steps?: Step[] }[]
  const title = split ? 'Groups' : approve ? 'What happens next' : goal ? 'When the goal happens' : 'Paths'
  const hint = split
    ? 'Each person goes down one group at random, in these proportions.'
    : kind === 'router'
      ? 'Every path whose conditions match runs, in order. Then the automation carries on after this step.'
      : approve
        ? 'The run waits for a person. Their answer chooses which of these runs.'
        : goal
          ? 'When the goal event arrives, the run jumps here and runs these steps.'
          : 'The first path whose conditions match runs. Everyone else takes “Otherwise”.'
  return (
    <Block title={title} hint={hint}>
      <div className="flex flex-col gap-3">
        {paths.map((p, i) => (
          <PathCard key={p.id ?? i} p={p} i={i} kind={kind} vars={vars} cat={cat} stepId={step.id} actions={actions} />
        ))}
        {paths.length === 0 && <p className="text-sm text-muted-foreground">{approve ? 'Add the two outcomes below.' : goal ? 'Add the goal path below.' : 'No paths yet.'}</p>}
        {kind === 'branch' && (
          <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Otherwise</span> — everyone who matches none of the above.
            <Button variant="custom" type="button" onClick={() => actions.addInside(step.id, 'else')} className="ml-2 text-primary hover:underline">Add a step</Button>
          </div>
        )}
      </div>
      {!goal && !(approve && paths.length >= 2) && (
        <Button type="button" variant="outline" size="sm" onClick={() => void actions.addPath(step.id)} className="self-start max-md:h-11"><Plus className="size-3.5" />Add {split ? 'a group' : approve ? 'an outcome' : 'a path'}</Button>
      )}
      {goal && paths.length === 0 && (
        <Button type="button" variant="outline" size="sm" onClick={() => void actions.addPath(step.id)} className="self-start max-md:h-11"><Plus className="size-3.5" />Add the goal path</Button>
      )}
    </Block>
  )
}

function PathCard({ p, i, kind, vars, cat, stepId, actions }: { p: { name: string; condition?: Condition; weight?: number; steps?: Step[] }; i: number; kind: string; vars: VarOpt[]; cat: Catalog | null; stepId: string; actions: NodeActions }) {
  const split = kind === 'split'
  const conditioned = kind === 'branch' || kind === 'router'
  const removable = kind !== 'goal'
  const { val, update, state, flush } = useAutosave({ name: p.name, condition: p.condition, weight: p.weight }, (v) => actions.patchPath(stepId, i, v))
  const count = p.steps?.length ?? 0
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-3" id={`path-${i}`} onBlur={() => flush()}>
      <div className="flex items-center gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-accent text-[11px] font-semibold text-accent-foreground tabular-nums">{i + 1}</span>
        <Input value={val.name} onChange={(e) => update({ ...val, name: e.target.value })} className={cn(inputCls, 'flex-1 bg-card font-medium')} aria-label="Name" />
        {split && (
          <div className="flex items-center gap-1">
            <Num value={val.weight ?? 50} min={0} onChange={(n) => update({ ...val, weight: n })} className="w-20 bg-card" />
            <span className="text-sm text-muted-foreground">%</span>
          </div>
        )}
        {removable && <Button variant="custom" type="button" onClick={() => void actions.removePath(stepId, i)} aria-label="Remove path" className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive max-md:size-11"><Trash2 className="size-4" /></Button>}
      </div>
      {conditioned && <ConditionBuilder value={val.condition} onChange={(c) => update({ ...val, condition: c })} vars={vars} cat={cat} empty={kind === 'router' ? 'No conditions: this path always runs.' : 'No conditions: this path always matches.'} />}
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2">
          <SaveState state={state} />
          {count > 0 && <span className="text-meta text-muted-foreground">{count} {count === 1 ? 'step' : 'steps'} inside</span>}
        </span>
        <Button variant="custom" type="button" onClick={() => actions.addInside(stepId, i)} className="ml-auto text-[13px] font-medium text-primary hover:underline max-md:min-h-11">Add a step to this path</Button>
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
          <div className="rounded-lg border border-warning/30 bg-warning/10 p-3">
            <p className="text-sm text-warning-foreground">{appRow?.name ?? toolkit} isn’t connected right now, so this step can’t run yet. Connections are managed on the Connections page — once it’s connected there, this step works as it is.</p>
          </div>
        )}
        {err && <p className="text-sm text-destructive">{err}</p>}
        {!schema && !err && <div className="h-24 animate-pulse rounded-lg bg-muted" />}
        {schema && <SchemaForm schema={schema.input_parameters} value={args} onChange={(a) => set({ arguments: a })} vars={vars} showErrors />}
      </Block>
      <Block title="Keep the result" hint="Saves what came back so later steps can use it as a value.">
        <Field label="Save as"><Input value={String(cfg.save_as ?? '')} onChange={(e) => set({ save_as: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_') })} placeholder="post" className={inputCls} /></Field>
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

/** The questions a collect step asks, one row per answer it needs. */
function CollectFields({ cfg, set }: EP) {
  const fields = (cfg.fields ?? []) as { field: string; question: string }[]
  const put = (next: { field: string; question: string }[]) => set({ fields: next })
  return (
    <Block title="What to ask for" hint="It asks one question at a time, reads the reply, and saves each answer on the contact and as a value later steps can use.">
      <div className="flex flex-col gap-2.5">
        {fields.map((f, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-lg border border-border bg-muted/20 p-3">
            <div className="flex items-center gap-2">
              <Input value={f.field} onChange={(e) => put(fields.map((x, j) => (j === i ? { ...x, field: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_') } : x)))} placeholder="field_name" aria-label="Save the answer as" className={cn(inputCls, 'flex-1 bg-card font-mono text-[13px]')} />
              <Button variant="custom" type="button" onClick={() => put(fields.filter((_, j) => j !== i))} aria-label="Remove this question" className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive max-md:size-11"><Trash2 className="size-4" /></Button>
            </div>
            <Input value={f.question} onChange={(e) => put(fields.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} placeholder="What should it ask?" aria-label="Question" className={cn(inputCls, 'bg-card')} />
          </div>
        ))}
        {fields.length === 0 && <p className="text-sm text-muted-foreground">Nothing to collect yet — add the first thing to ask for.</p>}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => put([...fields, { field: '', question: '' }])} className="self-start max-md:h-11"><Plus className="size-3.5" />Ask for one more thing</Button>
    </Block>
  )
}

/** Go to another step in this same automation (a loop back, or skipping ahead). */
function GotoEditor({ cfg, set, auto, step }: EP) {
  const others = flatten(auto.steps).filter((s) => s.id !== step.id)
  return (
    <Block title="Jump to" hint="The run continues from the step you pick. Jumping back to an earlier step makes a loop — the run controls still apply.">
      <Field label="Go to step">
        <NativeSelect value={String(cfg.target ?? '')} onChange={(e) => set({ target: e.target.value })} className={inputCls}>
          <option value="">Choose a step…</option>
          {others.map((s) => <option key={s.id} value={s.id}>{s.name || stepLabel(s.type)}</option>)}
        </NativeSelect>
      </Field>
      {others.length === 0 && <p className="text-meta text-muted-foreground">There are no other steps yet — add one first, then point this at it.</p>}
    </Block>
  )
}

/**
 * Catalog-driven form for a step: every field the service's catalog declares,
 * rendered by kind. New step types and new fields appear here on their own —
 * kinds cover text, long text, code/JSON, one-per-line lists, numbers,
 * toggles, selects and date/time inputs; anything unrecognized falls back to
 * a merge-tag text field.
 */
function FieldsEditor({ cfg, set, vars, cat, step }: EP) {
  const def = cat?.steps.find((s) => s.type === step.type)
  if (!def) {
    return (
      <Block title={stepLabel(step.type)} hint="This step type is in the engine but has no field list in the catalog yet, so there is nothing to fill in by hand. Your agent can set it up, or check back after the next update.">
        <p className="text-sm text-muted-foreground">It still runs exactly as configured.</p>
      </Block>
    )
  }
  if (!def.fields?.length) return null
  return (
    <Block title={def.label} hint={def.description}>
      {def.fields.map((f) => {
        const help = f.help ?? f.description
        const wrap = (control: React.ReactNode) => (
          <Field key={f.key} label={f.label} hint={help}>{control}</Field>
        )
        if (f.kind === 'toggle') return <label key={f.key} className="flex items-start gap-3 text-sm"><Switch checked={!!cfg[f.key]} onCheckedChange={(c) => set({ [f.key]: c })} /><span>{f.label}{help && <span className="block text-meta font-normal text-muted-foreground">{help}</span>}</span></label>
        if (f.kind === 'select') return wrap(<NativeSelect value={String(cfg[f.key] ?? '')} onChange={(e) => set({ [f.key]: e.target.value })} className={inputCls}><option value="">Choose…</option>{(f.options ?? []).map((o) => { const v = typeof o === 'string' ? o : o.value; const l = typeof o === 'string' ? o : o.label; return <option key={v} value={v}>{l}</option> })}</NativeSelect>)
        if (f.kind === 'number') return wrap(<Num value={cfg[f.key]} onChange={(n) => set({ [f.key]: n })} className="w-32" />)
        if (f.kind === 'code' || f.kind === 'json') return wrap(<Textarea value={typeof cfg[f.key] === 'string' ? cfg[f.key] : cfg[f.key] ? JSON.stringify(cfg[f.key], null, 2) : ''} onChange={(e) => set({ [f.key]: e.target.value })} rows={f.kind === 'code' ? 10 : 5} spellCheck={false} placeholder={f.placeholder} className={cn(areaCls, 'font-mono text-[13px]')} />)
        if (f.kind === 'list') {
          const v = Array.isArray(cfg[f.key]) ? (cfg[f.key] as unknown[]).join('\n') : String(cfg[f.key] ?? '')
          return wrap(<Textarea value={v} onChange={(e) => set({ [f.key]: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })} rows={4} placeholder={f.placeholder ?? 'One per line'} className={areaCls} />)
        }
        if (f.kind === 'time' || f.kind === 'date' || f.kind === 'datetime') return wrap(<input type={f.kind === 'datetime' ? 'datetime-local' : f.kind} value={String(cfg[f.key] ?? '')} onChange={(e) => set({ [f.key]: e.target.value })} className={inputCls} />)
        return wrap(<TagInput value={String(cfg[f.key] ?? '')} onChange={(v) => set({ [f.key]: v })} vars={vars} multiline={f.kind === 'textarea'} rows={4} placeholder={f.placeholder} />)
      })}
      {['ai', 'formatter', 'webhook', 'lookup', 'storage', 'digest', 'code', 'collect'].includes(step.type) && (
        <p className="text-meta text-muted-foreground">Later steps can use the result as {'{{vars.<save as>}}'} or {'{{steps.' + step.id + '.output}}'}.</p>
      )}
    </Block>
  )
}

/** If-this-step-fails, with retry: stop / keep going / run a fallback, plus try-again counts. */
function OnErrorEditor({ step, actions }: { step: Step; actions: NodeActions }) {
  const mode = onErrorMode(step.on_error)
  const retry = onErrorRetry(step.on_error)
  const [attempts, setAttempts] = useState<number>(retry.attempts ?? 0)
  const [backoff, setBackoff] = useState<number>(retry.backoff_s ?? 30)
  const write = (m: string, a: number, b: number) => {
    // The string form is what the service stores today; the object form (with
    // the retry policy) is sent right after so the full format lands the
    // moment the service accepts it — same field, richer value.
    void actions.patchNode(step.id, { on_error: m }).then(() => {
      if (a > 0) return actions.patchNode(step.id, { on_error: { mode: m, retry: { attempts: a, backoff_s: b } } })
      return undefined
    }).catch(() => undefined)
  }
  return (
    <Block title="If this step fails" hint="Failed steps stop the run by default so nothing half-happens quietly.">
      <NativeSelect value={mode} onChange={(e) => write(e.target.value, attempts, backoff)} className={inputCls}>
        <option value="stop">Stop and tell me</option>
        <option value="continue">Keep going with the next step</option>
        <option value="fallback">Run a fallback step</option>
      </NativeSelect>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Try again, times" hint="0 means no retry."><Num value={attempts} min={0} onChange={(n) => { setAttempts(n); write(mode, n, backoff) }} className="w-full" /></Field>
        <Field label="Wait between tries (sec)"><Num value={backoff} min={0} onChange={(n) => { setBackoff(n); write(mode, attempts, n) }} className="w-full" /></Field>
      </div>
      {mode === 'fallback' && <Button type="button" variant="outline" size="sm" onClick={() => actions.addInside(step.id, 'fallback')} className="self-start max-md:h-11"><Plus className="size-3.5" />Add a fallback step</Button>}
    </Block>
  )
}

export function NodePanel({ step, autoDef, cat, vars, runs, actions, onClose, focusPath, onLive }: {
  step: Step; autoDef: Automation; cat: Catalog | null; vars: VarOpt[]; runs: StepRun[]; actions: NodeActions; onClose: () => void; focusPath?: number | string | null
  /** The panel's in-progress config, reported up on every change so the canvas face can show what the panel holds before the autosave lands. */
  onLive?: (info: { id: string; config: Cfg; dirty: boolean } | null) => void
}) {
  const clean = (c: Cfg) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'paths' && k !== 'else'))
  const { val, update, state, flush } = useAutosave<Cfg>(clean(step.config), async (v) => {
    const base = clean(step.config)
    const patch: Cfg = {}
    for (const k of new Set([...Object.keys(base), ...Object.keys(v)])) if (JSON.stringify(base[k]) !== JSON.stringify(v[k])) patch[k] = v[k] === undefined ? null : v[k]
    if (Object.keys(patch).length) await actions.patchNode(step.id, { config: patch })
  })
  // Keep the page's picture of this step current while editing: the canvas
  // renders the saved config, which lags this panel by the autosave debounce
  // plus a round trip — long enough for the node to keep saying
  // "Not configured" about a step the owner just filled in.
  const liveDirty = JSON.stringify(val) !== JSON.stringify(clean(step.config))
  useEffect(() => { onLive?.({ id: step.id, config: val, dirty: liveDirty }) }, [onLive, step.id, val, liveDirty])
  useEffect(() => () => { onLive?.(null) }, [onLive])
  const name = useAutosave<string>(step.name ?? '', (n) => actions.patchNode(step.id, { name: n }))
  useEffect(() => {
    if (focusPath !== null && focusPath !== undefined) document.getElementById(`path-${focusPath}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focusPath, step.id])
  const set: SetCfg = (p) => update((c) => ({ ...c, ...p }))
  const ep: EP = { cfg: val, set, vars, cat, step, auto: autoDef, actions }
  const Icon = stepIcon(step.type)
  const desc = cat?.steps.find((s) => s.type === step.type)?.description
  const enabled = step.enabled !== false
  const container = ['branch', 'router', 'split', 'loop', 'approve', 'goal'].includes(step.type)
  const moves = actions.canMove(step.id)
  const body = (() => {
    switch (step.type) {
      case 'sms': return <SmsEditor {...ep} />
      case 'email': return <EmailEditor {...ep} />
      case 'wait': return <WaitEditor {...ep} />
      case 'branch':
      case 'router':
      case 'split':
      case 'approve': return (<><FieldsEditor {...ep} /><PathsEditor ep={ep} actions={actions} /></>)
      case 'goal': return (<><FieldsEditor {...ep} /><PathsEditor ep={ep} actions={actions} /></>)
      case 'filter': return <Block title="Only continue if" hint="Anyone who does not match stops here."><ConditionBuilder value={val.condition} onChange={(c) => set({ condition: c })} vars={vars} cat={cat} /></Block>
      case 'app_action': return <AppActionEditor {...ep} />
      case 'agent': return <AgentEditor {...ep} />
      case 'goto': return <GotoEditor {...ep} />
      case 'collect': return (<><FieldsEditor {...ep} /><CollectFields {...ep} /></>)
      case 'loop': return (<><FieldsEditor {...ep} /><Block title="Steps for each item"><Button type="button" variant="outline" size="sm" onClick={() => actions.addInside(step.id, 0)} className="self-start max-md:h-11"><Plus className="size-3.5" />Add a step inside the loop</Button></Block></>)
      default: return <FieldsEditor {...ep} />
    }
  })()
  return (
    <div className="flex h-full flex-col bg-card" data-testid="node-panel" onBlur={() => { flush(); name.flush() }}>
      <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <span className={cn('grid size-10 shrink-0 place-items-center', KIND_CHIP[stepKind(step.type)])}><Icon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{stepLabel(step.type)}</p>
          <Input value={name.val} onChange={(e) => name.update(e.target.value)} placeholder={`Name this step (optional)`} className="border-0 shadow-none dark:bg-transparent px-0 h-auto py-0 w-full truncate bg-transparent text-sm font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground" aria-label="Step name" />
          {desc && <p className="truncate text-[12px] text-muted-foreground" title={desc}>{desc}</p>}
        </div>
        <SaveState state={state === 'idle' ? name.state : state} />
        <Button variant="custom" type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11"><X className="size-4" /></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {CONTACT_STEPS.includes(step.type) && appEventWithoutContact(autoDef.trigger) && (
          <Block title="No contact to act on">
            <div className="rounded-lg border border-warning/30 bg-warning/10 p-3" data-testid="no-contact-warning">
              <p className="text-sm text-warning-foreground">This automation starts from an app event, but the trigger does not say where the person’s phone, email or name is in each item. Without that, this step has nobody to act on and will be skipped or fail. Open the trigger and fill in “Who it is about”.</p>
            </div>
          </Block>
        )}
        {body}
        {!container && step.type !== 'end' && <OnErrorEditor step={step} actions={actions} />}
        {container && <Block title="After everything above"><Button type="button" variant="outline" size="sm" onClick={() => actions.addAfter(step.id)} className="self-start max-md:h-11"><Plus className="size-3.5" />Add a step after this</Button></Block>}
        <StepIO runs={runs} />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
        <Button type="button" size="sm" variant="outline" onClick={() => actions.ask(step)} className="max-md:h-11"><Sparkles className="size-3.5 text-primary" />Change with agent</Button>
        <div className="ml-auto flex items-center gap-1">
          <Button type="button" size="icon" variant="ghost" title="Move this step earlier" aria-label="Move this step earlier" disabled={!moves.up} onClick={() => actions.move(step.id, 'up')} className="max-md:size-11"><ArrowUp className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" title="Move this step later" aria-label="Move this step later" disabled={!moves.down} onClick={() => actions.move(step.id, 'down')} className="max-md:size-11"><ArrowDown className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" title="Duplicate" aria-label="Duplicate this step" onClick={() => actions.duplicate(step.id)} className="max-md:size-11"><Copy className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" title={enabled ? 'Turn off (skip this step)' : 'Turn on'} aria-label={enabled ? 'Turn this step off' : 'Turn this step on'} onClick={() => void actions.patchNode(step.id, { enabled: !enabled })} className="max-md:size-11">{enabled ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button>
          <Button type="button" size="icon" variant="destructive" title="Delete" aria-label="Delete this step" onClick={() => actions.remove(step.id)} className="max-md:size-11"><Trash2 className="size-4" /></Button>
        </div>
        <Button type="button" size="sm" onClick={() => { flush(); name.flush(); onClose() }} className="max-md:h-11">Done</Button>
      </div>
    </div>
  )
}

