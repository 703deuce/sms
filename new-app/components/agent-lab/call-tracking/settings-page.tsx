'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Plus, Sparkles, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { ct, useCt } from '@/lib/calltrack/client'
import type { AskQuestion, Blocked, Flow, Rule, RuleActions, RuleConditions, Settings, Tag, TextbackTemplate, Textbacks } from '@/lib/calltrack/types'
import { SOURCE_CHANNELS, channelLabel, money, phoneFmt } from '@/lib/calltrack/format'
import { cn } from '@/lib/utils'
import { TimezoneSelect } from '@/components/app/timezone-select'
import { SaveIndicator, useSaveStatus } from '@/components/app/save-state'
import { CtFrame } from './ct-frame'
import { FlowEditor } from './flow-editor'
import { Chip, CopyButton, ErrorLine, Field, Loading, Segmented, SettingRow, SettingsCard, Toggle, inputCls } from './ct-ui'

type TabId = 'qualification' | 'flows' | 'ai' | 'telnyx'
const TABS: { value: TabId; label: string }[] = [
  { value: 'qualification', label: 'Qualification' },
  { value: 'flows', label: 'Call flows' },
  { value: 'ai', label: 'AI and recording' },
  { value: 'telnyx', label: 'Telnyx and tracking' },
]

const on = (v: unknown) => v === true || v === '1' || v === 1

/** One setting saved as soon as it changes (switches) or when the field loses focus (text, numbers). */
function useSave() {
  return async (body: Record<string, unknown>) => {
    try {
      await ct('settings', { method: 'PATCH', body })
      toast.success('Saved')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
}

function TextSetting({ k, value, save, placeholder, type = 'text', suffix }: { k: string; value: string; save: (b: Record<string, unknown>) => void; placeholder?: string; type?: string; suffix?: string }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <div className="relative w-full">
      <input type={type} inputMode={type === 'number' ? 'numeric' : undefined} min={type === 'number' ? 0 : undefined} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && save({ [k]: v })} className={cn(inputCls, suffix && 'pr-16')} />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">{suffix}</span>}
    </div>
  )
}

/** Business timezone: the shared full-IANA select (W11), saved on change with an in-place Saving→Saved state. */
function TzSetting({ value }: { value: string }) {
  const saveStatus = useSaveStatus()
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <span className="flex w-full items-center gap-2">
      <TimezoneSelect
        value={v}
        ariaLabel="Business time zone"
        onChange={(tz) => {
          if (tz === v) return
          const prev = v
          setV(tz)
          saveStatus.begin()
          ct('settings', { method: 'PATCH', body: { tz } })
            .then(() => saveStatus.done())
            .catch(() => {
              saveStatus.fail()
              setV(prev)
            })
        }}
      />
      <SaveIndicator status={saveStatus.status} />
    </span>
  )
}

function ruleSummary(r: Rule, sources: Map<string, string>): string {
  const c = r.conditions
  const w: string[] = []
  if (c.min_duration_s) w.push(`talked ${c.min_duration_s}s or more`)
  if (c.answered) w.push('was answered')
  if (c.first_time) w.push('first-time caller')
  if (c.channels?.length) w.push(`from ${c.channels.map(channelLabel).join(' or ')}`)
  if (c.source_ids?.length) w.push(`to ${c.source_ids.map((s) => sources.get(s) ?? 'a source').join(' or ')}`)
  if (c.words?.length) w.push(`mentions ${c.words.map((x) => `“${x}”`).join(' or ')}`)
  const a: string[] = []
  if (r.actions.qualify === true) a.push('mark as a lead')
  if (r.actions.qualify === false) a.push('mark as not a lead')
  if (r.actions.tag) a.push(`tag ${r.actions.tag}`)
  if (r.actions.value_cents) a.push(`value ${money(r.actions.value_cents)}`)
  return `${w.length ? `If a call ${w.join(', ')}` : 'Every call'}: ${a.join(', ') || 'no action'}.`
}

function RuleSheet({ rule, onClose, tags, sources }: { rule: Rule | 'new' | null; onClose: () => void; tags: Tag[]; sources: { id: string; name: string }[] }) {
  const base: Rule = { id: '', name: '', active: true, position: 0, conditions: { answered: true }, actions: { qualify: true } }
  const [d, setD] = useState<Rule>(base)
  const [words, setWords] = useState('')
  useEffect(() => {
    const r = rule === 'new' || !rule ? base : rule
    setD(r)
    setWords((r.conditions.words ?? []).join(', '))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rule])
  const cond = (p: Partial<RuleConditions>) => setD((x) => ({ ...x, conditions: { ...x.conditions, ...p } }))
  const act = (p: Partial<RuleActions>) => setD((x) => ({ ...x, actions: { ...x.actions, ...p } }))
  const toggleIn = (arr: string[] | undefined, v: string) => (arr?.includes(v) ? arr.filter((x) => x !== v) : [...(arr ?? []), v])
  async function save() {
    const conditions: RuleConditions = { ...d.conditions, words: words.split(',').map((w) => w.trim()).filter(Boolean) }
    for (const k of Object.keys(conditions) as (keyof RuleConditions)[]) {
      const v = conditions[k]
      if (v === false || v === undefined || (Array.isArray(v) && !v.length) || v === 0) delete conditions[k]
    }
    const actions = { ...d.actions }
    if (!actions.tag) delete actions.tag
    if (!actions.value_cents) delete actions.value_cents
    try {
      if (rule === 'new') await ct('rules', { method: 'POST', body: { name: d.name, active: true, conditions, actions } })
      else await ct(`rules/${d.id}`, { method: 'PATCH', body: { name: d.name, conditions, actions } })
      toast.success('Rule saved')
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the rule')
    }
  }
  const qual = d.actions.qualify === true ? 'yes' : d.actions.qualify === false ? 'no' : 'none'
  return (
    <Sheet open={rule !== null} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-[520px]">
        <div className="px-5 pt-5 pb-4">
          <SheetTitle className="pr-8 text-lg font-semibold">{rule === 'new' ? 'New rule' : 'Edit rule'}</SheetTitle>
          <SheetDescription className="mt-1 text-sm text-muted-foreground">Rules run on every finished call. A decision you or your agent made on a call is never overridden.</SheetDescription>
        </div>
        <div className="flex flex-col gap-5 px-5 pb-5">
          <Field label="Name"><input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Long calls are leads" className={inputCls} /></Field>
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">When a call</p>
          <Field label="Talked for at least (seconds)"><input inputMode="numeric" value={d.conditions.min_duration_s ?? ''} onChange={(e) => cond({ min_duration_s: Number(e.target.value) || undefined })} className={inputCls} /></Field>
          <div className="flex items-center justify-between"><span className="text-sm">Was answered</span><Toggle checked={!!d.conditions.answered} onChange={(v) => cond({ answered: v })} label="Was answered" /></div>
          <div className="flex items-center justify-between"><span className="text-sm">Is from a first-time caller</span><Toggle checked={!!d.conditions.first_time} onChange={(v) => cond({ first_time: v })} label="First-time caller" /></div>
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Comes from (any)</p>
            <div className="flex flex-wrap gap-1.5">
              {SOURCE_CHANNELS.map((c) => (
                <button key={c} type="button" aria-pressed={!!d.conditions.channels?.includes(c)} onClick={() => cond({ channels: toggleIn(d.conditions.channels, c) })} className={cn('h-7 rounded-md border px-2.5 text-xs font-medium max-md:min-h-9', d.conditions.channels?.includes(c) ? 'border-primary/30 bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted')}>{channelLabel(c)}</button>
              ))}
            </div>
          </div>
          {sources.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Rings a source (any)</p>
              <div className="flex flex-wrap gap-1.5">
                {sources.map((s) => (
                  <button key={s.id} type="button" aria-pressed={!!d.conditions.source_ids?.includes(s.id)} onClick={() => cond({ source_ids: toggleIn(d.conditions.source_ids, s.id) })} className={cn('h-7 rounded-md border px-2.5 text-xs font-medium max-md:min-h-9', d.conditions.source_ids?.includes(s.id) ? 'border-primary/30 bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted')}>{s.name}</button>
                ))}
              </div>
            </div>
          )}
          <Field label="Mentions any of these words" hint="Separate with commas. Checked against the transcript."><input value={words} onChange={(e) => setWords(e.target.value)} placeholder="quote, emergency, book" className={inputCls} /></Field>
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Then</p>
          <Segmented<'yes' | 'no' | 'none'> label="Lead decision" value={qual} onChange={(v) => act({ qualify: v === 'yes' ? true : v === 'no' ? false : undefined })} options={[{ value: 'yes', label: 'Mark as a lead' }, { value: 'no', label: 'Not a lead' }, { value: 'none', label: 'No decision' }]} />
          <Field label="Add a tag">
            <select value={d.actions.tag ?? ''} onChange={(e) => act({ tag: e.target.value || undefined })} className={inputCls}>
              <option value="">No tag</option>{tags.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="Set a value if the call has none"><input inputMode="decimal" value={d.actions.value_cents ? d.actions.value_cents / 100 : ''} onChange={(e) => act({ value_cents: Math.round((Number(e.target.value) || 0) * 100) || undefined })} placeholder="$0" className={inputCls} /></Field>
          <Button onClick={() => void save()} disabled={!d.name.trim()}>Save rule</Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

const QUAL_EXPLAINER_KEY = 'ct-qualification-explainer-dismissed'

/** CallRail's CallScore pattern: teach what qualification is before showing a single
 * control. Dismissal is remembered per user (this browser). */
function QualificationExplainer() {
  const [dismissed, setDismissed] = useState<boolean | null>(null)
  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(QUAL_EXPLAINER_KEY) === '1')
    } catch {
      setDismissed(false)
    }
  }, [])
  if (dismissed !== false) return null
  return (
    <section className="relative rounded-card border border-primary/25 bg-primary/5 px-5 py-4">
      <button
        type="button"
        aria-label="Dismiss this explanation"
        onClick={() => {
          setDismissed(true)
          try {
            window.localStorage.setItem(QUAL_EXPLAINER_KEY, '1')
          } catch {
            // private mode: the panel simply comes back next visit
          }
        }}
        className="absolute top-3 right-3 grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground max-md:size-11"
      >
        <X className="size-4" />
      </button>
      <h2 className="flex items-center gap-2 pr-10 text-sm font-semibold">
        <Sparkles className="size-4 text-primary" aria-hidden /> How lead qualification works
      </h2>
      <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        Every finished call is checked against your rules below — and, when AI analysis is on, read from its transcript — to decide
        whether it counts as a qualified lead. Only qualified calls are sent to Google Ads and Meta as conversions.
      </p>
      <ul className="mt-3 flex max-w-3xl flex-col gap-1.5 text-sm leading-relaxed">
        <li className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />You see which marketing brings customers, not just calls.</li>
        <li className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />Qualified leads carry their value from billing, so reports show money instead of just call counts.</li>
        <li className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />A decision you or your agent make on a call always wins — the rules never override it.</li>
      </ul>
      <p className="mt-3 max-w-3xl text-xs leading-relaxed text-muted-foreground">
        One honest note: scoring reads the transcript. A call with no transcript can&apos;t be scored by the AI — it stays UNSCORED, never a guessed number.
      </p>
    </section>
  )
}

function QualificationTab({ s, save }: { s: Settings; save: (b: Record<string, unknown>) => void }) {
  const rules = useCt<{ items: Rule[] }>('rules', ['settings'])
  const tags = useCt<{ items: Tag[] }>('tags', ['settings'])
  const sources = useCt<{ items: { id: string; name: string }[] }>('sources', ['source'])
  const [edit, setEdit] = useState<Rule | 'new' | null>(null)
  const [tag, setTag] = useState('')
  const map = new Map((sources.data?.items ?? []).map((x) => [x.id, x.name]))
  async function toggle(r: Rule, active: boolean) {
    try { await ct(`rules/${r.id}`, { method: 'PATCH', body: { active } }) } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') }
  }
  async function addTag() {
    try { await ct('tags', { method: 'POST', body: { name: tag.trim() } }); setTag('') } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add the tag') }
  }
  return (
    <div className="flex flex-col gap-6">
      <QualificationExplainer />
      <SettingsCard
        title="Automatic rules"
        description="Decide which calls count as qualified leads. Only qualified calls are sent to Google Ads and Meta."
        actions={<Button size="sm" onClick={() => setEdit('new')}><Plus className="size-3.5" />Add rule</Button>}
      >
        {(rules.data?.items ?? []).map((r) => (
          <div key={r.id} className="flex items-center gap-4 px-5 py-3.5">
            <button type="button" onClick={() => setEdit(r)} className="min-w-0 flex-1 text-left max-md:min-h-11">
              <span className="block text-sm font-medium">{r.name}</span>
              <span className="block text-xs leading-relaxed text-muted-foreground">{ruleSummary(r, map)}</span>
            </button>
            <Toggle checked={r.active} onChange={(v) => void toggle(r, v)} label={`${r.name} on`} />
            <button type="button" aria-label={`Delete ${r.name}`} className="grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive max-md:size-11" onClick={() => void ct(`rules/${r.id}`, { method: 'DELETE' }).catch((e) => toast.error(e instanceof Error ? e.message : 'Could not delete'))}><Trash2 className="size-4" /></button>
          </div>
        ))}
        {rules.data && rules.data.items.length === 0 && <p className="px-5 py-6 text-center text-sm text-muted-foreground">No rules. Calls stay unscored until you or your agent decide.</p>}
      </SettingsCard>
      <SettingsCard title="Qualifying defaults">
        <SettingRow label="Minimum talk time" hint="Used by the default rule: a call this long counts as a conversation."><TextSetting k="qualify_min_duration_s" value={String(s.qualify_min_duration_s ?? '60')} save={save} type="number" suffix="seconds" /></SettingRow>
        <SettingRow label="Words that signal a good lead" hint="Highlighted in transcripts and used by the AI score." stack>
          <TextSetting k="key_terms" value={String(s.key_terms ?? '')} save={save} placeholder="quote, estimate, appointment, emergency" />
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Tags" description="Labels for calls, like Booked or Follow up. Your agent can use them too.">
        <div className="flex flex-wrap items-center gap-2 px-5 py-4">
          {(tags.data?.items ?? []).map((t) => (
            <span key={t.id} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border pr-1 pl-2.5 text-sm">
              {t.name}
              <button type="button" aria-label={`Remove ${t.name}`} className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-destructive" onClick={() => void ct(`tags/${t.id}`, { method: 'DELETE' }).catch((e) => toast.error(e instanceof Error ? e.message : 'Could not remove'))}>×</button>
            </span>
          ))}
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (tag.trim()) void addTag() }}>
            <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="New tag" aria-label="New tag" className={cn(inputCls, 'h-8 w-32 text-xs max-md:h-11')} />
            <Button size="sm" type="submit" variant="outline" disabled={!tag.trim()}>Add</Button>
          </form>
        </div>
      </SettingsCard>
      <RuleSheet rule={edit} onClose={() => setEdit(null)} tags={tags.data?.items ?? []} sources={sources.data?.items ?? []} />
    </div>
  )
}

/** CT-5: the business's standing Ask-AI questions, answered on every analyzed call. */
function QuestionsCard() {
  const qs = useCt<{ items: AskQuestion[] }>('questions', ['question'])
  const [text, setText] = useState('')
  async function add() {
    const q = text.trim()
    if (!q) return
    try { await ct('questions', { method: 'POST', body: { question: q } }); setText('') } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add the question') }
  }
  return (
    <SettingsCard title="Ask AI about every call" description="Write questions in plain language. After each call the AI reads the transcript and answers them; the answers live on the call and can be filtered in the call list. Your agent can manage these too.">
      {(qs.data?.items ?? []).map((q) => (
        <div key={q.id} className="flex items-center gap-4 px-5 py-3">
          <span className={cn('min-w-0 flex-1 text-sm', !q.active && 'text-muted-foreground line-through decoration-border')}>{q.question}</span>
          <Toggle checked={q.active} onChange={(v) => void ct(`questions/${q.id}`, { method: 'PATCH', body: { active: v } }).catch((e) => toast.error(e instanceof Error ? e.message : 'Could not save'))} label={`${q.question} on`} />
        </div>
      ))}
      {qs.data && qs.data.items.length === 0 && <p className="px-5 pt-4 text-sm text-muted-foreground">No questions yet — try “Was an appointment booked?”</p>}
      <form className="flex items-center gap-2 px-5 py-4" onSubmit={(e) => { e.preventDefault(); void add() }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Was an appointment booked?" aria-label="New question" className={inputCls} />
        <Button type="submit" variant="outline" disabled={!text.trim()}>Add question</Button>
      </form>
    </SettingsCard>
  )
}

/** CT-6: missed-call text-back — templates, on/off, and the send log. */
function TextbackCard({ save }: { save: (b: Record<string, unknown>) => void }) {
  const tb = useCt<Textbacks>('textbacks', ['textback', 'settings'])
  const [name, setName] = useState('')
  const [body, setBody] = useState('')
  const d = tb.data
  async function patch(id: string, b: Record<string, unknown>) {
    try { await ct(`textbacks/${id}`, { method: 'PATCH', body: b }); void tb.reload() } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') }
  }
  async function addTemplate() {
    if (!name.trim() || !body.trim()) return
    try { await ct('textbacks', { method: 'POST', body: { name: name.trim(), body: body.trim() } }); setName(''); setBody(''); void tb.reload() } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add the template') }
  }
  return (
    <SettingsCard title="Missed-call text back" description="When a tracked call is missed or goes to voicemail, the caller gets one short text from the number they dialled. Blocked and spam callers never get one, and a caller gets at most one a day.">
      <SettingRow label="Text back missed callers" hint={d && !d.live ? 'Dry run for now: the exact message is recorded on the call, nothing is sent.' : 'Live: texts go out through your texting service.'}>
        <Toggle checked={d?.enabled ?? true} onChange={(v) => save({ missed_textback_enabled: v })} label="Text back missed callers" />
      </SettingRow>
      {(d?.templates ?? []).map((t: TextbackTemplate) => (
        <div key={t.id} className="flex items-start gap-4 px-5 py-3.5">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{t.name}{t.is_default && <span className="ml-2 text-xs font-normal text-primary">Default</span>}</span>
            <span className="block text-xs leading-relaxed text-muted-foreground">{t.body}</span>
          </span>
          {!t.is_default && t.active && <button type="button" className="shrink-0 text-sm text-primary max-md:min-h-11" onClick={() => void patch(t.id, { is_default: true })}>Make default</button>}
          <Toggle checked={t.active} onChange={(v) => void patch(t.id, { active: v })} label={`${t.name} on`} />
        </div>
      ))}
      <div className="flex flex-col gap-2 px-5 py-4">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Template name" aria-label="Template name" className={inputCls} />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Hi, this is {business}. Sorry we missed your call — how can we help?" aria-label="Template message" className={cn(inputCls, 'min-h-16 py-2')} />
        <Button variant="outline" onClick={() => void addTemplate()} disabled={!name.trim() || !body.trim()} className="self-start">Add template</Button>
        <p className="text-xs text-muted-foreground">{'{business}'} is replaced with your business name when the text goes out.</p>
      </div>
      {(d?.sends ?? []).length > 0 && (
        <div className="border-t border-border/70 px-5 py-4">
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Recent text backs</p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {(d?.sends ?? []).slice(0, 5).map((x) => (
              <li key={x.id} className="flex items-center gap-3">
                <span className="tabular">{phoneFmt(x.to_phone)}</span>
                <span className={cn('text-xs font-medium', x.status === 'sent' ? 'text-success' : x.status === 'failed' ? 'text-destructive' : 'text-muted-foreground')}>{x.status === 'dry_run' ? 'Dry run' : x.status}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{x.body}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SettingsCard>
  )
}

function FlowsTab({ s, save }: { s: Settings; save: (b: Record<string, unknown>) => void }) {
  const flows = useCt<{ items: Flow[] }>('flows', ['flow', 'source'])
  const blocked = useCt<{ items: Blocked[] }>('blocked', ['settings'])
  const [open, setOpen] = useState<string | null>(null)
  const [phone, setPhone] = useState('')
  const [reason, setReason] = useState('')
  const f = (flows.data?.items ?? []).find((x) => x.id === open) ?? null
  async function newFlow() {
    try {
      const x = await ct<Flow>('flows', { method: 'POST', body: { name: 'New call flow', forward_kind: 'e164' } })
      setOpen(x.id)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not create the flow') }
  }
  async function block() {
    try { await ct('blocked', { method: 'POST', body: { phone, reason: reason || undefined } }); setPhone(''); setReason('') } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not block that number') }
  }
  return (
    <div className="flex flex-col gap-6">
      <SettingsCard title="Call flows" description="What happens when a tracking number rings: who answers, what is recorded, and what happens after hours. Each source uses one flow." actions={<Button size="sm" onClick={() => void newFlow()}><Plus className="size-3.5" />New flow</Button>}>
        {(flows.data?.items ?? []).map((x) => (
          <button key={x.id} type="button" onClick={() => setOpen(x.id)} className="flex w-full items-center gap-4 px-5 py-3.5 text-left hover:bg-muted/50 max-md:min-h-14">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{x.name}</span>
              <span className="block text-xs text-muted-foreground">
                Rings {x.forward_kind === 'receptionist' ? 'AI receptionist' : x.forward_to ? phoneFmt(x.forward_to) : 'nobody yet'} · {x.ring_timeout_s}s{x.record ? ' · recorded' : ''}{x.voicemail ? ' · voicemail' : ''}
              </span>
            </span>
            <Chip>{x.sources ?? 0} source{x.sources === 1 ? '' : 's'}</Chip>
          </button>
        ))}
        {flows.data && flows.data.items.length === 0 && <p className="px-5 py-6 text-center text-sm text-muted-foreground">No call flows yet. Creating a source makes one for you.</p>}
      </SettingsCard>
      <TextbackCard save={save} />
      <SettingsCard title="Blocked callers" description="Calls from these numbers are rejected before they ring and are not counted.">
        <div className="flex flex-col gap-2 px-5 py-4 sm:flex-row">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Number to block" inputMode="tel" aria-label="Number to block" className={cn(inputCls, 'sm:max-w-56')} />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" aria-label="Reason" className={cn(inputCls, 'sm:max-w-64')} />
          <Button variant="outline" onClick={() => void block()} disabled={!phone.trim()}>Block</Button>
        </div>
        {(blocked.data?.items ?? []).map((b) => (
          <div key={b.phone} className="flex items-center gap-4 px-5 py-3">
            <span className="flex-1 text-sm tabular">{phoneFmt(b.phone)}<span className="ml-2 text-xs text-muted-foreground">{b.reason}</span></span>
            <button type="button" className="text-sm text-primary max-md:min-h-11" onClick={() => void ct(`blocked/${encodeURIComponent(b.phone)}`, { method: 'DELETE' }).catch((e) => toast.error(e instanceof Error ? e.message : 'Could not unblock'))}>Unblock</button>
          </div>
        ))}
      </SettingsCard>
      <Sheet open={!!f} onOpenChange={(v) => !v && setOpen(null)}>
        <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-[560px]">
          <div className="px-5 pt-5 pb-4">
            <SheetTitle className="pr-8 text-lg font-semibold">{f?.name ?? 'Call flow'}</SheetTitle>
            <SheetDescription className="mt-1 text-sm text-muted-foreground">Changes apply to every source that uses this flow.</SheetDescription>
          </div>
          {f && <FlowEditor flow={f} receptionistNumber={s.receptionist_number ? phoneFmt(String(s.receptionist_number)) : undefined} />}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function AiTab({ s, save }: { s: Settings; save: (b: Record<string, unknown>) => void }) {
  const bp = s.business_profile ?? {}
  const saveProfile = (k: string, v: string) => save({ business_profile: { ...bp, [k]: v } })
  return (
    <div className="flex flex-col gap-6">
      <SettingsCard title="AI call analysis" description={s.ai_available ? 'Each finished call is read by AI for a short summary, sentiment and a lead score.' : 'AI is not available on this server right now. Without it, calls stay unscored and get no written summary.'}>
        <SettingRow label="Analyze calls with AI"><Toggle checked={on(s.ai_enabled)} onChange={(v) => save({ ai_enabled: v })} label="Analyze calls with AI" /></SettingRow>
        <SettingRow label="Write a summary" hint="Two sentences on who called and what they wanted."><Toggle checked={on(s.ai_summary)} onChange={(v) => save({ ai_summary: v })} label="Write a summary" /></SettingRow>
        <SettingRow label="Score the lead" hint="Need, fit, urgency and interest, out of 100."><Toggle checked={on(s.ai_score)} onChange={(v) => save({ ai_score: v })} label="Score the lead" /></SettingRow>
      </SettingsCard>
      <QuestionsCard />
      <SettingsCard title="About your business" description="Helps the AI judge what a good lead looks like. Plain language is best.">
        <SettingRow label="What you do" stack><TextSetting k="industry" value={bp.industry ?? ''} save={(b) => saveProfile('industry', String(b.industry))} placeholder="Plumbing and heating" /></SettingRow>
        <SettingRow label="Your ideal caller" stack><TextSetting k="ideal_lead" value={bp.ideal_lead ?? ''} save={(b) => saveProfile('ideal_lead', String(b.ideal_lead))} placeholder="Homeowners who need a repair or an install" /></SettingRow>
        <SettingRow label="Calls to screen out" stack><TextSetting k="screen_out" value={bp.screen_out ?? ''} save={(b) => saveProfile('screen_out', String(b.screen_out))} placeholder="Sales calls, wrong numbers, jobs outside the service area" /></SettingRow>
      </SettingsCard>
      <SettingsCard title="Recording and privacy">
        <SettingRow label="Record calls by default" hint="New call flows start with recording on. Each flow can change it."><Toggle checked={on(s.record_default)} onChange={(v) => save({ record_default: v })} label="Record calls by default" /></SettingRow>
        <SettingRow label="Hide card and ID numbers" hint="Digits that look like card or ID numbers are masked in transcripts and summaries."><Toggle checked={on(s.pii_redact)} onChange={(v) => save({ pii_redact: v })} label="Hide card and ID numbers" /></SettingRow>
        <SettingRow label="Delete recordings after" hint="0 keeps recordings until you remove them."><TextSetting k="recording_retention_days" value={String(s.recording_retention_days ?? '0')} save={save} type="number" suffix="days" /></SettingRow>
      </SettingsCard>
    </div>
  )
}

function TelnyxTab({ s, save }: { s: Settings; save: (b: Record<string, unknown>) => void }) {
  const tel = useCt<{ configured: boolean; app_id: string | null; webhook_url: string; live: boolean }>('telnyx', ['settings'])
  const [busy, setBusy] = useState(false)
  async function create() {
    setBusy(true)
    try {
      await ct('telnyx/app', { method: 'POST' })
      toast.success('Call tracking line created')
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not create it') } finally { setBusy(false) }
  }
  const t = tel.data
  return (
    <div className="flex flex-col gap-6">
      <SettingsCard title="Telnyx" description="Call tracking uses one Call Control application in your Telnyx account. It never buys numbers and never changes texting or registrations.">
        <SettingRow label="Call tracking line" hint={tel.loading && !t ? 'Checking Telnyx…' : t?.app_id ? `Application ${t.app_id}` : 'Not created yet.'}>
          {tel.loading && !t ? <span className="text-sm text-muted-foreground">Checking…</span> : t?.app_id ? <Chip tone="success">Ready</Chip> : <Button size="sm" onClick={() => void create()} disabled={busy || !t?.configured}>{busy ? 'Creating' : 'Create'}</Button>}
        </SettingRow>
        <SettingRow label="Webhook address" hint="Telnyx sends call events here. It is set on the application for you."><div className="flex w-full items-center gap-2"><code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2.5 py-2 text-xs">{t?.webhook_url ?? s.webhook_url}</code><CopyButton text={t?.webhook_url ?? s.webhook_url} /></div></SettingRow>
        <SettingRow label="Connection to Telnyx">{tel.loading && !t ? <span className="text-sm text-muted-foreground">Checking…</span> : <Chip tone={t?.configured ? 'success' : 'warning'}>{t?.configured ? 'Connected' : 'Not connected'}</Chip>}</SettingRow>
        <SettingRow label="Ad uploads"><Chip tone={s.live ? 'success' : 'warning'}>{s.live ? 'Live' : 'Dry run'}</Chip></SettingRow>
      </SettingsCard>
      <SettingsCard title="Website number swap" description="How long a visitor keeps their number, and what happens when the pool is busy.">
        <SettingRow label="Visitor keeps a number for" hint="Extended every page view."><TextSetting k="lease_minutes" value={String(s.lease_minutes ?? '30')} save={save} type="number" suffix="minutes" /></SettingRow>
        <SettingRow label="Grace after they leave" hint="A call that arrives a little late still counts for the visit."><TextSetting k="lease_grace_s" value={String(s.lease_grace_s ?? '90')} save={save} type="number" suffix="seconds" /></SettingRow>
        <SettingRow label="Smallest recommended pool" hint="Pools below this show a warning."><TextSetting k="min_pool_size" value={String(s.min_pool_size ?? '4')} save={save} type="number" suffix="numbers" /></SettingRow>
      </SettingsCard>
      <SettingsCard title="Calls">
        <SettingRow label="Show the caller's number when forwarding" hint="Your team sees who is calling instead of the tracking number."><Toggle checked={on(s.preserve_caller_id)} onChange={(v) => save({ preserve_caller_id: v })} label="Show the caller's number" /></SettingRow>
        <SettingRow label="Reject known spam callers" hint="Blocked numbers and obvious robocalls are stopped before they ring."><Toggle checked={on(s.spam_filter)} onChange={(v) => save({ spam_filter: v })} label="Reject spam callers" /></SettingRow>
      </SettingsCard>
      <SettingsCard title="Business">
        <SettingRow label="Business name"><TextSetting k="business_name" value={String(s.business_name ?? '')} save={save} /></SettingRow>
        <SettingRow label="Time zone" hint="Used for reports, business hours and the daily chart. Pick from the list — a typed name with a typo used to silently break reports."><TzSetting value={String(s.tz ?? 'America/New_York')} /></SettingRow>
      </SettingsCard>
    </div>
  )
}

export function SettingsPage() {
  const router = useRouter()
  const path = usePathname()
  const sp = useSearchParams()
  const tab = (TABS.find((t) => t.value === sp.get('tab'))?.value ?? 'qualification') as TabId
  const { data, error } = useCt<Settings>('settings', ['settings'])
  const save = useSave()
  return (
    <CtFrame title="Settings" subtitle="How calls are scored, where they ring, and how call tracking connects to Telnyx and your ads.">
      <div className="flex flex-col gap-6">
        <div className="-mx-1 overflow-x-auto px-1">
          <Segmented<TabId> label="Settings sections" value={tab} onChange={(v) => router.replace(`${path}?tab=${v}`, { scroll: false })} options={TABS} />
        </div>
        <ErrorLine error={error} />
        {!data ? <Loading rows={4} /> : tab === 'qualification' ? <QualificationTab s={data} save={(b) => void save(b)} /> : tab === 'flows' ? <FlowsTab s={data} save={(b) => void save(b)} /> : tab === 'ai' ? <AiTab s={data} save={(b) => void save(b)} /> : <TelnyxTab s={data} save={(b) => void save(b)} />}
      </div>
    </CtFrame>
  )
}
