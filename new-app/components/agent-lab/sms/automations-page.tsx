'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft, Clock, KeyRound, Loader2, MessageSquare, MessageSquareReply, Moon, Pause, PhoneMissed, Play, Plus, Trash2, UserPlus, Workflow,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { HeroHeader, StatStrip } from '@/components/app/hero-header'
import { cn } from '@/lib/utils'
import { formatPhone, fullTime, relTime, segments, smsApi, useSmsEvents } from './api'

/**
 * Automations: one engine (Rust, transovo-sms) with triggers, waits, steps, stop on reply / opt-out and quiet hours.
 * SMS is the first action set; later features (CRM, call tracking) add triggers and actions to the same engine.
 */
type Step = { action: 'sms'; wait_minutes: number; body: string }
type Automation = {
  id: string; name: string; kind: string; status: string; trigger: any; steps: Step[]; audience: any; quiet_hours: any
  stop_on_reply: boolean; from: string; created_by: string; created_at: string; updated_at: string
  stats: { active: number; completed: number; stopped: number; replied: number; sent: number; not_sent: number; waiting_at_step: number[] }
  enrollments?: { id: string; phone: string; name: string | null; step: number; status: string; stop_reason: string | null; next_run_at: string | null }[]
}

const KIND_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }>; hint: string }> = {
  drip: { label: 'Drip sequence', icon: Workflow, hint: 'Timed texts. Stops when they reply or opt out.' },
  keyword: { label: 'Keyword reply', icon: KeyRound, hint: 'Someone texts a word like PRICE, they get an answer.' },
  missed_call: { label: 'Missed-call text-back', icon: PhoneMissed, hint: 'Text people back when you miss their call.' },
  new_inbound: { label: 'New texter auto-reply', icon: MessageSquareReply, hint: 'First text from someone new gets an instant reply.' },
}

const TEMPLATES: Record<string, () => Partial<Automation>> = {
  drip: () => ({
    name: 'New lead follow-up', kind: 'drip', trigger: { type: 'manual' }, audience: { none: true }, stop_on_reply: true,
    steps: [
      { action: 'sms', wait_minutes: 0, body: 'Hi {first_name}, thanks for reaching out! Want me to get you a quote this week?' },
      { action: 'sms', wait_minutes: 60 * 24, body: 'Just checking in, {first_name}. Any questions I can answer?' },
      { action: 'sms', wait_minutes: 60 * 24 * 3, body: 'Last note from us: reply anytime and we will pick it right up.' },
    ],
  }),
  keyword: () => ({ name: 'PRICE keyword', kind: 'keyword', trigger: { type: 'keyword', keyword: 'PRICE' }, stop_on_reply: false, steps: [{ action: 'sms', wait_minutes: 0, body: 'Thanks! Our pricing starts at … Reply with your address and we will send an exact quote.' }] }),
  missed_call: () => ({ name: 'Missed-call text-back', kind: 'missed_call', trigger: { type: 'missed_call' }, stop_on_reply: false, steps: [{ action: 'sms', wait_minutes: 1, body: 'Sorry we missed your call! How can we help? You can text us here.' }] }),
  new_inbound: () => ({ name: 'New texter auto-reply', kind: 'new_inbound', trigger: { type: 'new_inbound' }, stop_on_reply: false, steps: [{ action: 'sms', wait_minutes: 0, body: 'Thanks for texting! We will reply shortly.' }] }),
}

function waitLabel(m: number) {
  if (m === 0) return 'Immediately'
  if (m % (60 * 24) === 0) return `Wait ${m / 1440} day${m === 1440 ? '' : 's'}`
  if (m % 60 === 0) return `Wait ${m / 60} hour${m === 60 ? '' : 's'}`
  return `Wait ${m} min`
}

function StatusPill({ s }: { s: string }) {
  return (
    <span className={cn('inline-flex h-5 items-center gap-1 rounded px-1.5 text-[11px] font-semibold capitalize',
      s === 'active' ? 'bg-success/10 text-success' : s === 'paused' ? 'bg-warning/15 text-warning-foreground' : 'bg-muted text-muted-foreground')}>
      {s === 'active' && <span className="size-1.5 rounded-full bg-success" />}{s}
    </span>
  )
}

export function AutomationsPage() {
  const [items, setItems] = useState<Automation[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [editing, setEditing] = useState<Partial<Automation> | null>(null)
  const load = useCallback(() => smsApi<{ items: Automation[] }>('automations').then((r) => { setItems(r.items); setErr(null) }).catch((e) => { setErr(e.message); setItems([]) }), [])
  useEffect(() => { load() }, [load])
  useSmsEvents((e) => { if (e.type === 'automation' || (e.type === 'agent_event' && String(e.data?.kind).startsWith('automation'))) load() })

  if (editing) return <Builder initial={editing} onDone={() => { setEditing(null); load() }} />

  return (
    <div className="flex flex-col gap-6">
      <HeroHeader
        icon={Workflow}
        kicker="Automations"
        title="Automations"
        description="Drips, keyword replies, missed-call text-back and auto-replies. They pause for quiet hours and stop when people reply or opt out."
        actions={<Button onClick={() => setEditing(TEMPLATES.drip!())} className="shadow-sm max-md:h-11"><Plus className="size-4" /> New drip</Button>}
      >
        <StatStrip
          items={[
            { label: 'Active', value: items ? items.filter((a) => a.status === 'active').length : '–' },
            { label: 'People in progress', value: items ? items.reduce((n, a) => n + a.stats.active, 0) : '–' },
            { label: 'Texts sent', value: items ? items.reduce((n, a) => n + a.stats.sent, 0) : '–' },
            { label: 'Replies', value: items ? items.reduce((n, a) => n + a.stats.replied, 0) : '–' },
          ]}
        />
      </HeroHeader>
      <section aria-label="Start from a template">
        <h2 className="mb-3 text-section-title font-semibold">Start from a template</h2>
        <div className="grid gap-px overflow-hidden rounded-card border border-border bg-border sm:grid-cols-2 xl:grid-cols-4">
          {Object.entries(KIND_META).map(([k, m]) => (
            <button key={k} onClick={() => setEditing(TEMPLATES[k]!())} className="group flex items-start gap-3 bg-card p-4 text-left transition-colors hover:bg-muted" data-testid={`new-${k}`}>
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-primary"><m.icon className="size-4" /></span>
              <span><span className="block text-[13.5px] font-medium">{m.label}</span><span className="text-[12px] text-muted-foreground">{m.hint}</span></span>
              <Plus className="ml-auto size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Your automations" className="overflow-hidden rounded-card border border-border bg-card">
        <div className="grid grid-cols-[2fr_1.2fr_0.8fr_repeat(3,0.6fr)_auto] gap-3 border-b border-border px-4 py-2.5 text-xs font-medium text-muted-foreground max-lg:hidden">
          <span>Automation</span><span>Trigger</span><span>Status</span><span className="text-right">In progress</span><span className="text-right">Sent</span><span className="text-right">Replied</span><span className="w-20" />
        </div>
        {items === null && <div className="flex items-center gap-2 px-4 py-8 text-[13px] text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading…</div>}
        {items?.length === 0 && (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="mb-3 inline-flex size-10 items-center justify-center rounded-full bg-accent text-primary"><Workflow className="size-5" /></span>
            <p className="text-sm font-medium">{err ? 'Automations unavailable' : 'No automations yet'}</p>
            <p className="mt-1 text-xs text-muted-foreground">{err ?? 'Pick a template above, or ask the agent: “set up a 3-text follow-up for new leads”.'}</p>
          </div>
        )}
        {items?.map((a) => {
          const M = KIND_META[a.kind] ?? KIND_META.drip!
          return (
            <button key={a.id} onClick={() => smsApi<Automation>(`automations/${a.id}`).then(setEditing)} className="grid w-full items-center gap-3 border-b border-border px-4 py-3 text-left last:border-0 transition-colors hover:bg-muted/50 lg:grid-cols-[2fr_1.2fr_0.8fr_repeat(3,0.6fr)_auto]" data-testid="automation-row">
              <span className="flex min-w-0 items-center gap-3">
                <M.icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-medium">{a.name}</span>
                  <span className="text-[12px] text-muted-foreground">{a.steps.length} step{a.steps.length === 1 ? '' : 's'} · {a.created_by === 'agent' ? 'made by the agent' : 'made by you'} · {relTime(a.updated_at)}</span>
                </span>
              </span>
              <span className="text-[12.5px] text-muted-foreground">{triggerLabel(a)}</span>
              <span><StatusPill s={a.status} /></span>
              <span className="text-right text-[13px] tabular-nums">{a.stats.active}</span>
              <span className="text-right text-[13px] tabular-nums">{a.stats.sent}</span>
              <span className="text-right text-[13px] tabular-nums">{a.stats.replied}</span>
              <span className="w-20 text-right text-[12px] text-primary">Open</span>
            </button>
          )
        })}
      </section>
    </div>
  )
}

function triggerLabel(a: Partial<Automation>) {
  const t = a.trigger ?? {}
  if (t.type === 'keyword') return `Texts “${t.keyword}”`
  if (t.type === 'missed_call') return 'Missed call'
  if (t.type === 'new_inbound') return 'First text from someone new'
  if (t.type === 'tag_added') return `Tagged “${t.tag}”`
  return a.audience?.none ? 'Added from a thread or by the agent' : a.audience?.tags?.length ? `Contacts tagged ${a.audience.tags.join(', ')}` : 'All opted-in contacts on start'
}

const WAITS = [0, 1, 5, 15, 30, 60, 120, 240, 1440, 2880, 4320, 10080]

function Builder({ initial, onDone }: { initial: Partial<Automation>; onDone: () => void }) {
  const [a, setA] = useState<Partial<Automation>>(initial)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [enrollPhone, setEnrollPhone] = useState('')
  const isNew = !a.id
  const steps = a.steps ?? []
  const meta = KIND_META[a.kind ?? 'drip'] ?? KIND_META.drip!
  const totalWait = useMemo(() => steps.reduce((s, x) => s + x.wait_minutes, 0), [steps])
  const set = (p: Partial<Automation>) => setA((x) => ({ ...x, ...p }))
  const setStep = (i: number, p: Partial<Step>) => set({ steps: steps.map((s, j) => (j === i ? { ...s, ...p } : s)) })

  async function save(andStart = false) {
    setBusy(true)
    setErr(null)
    try {
      const payload = { name: a.name, kind: a.kind, trigger: a.trigger, steps, audience: a.audience, quiet_hours: a.quiet_hours, stop_on_reply: a.stop_on_reply, created_by: 'owner' }
      let saved: Automation = a.id ? await smsApi(`automations/${a.id}`, { method: 'PATCH', body: payload }) : await smsApi('automations', { body: payload })
      if (andStart) saved = await smsApi(`automations/${saved.id}/start`, { body: {} })
      setA(await smsApi(`automations/${saved.id}`))
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }
  async function pause() {
    setBusy(true)
    try { await smsApi(`automations/${a.id}/pause`, { body: {} }); setA(await smsApi(`automations/${a.id}`)) } catch (e) { setErr(e instanceof Error ? e.message : 'Failed') } finally { setBusy(false) }
  }
  async function enroll() {
    try { await smsApi(`automations/${a.id}/enroll`, { body: { phone: enrollPhone, by: 'owner' } }); setEnrollPhone(''); setA(await smsApi(`automations/${a.id}`)) } catch (e) { setErr(e instanceof Error ? e.message : 'Failed') }
  }

  return (
    <div className="flex flex-col gap-5" data-testid="automation-builder">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onDone}><ArrowLeft className="size-3.5" />Automations</Button>
        <input value={a.name ?? ''} onChange={(e) => set({ name: e.target.value })} className="min-w-[240px] flex-1 rounded-md bg-transparent px-2 py-1 text-lg font-semibold outline-none hover:bg-muted focus:bg-muted" aria-label="Name" />
        {a.status && <StatusPill s={a.status} />}
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => save(false)}>{isNew ? 'Save draft' : 'Save'}</Button>
          {a.status === 'active' ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={pause}><Pause className="size-3.5" />Pause</Button>
          ) : (
            <Button size="sm" disabled={busy} onClick={() => save(true)} data-testid="start-automation">{busy ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}{a.status === 'paused' ? 'Resume' : 'Save & start'}</Button>
          )}
        </div>
      </div>
      {err && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">{err}</p>}

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col">
          {/* Trigger */}
          <div className="rounded-card border border-border bg-card p-4 shadow-xs">
            <p className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground"><meta.icon className="size-3.5" />When</p>
            {a.kind === 'keyword' && (
              <label className="mt-2 flex items-center gap-2 text-[13.5px]">Someone texts
                <input value={a.trigger?.keyword ?? ''} onChange={(e) => set({ trigger: { type: 'keyword', keyword: e.target.value.toUpperCase() } })} className="h-8 w-32 rounded-md border border-border px-2 font-mono text-[13px] uppercase" />
              </label>
            )}
            {a.kind === 'missed_call' && <p className="mt-2 text-[13.5px]">A call to your business number is missed (from the AI receptionist or the voice line).</p>}
            {a.kind === 'new_inbound' && <p className="mt-2 text-[13.5px]">Someone who has never texted you sends a first message.</p>}
            {a.kind === 'drip' && (
              <div className="mt-2 flex flex-col gap-2 text-[13.5px]">
                <select
                  value={a.trigger?.type === 'tag_added' ? 'tag' : a.audience?.none ? 'manual' : a.audience?.tags?.length ? 'tags' : 'all'}
                  onChange={(e) => {
                    const v = e.target.value
                    if (v === 'manual') set({ trigger: { type: 'manual' }, audience: { none: true } })
                    if (v === 'all') set({ trigger: { type: 'manual' }, audience: { all: true } })
                    if (v === 'tags') set({ trigger: { type: 'manual' }, audience: { tags: ['lead'] } })
                    if (v === 'tag') set({ trigger: { type: 'tag_added', tag: 'lead' }, audience: { none: true } })
                  }}
                  className="h-8 w-fit rounded-md border border-border bg-background px-2 text-[13px]"
                >
                  <option value="manual">I add someone from a thread, or the agent does</option>
                  <option value="tag">A contact gets a tag</option>
                  <option value="tags">On start: everyone with a tag</option>
                  <option value="all">On start: all opted-in contacts</option>
                </select>
                {a.trigger?.type === 'tag_added' && <label className="flex items-center gap-2">Tag <input value={a.trigger.tag ?? ''} onChange={(e) => set({ trigger: { type: 'tag_added', tag: e.target.value } })} className="h-8 w-36 rounded-md border border-border px-2 text-[13px]" /></label>}
                {a.audience?.tags && <label className="flex items-center gap-2">Tags <input value={a.audience.tags.join(', ')} onChange={(e) => set({ audience: { tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) } })} className="h-8 w-56 rounded-md border border-border px-2 text-[13px]" /></label>}
              </div>
            )}
          </div>

          {steps.map((s, i) => {
            const sg = segments(s.body)
            return (
              <div key={i} className="flex flex-col items-stretch">
                <div className="ml-6 flex items-center gap-2 border-l-2 border-dashed border-border py-2 pl-5 text-[12.5px] text-muted-foreground">
                  <Clock className="size-3.5" />
                  <select value={s.wait_minutes} onChange={(e) => setStep(i, { wait_minutes: Number(e.target.value) })} className="h-7 rounded-md border border-border bg-background px-1.5 text-[12.5px] text-foreground" aria-label={`Wait before step ${i + 1}`}>
                    {[...new Set([...WAITS, s.wait_minutes])].sort((x, y) => x - y).map((w) => <option key={w} value={w}>{waitLabel(w)}</option>)}
                  </select>
                  {a.stats?.waiting_at_step?.[i] ? <span className="ml-auto rounded bg-accent px-1.5 text-[11px] font-medium text-primary">{a.stats.waiting_at_step[i]} waiting</span> : null}
                </div>
                <div className="rounded-card border border-border bg-card p-3 shadow-xs" data-testid="automation-step">
                  <div className="mb-1.5 flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <MessageSquare className="size-3.5" />Step {i + 1} · Send text
                    {steps.length > 1 && <button className="ml-auto text-muted-foreground hover:text-destructive" onClick={() => set({ steps: steps.filter((_, j) => j !== i) })} aria-label={`Remove step ${i + 1}`}><Trash2 className="size-3.5" /></button>}
                  </div>
                  <textarea value={s.body} onChange={(e) => setStep(i, { body: e.target.value })} rows={2} className="w-full resize-none rounded-md bg-muted/50 px-2.5 py-2 text-[13.5px] outline-none focus:bg-muted" />
                  <p className="mt-1 text-right text-[11px] tabular-nums text-muted-foreground">{sg.units} chars · {sg.segments} segment{sg.segments === 1 ? '' : 's'} · use {'{first_name}'}</p>
                </div>
              </div>
            )
          })}
          {steps.length < 20 && (
            <div className="ml-6 border-l-2 border-dashed border-border py-2 pl-5">
              <Button variant="outline" size="sm" onClick={() => set({ steps: [...steps, { action: 'sms', wait_minutes: 1440, body: '' }] })}><Plus className="size-3.5" />Add step</Button>
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <div className="rounded-card border border-border bg-card">
            <p className="border-b border-border px-4 py-2.5 text-[12.5px] font-semibold">Rules</p>
            <label className="flex items-start gap-2 border-b border-border px-4 py-3 text-[13px]">
              <input type="checkbox" checked={!!a.stop_on_reply} onChange={(e) => set({ stop_on_reply: e.target.checked })} className="mt-0.5" />
              <span>Stop when they reply<span className="block text-[12px] text-muted-foreground">Opt-outs (STOP) always stop everything.</span></span>
            </label>
            <div className="flex items-start gap-2 px-4 py-3 text-[13px]">
              <Moon className="mt-0.5 size-4 text-muted-foreground" />
              <span>Quiet hours
                <span className="mt-1 flex items-center gap-1.5 text-[12.5px]">
                  <input type="time" value={a.quiet_hours?.start ?? '21:00'} onChange={(e) => set({ quiet_hours: { ...(a.quiet_hours ?? { end: '08:00', tz: 'America/New_York' }), start: e.target.value } })} className="h-7 rounded border border-border px-1" />
                  to
                  <input type="time" value={a.quiet_hours?.end ?? '08:00'} onChange={(e) => set({ quiet_hours: { ...(a.quiet_hours ?? { start: '21:00', tz: 'America/New_York' }), end: e.target.value } })} className="h-7 rounded border border-border px-1" />
                  <span className="text-muted-foreground">ET</span>
                </span>
                <span className="block text-[12px] text-muted-foreground">Texts due then wait until the window ends.</span>
              </span>
            </div>
          </div>

          {a.stats && (
            <div className="grid grid-cols-3 gap-px overflow-hidden rounded-card border border-border bg-border">
              {([['In progress', a.stats.active], ['Finished', a.stats.completed], ['Replied', a.stats.replied], ['Sent', a.stats.sent], ['Not sent', a.stats.not_sent], ['Stopped', a.stats.stopped]] as const).map(([l, v]) => (
                <div key={l} className="bg-card px-3 py-2.5"><p className="text-[11px] text-muted-foreground">{l}</p><p className="text-base font-semibold tabular-nums">{v}</p></div>
              ))}
            </div>
          )}
          {!a.stats && <p className="text-[12.5px] text-muted-foreground">Total length: {waitLabel(totalWait).replace('Wait ', '')} across {steps.length} texts.</p>}

          {a.id && a.kind === 'drip' && (
            <div className="rounded-card border border-border bg-card">
              <p className="border-b border-border px-4 py-2.5 text-[12.5px] font-semibold">People ({a.enrollments?.length ?? 0})</p>
              <div className="flex gap-2 border-b border-border px-4 py-2.5">
                <input value={enrollPhone} onChange={(e) => setEnrollPhone(e.target.value)} placeholder="Add by phone" className="h-8 min-w-0 flex-1 rounded-md border border-border px-2 text-[13px]" />
                <Button size="sm" variant="outline" disabled={!enrollPhone.trim() || a.status !== 'active'} onClick={enroll} title={a.status !== 'active' ? 'Start the drip first' : undefined}><UserPlus className="size-3.5" /></Button>
              </div>
              <div className="max-h-72 divide-y divide-border overflow-y-auto">
                {(a.enrollments ?? []).map((e) => (
                  <div key={e.id} className="flex items-center gap-2 px-4 py-2 text-[12.5px]">
                    <span className="min-w-0 flex-1 truncate">{e.name || formatPhone(e.phone)}</span>
                    <span className="text-muted-foreground">{e.status === 'active' ? `step ${e.step}${e.next_run_at ? ` · ${fullTime(e.next_run_at)}` : ''}` : e.stop_reason ?? e.status}</span>
                  </div>
                ))}
                {(a.enrollments ?? []).length === 0 && <p className="px-4 py-3 text-[12.5px] text-muted-foreground">Nobody yet. Add people from an SMS thread with “Add to automation”.</p>}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
