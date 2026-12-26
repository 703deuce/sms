'use client'

import {
  Bell, Bot, CalendarPlus, CircleStop, Clock, Code2, Database, Filter, Flag, GitFork, Kanban, Layers, Mail, MessageSquare, MessagesSquare, Milestone,
  Plug, Repeat, Route, ScanSearch, Sparkles, Split, SquareCheck, Tag, UserCheck, UserPen, UserPlus,
  Variable, StickyNote, WandSparkles, Webhook, Workflow, Zap, Phone, Radar, Receipt, Users, CalendarDays, Globe,
  CalendarCheck2, CalendarClock, CalendarX2, CircleDollarSign, Hourglass, ListChecks, MousePointerClick, PhoneCall, PhoneMissed, Star, Tags, UserX, Voicemail, type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Step, Trigger } from './types'
import { Button } from '@/components/ui/button'

export const STEP_ICON: Record<string, LucideIcon> = {
  trigger: Zap, sms: MessageSquare, email: Mail, wait: Clock, branch: GitFork, router: Route, split: Split, filter: Filter, tag: Tag, update_contact: UserPen,
  task: SquareCheck, note: StickyNote, deal_stage: Kanban, deal_create: Kanban, crm_upsert: UserPlus, notify: Bell, agent: Bot, book: CalendarPlus, webhook: Webhook, app_action: Plug, enroll: Workflow,
  end: CircleStop, set_variable: Variable, formatter: WandSparkles, ai: Sparkles, loop: Repeat,
  goal: Flag, goto: Milestone, approve: UserCheck, lookup: ScanSearch, storage: Database, digest: Layers, code: Code2, collect: MessagesSquare,
}

/** Icon for any step type, including catalog types added after this page shipped. */
export function stepIcon(type: string): LucideIcon {
  return STEP_ICON[type] ?? Workflow
}

export const TRIGGER_ICON: Record<string, LucideIcon> = {
  manual: MousePointerClick,
  'contact.created': UserPlus, 'contact.tag_added': Tag, 'contact.tag_removed': Tags, 'contact.updated': UserPen,
  'message.received': MessageSquare, 'message.failed': MessageSquare,
  'call.missed': PhoneMissed, 'call.completed': PhoneCall, 'voicemail.received': Voicemail, 'tracking_call.attributed': Radar,
  'appointment.booked': CalendarPlus, 'appointment.rescheduled': CalendarClock, 'appointment.canceled': CalendarX2,
  'appointment.completed': CalendarCheck2, 'appointment.no_show': UserX, 'meeting.summary_ready': StickyNote,
  'estimate.sent': Receipt, 'estimate.viewed': Receipt, 'estimate.accepted': Receipt, 'estimate.declined': Receipt, 'estimate.expired': Receipt,
  'invoice.sent': Receipt, 'invoice.viewed': Receipt, 'invoice.overdue': Receipt,
  'invoice.paid': CircleDollarSign, 'invoice.partially_paid': CircleDollarSign, 'payment.recorded': CircleDollarSign, 'payment.failed': CircleDollarSign,
  'deal.created': Kanban, 'deal.stage_changed': Kanban, 'task.completed': SquareCheck,
  'review.received': Star, 'app_event': Plug, 'form.submitted': ListChecks, 'webhook.received': Webhook,
  schedule: Clock, 'date_reached': CalendarDays, inactivity: Hourglass,
}

/** Icon for any trigger type, including ones added after this page shipped. */
export function triggerIcon(type: string): LucideIcon {
  return TRIGGER_ICON[type] ?? Zap
}

// ------------------------------------------------------------- block kinds
// The library and the canvas cards share one kind system (the SlickText
// pattern: a different shape per kind, so a flow can be read at a glance).
// Starts are circles, actions are rounded squares, logic is a hexagon,
// timing is a soft circle in the primary tint.

export type StepKind = 'start' | 'action' | 'logic' | 'timing'

export function stepKind(type: string): StepKind {
  if (type === 'trigger') return 'start'
  if (type === 'wait') return 'timing'
  if (['branch', 'router', 'split', 'filter', 'goal', 'goto', 'approve', 'loop', 'end'].includes(type)) return 'logic'
  return 'action'
}

/** The icon chip for a kind: shape + Harbor tint. Pair with a size class. */
export const KIND_CHIP: Record<StepKind, string> = {
  start: 'rounded-full bg-primary text-primary-foreground',
  action: 'rounded-lg bg-accent text-accent-foreground',
  logic: 'bg-warning/15 text-warning-foreground [clip-path:polygon(50%_0,93%_25%,93%_75%,50%_100%,7%_75%,7%_25%)]',
  timing: 'rounded-full bg-primary/10 text-primary',
}

export const APP_ICON: Record<string, LucideIcon> = {
  'message-square': MessageSquare, phone: Phone, radar: Radar, users: Users, calendar: CalendarDays, receipt: Receipt, mail: Mail, webhook: Webhook,
}

export const STEP_LABEL: Record<string, string> = {
  trigger: 'Starts when', sms: 'Text', email: 'Email', wait: 'Wait', branch: 'If / else', router: 'Run every match', split: 'Split test', filter: 'Only continue if', tag: 'Tag', update_contact: 'Update contact',
  task: 'Task', note: 'CRM note', deal_stage: 'Deal stage', deal_create: 'New deal', crm_upsert: 'Add or update contact', notify: 'Notify me', agent: 'Agent task', book: 'Book a time', webhook: 'Webhook', app_action: 'App action', enroll: 'Start another',
  end: 'End', set_variable: 'Save a value', formatter: 'Format', ai: 'AI step', loop: 'For each',
  goal: 'Goal', goto: 'Go to step', approve: 'Ask a person', lookup: 'Look up', storage: 'Remember across runs', digest: 'Collect into a digest', code: 'Run code', collect: 'Ask and collect',
}

/** Label for any step type: the built-in name, else a humanized catalog type. */
export function stepLabel(type: string): string {
  return STEP_LABEL[type] ?? type.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
}

// ---------------------------------------------------------------- node faces
// What a builder node (or a template's flow timeline) shows on its face: the
// step's actual configuration in plain words — message previews, wait timings,
// branch names, the app and action — computed from the config the service
// already sends. Pure formatting of real values; nothing invented.

export const clipText = (s: string, n = 110) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

/** "googlesheets" → "Google Sheets"-ish plain words for an app toolkit slug. */
export function humanizeApp(slug: string): string {
  const special: Record<string, string> = { googlesheets: 'Google Sheets', googlecalendar: 'Google Calendar', gmail: 'Gmail', mailchimp: 'Mailchimp', stripe: 'Stripe', shopify: 'Shopify', hubspot: 'HubSpot', quickbooks: 'QuickBooks', slack: 'Slack' }
  return special[slug] ?? slug.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** "GOOGLESHEETS_NEW_ROWS_TRIGGER" → "New rows"; "GMAIL_NEW_GMAIL_MESSAGE" → "New gmail message". */
export function humanizeSlug(slug: string, toolkit?: string): string {
  let s = slug.replace(/_TRIGGER$/, '')
  if (toolkit && s.toUpperCase().startsWith(`${toolkit.toUpperCase()}_`)) s = s.slice(toolkit.length + 1)
  return s.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
}

export function fmtClock(t?: string): string {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  if (Number.isNaN(h)) return t
  const ap = h >= 12 ? 'PM' : 'AM'
  return `${h % 12 || 12}:${String(m || 0).padStart(2, '0')} ${ap}`
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** A schedule trigger's cadence in words: "Every Mon, Wed at 7:00 AM". */
export function scheduleWords(config: Record<string, any>): string {
  const f = config.frequency as string | undefined
  const base =
    f === 'daily' ? 'Every day'
    : f === 'weekly' ? `Every ${(config.days as number[] | undefined)?.length ? (config.days as number[]).map((d) => DAY_SHORT[d] ?? '').filter(Boolean).join(', ') : 'week'}`
    : f === 'monthly' ? 'Every month'
    : 'On a schedule'
  return config.at ? `${base} at ${fmtClock(config.at as string)}` : base
}

const EVENT_WORDS: Record<string, string> = {
  'message.received': 'they reply', 'invoice.paid': 'they pay', 'appointment.booked': 'they book', 'appointment.canceled': 'the booking is canceled',
  'estimate.accepted': 'they accept', 'estimate.viewed': 'they view the estimate', 'contact.opted_out': 'they opt out',
}
const ANCHOR_WORDS: Record<string, string> = {
  'trigger.record.start_at': 'the appointment', 'trigger.record.end_at': 'the appointment end', 'trigger.record.due_date': 'the due date', 'trigger.record.expires_at': 'the estimate expiry',
}

function durWords(amount: unknown, unit: unknown): string {
  const a = Number(amount)
  const u = String(unit ?? 'days')
  return `${a} ${a === 1 ? u.replace(/s$/, '') : u}`
}

export type StepFace = { preview?: string; chips: string[] }

/** The face detail for one step: a short preview of its real content plus chips. */
export function stepFace(type: string, config: Record<string, any>): StepFace {
  const face = stepFaceRaw(type, config)
  // Consumers read `.chips.length` directly, so the face must always be
  // complete: several step types below have no chips and returned none, which
  // crashed the builder canvas and the template pages at render time.
  return { preview: face.preview, chips: face.chips ?? [] }
}

function stepFaceRaw(type: string, config: Record<string, any>): Partial<StepFace> {
  switch (type) {
    case 'sms':
      return { preview: clipText(String(config.body ?? '')), chips: config.marketing ? ['Marketing'] : [] }
    case 'email':
      return { preview: clipText([config.subject, config.body].filter(Boolean).join(' — ')), chips: [] }
    case 'wait': {
      const mode = String(config.mode ?? 'duration')
      if (mode === 'duration') return { preview: `Wait ${durWords(config.amount, config.unit)}` }
      if (mode === 'until_event') {
        const ev = EVENT_WORDS[String(config.event)] ?? 'something happens'
        const t = Number(config.timeout_minutes)
        return { preview: `Wait until ${ev}${t ? `, up to ${t >= 1440 && t % 1440 === 0 ? durWords(t / 1440, 'days') : t >= 60 && t % 60 === 0 ? durWords(t / 60, 'hours') : durWords(t, 'minutes')}` : ''}` }
      }
      if (mode === 'until_anchor') {
        const anchor = ANCHOR_WORDS[String(config.anchor)] ?? 'a date on the record'
        const h = Number(config.offset_hours)
        const d = Number(config.offset_days)
        const off = !Number.isNaN(h) && h !== 0 ? `${Math.abs(h)} hours ${h < 0 ? 'before' : 'after'}` : !Number.isNaN(d) && d !== 0 ? `${Math.abs(d)} days ${d < 0 ? 'before' : 'after'}` : 'At'
        return { preview: `${off} ${anchor}` }
      }
      if (mode === 'until_time') return { preview: `Wait until ${fmtClock(config.at as string) || 'a set time'}` }
      if (mode === 'until_condition') return { preview: 'Wait until a condition is true' }
      if (mode === 'until_window') return { preview: 'Wait until working hours' }
      return {}
    }
    case 'branch':
    case 'router':
    case 'split': {
      const paths = (config.paths as { name?: string; weight?: number }[] | undefined) ?? []
      const chips = paths.map((p) => (type === 'split' && typeof p.weight === 'number' ? `${p.name ?? 'Path'} · ${p.weight}%` : p.name ?? 'Path'))
      if (type === 'branch') chips.push('Otherwise')
      return { chips }
    }
    case 'approve': {
      const paths = (config.paths as { name?: string }[] | undefined) ?? []
      return { preview: clipText(String(config.title ?? '')), chips: paths.length ? paths.map((p, i) => p.name ?? ['Approved', 'Rejected'][i] ?? `Outcome ${i + 1}`) : ['Approved', 'Rejected'] }
    }
    case 'goal': {
      const evs = (config.events as string[] | undefined) ?? []
      return { chips: evs.map((e) => EVENT_WORDS[e] ?? e) }
    }
    case 'ai': {
      const task = String(config.task ?? 'classify')
      const detail = task === 'classify' && config.labels ? `Labels: ${config.labels}` : task === 'extract' && config.fields ? `Fields: ${config.fields}` : task === 'translate' && config.language ? `Into ${config.language}` : ''
      return { preview: clipText(detail), chips: [] }
    }
    case 'app_action':
      return { preview: config.toolkit ? `${humanizeApp(String(config.toolkit))} · ${humanizeSlug(String(config.tool ?? ''), String(config.toolkit))}` : undefined }
    case 'webhook': {
      let host = ''
      try { host = new URL(String(config.url ?? '')).host } catch { host = '' }
      return { preview: `${String(config.method ?? 'POST')}${host ? ` · ${host}` : ''}` }
    }
    case 'collect': {
      const n = Array.isArray(config.fields) ? config.fields.length : 0
      return { chips: [...(n ? [`${n} question${n === 1 ? '' : 's'}`] : []), config.channel === 'email' ? 'By email' : 'By text'] }
    }
    case 'task':
      return { preview: clipText(String(config.title ?? '')), chips: [config.assignee === 'agent' ? 'For the agent' : 'For you', ...(config.due_hours ? [`Due in ${config.due_hours}h`] : [])] }
    case 'tag':
      return { preview: config.tag ? `${config.action === 'remove' ? 'Remove tag' : 'Tag'}: ${config.tag}` : undefined }
    case 'notify':
      return { preview: clipText(String(config.message ?? '')) }
    case 'note':
      return { preview: clipText(String(config.body ?? '')) }
    case 'book':
      return { preview: clipText(String(config.title || config.type || '')) }
    case 'update_contact':
      return { preview: config.field ? `${config.field} → ${config.value ?? ''}` : undefined }
    case 'deal_stage':
      return { preview: config.stage ? `Move to: ${config.stage}` : undefined }
    case 'end':
      return { preview: clipText(String(config.reason ?? '')) }
    default:
      return {}
  }
}

/** Extra face lines for the trigger node, from the trigger's own config. */
export function triggerFace(config: Record<string, any>): string | undefined {
  switch (config.type) {
    case 'schedule': return scheduleWords(config)
    case 'app_event': return config.toolkit ? `${humanizeApp(String(config.toolkit))}${config.trigger_slug ? ` · ${humanizeSlug(String(config.trigger_slug), String(config.toolkit))}` : ''}` : undefined
    case 'webhook.received': return 'A private webhook URL'
    case 'inactivity': return config.days ? `Quiet for ${config.days} days` : undefined
    case 'date_reached': return config.field ? `When their ${String(config.field).replace(/^custom\./, '').replace(/_/g, ' ')} arrives` : undefined
    case 'form.submitted': return config.form ? `Form: ${config.form}` : undefined
    default: return undefined
  }
}

// ------------------------------------------------------- live descriptions
// A node's title line and the header's flow summary are the service's words
// for a definition: describe.rs builds them from each step's config (node
// label = the step's name when it has one, else describe_step; the summary =
// describe_trigger plus a phrase per step). The canvas face (stepFace above)
// already derives from the live-merged config while a panel is open, but the
// title and the summary used to arrive only with the saved graph — so while
// the owner edited an email subject, the preview updated instantly and the
// title (and the header summary) kept quoting the previously saved subject
// until the autosave landed and the graph refetched. The functions below are
// a faithful client port of describe.rs — same wording, same clips, same
// quirks — so detail.tsx can derive title and summary from the same
// live-merged config as the preview: one derivation path for every step
// type, not an email special-case. When nothing is being edited, the
// service's own strings are used untouched; the port only speaks for an
// in-progress edit, and the moment the save lands the service's words
// replace these (they agree by construction — the port is verified against
// describe.rs's own test cases).

type DescribeDef = { trigger: Trigger; steps: Step[]; exit?: { label?: string }[]; stop_on_response?: boolean; concurrency?: string }

const dg = (c: Record<string, any> | undefined, k: string): string => (typeof c?.[k] === 'string' ? (c[k] as string) : '')
const dn = (c: Record<string, any> | undefined, k: string): number | undefined => (typeof c?.[k] === 'number' && Number.isFinite(c[k]) ? (c[k] as number) : undefined)
const ds = (v: unknown, dflt: string): string => (typeof v === 'string' ? v : dflt)

/** {{contact.first_name|there}} becomes [first name] (describe.rs humanize). */
function humanizeMergeTags(s: string): string {
  let out = ''
  let rest = s
  for (;;) {
    const i = rest.indexOf('{{')
    if (i < 0) break
    out += rest.slice(0, i)
    const j = rest.slice(i).indexOf('}}')
    if (j < 0) {
      out += rest.slice(i)
      rest = ''
      break
    }
    const inner = (rest.slice(i + 2, i + j).split('|')[0] ?? '').trim()
    const last = inner.split('.').pop() ?? inner
    out += `[${last.replace(/_/g, ' ')}]`
    rest = rest.slice(i + j + 2)
  }
  return out + rest
}

/** Whitespace-collapsed, merge tags humanized, clipped to n chars (describe.rs clip). */
function srvClip(s: string, n: number): string {
  const one = humanizeMergeTags(s).split(/\s+/).filter(Boolean).join(' ')
  const chars = [...one]
  return chars.length <= n ? one : `${chars.slice(0, n).join('').trimEnd()}…`
}

function srvPlural(n: number, unit: string): string {
  const u = unit.replace(/s+$/, '')
  if (Math.abs(n - 1) < 1e-9) return `1 ${u}`
  return `${Number.isInteger(n) ? Math.trunc(n) : n} ${u}s`
}

/** Mid-sentence decapitalization that never mangles initialisms (describe.rs lc: "AI sorts" stays "AI sorts"). */
function srvLc(s: string): string {
  if (!s) return ''
  const chars = [...s]
  if (chars.length > 1 && chars[1].toUpperCase() === chars[1] && chars[1].toLowerCase() !== chars[1]) return s
  return chars[0].toLowerCase() + chars.slice(1).join('')
}

const ANCHOR_LABELS: Record<string, string> = {
  'trigger.record.start_at': 'the appointment',
  'trigger.record.end_at': 'the end of the appointment',
  'trigger.record.due_date': 'the invoice due date',
  'trigger.record.expires_at': 'the estimate expiry',
}

/** describe.rs children(): a container's child list at path index b (paths in order, then a branch's else). */
function childSteps(s: Step, b: number): Step[] | undefined {
  const paths = s.config?.paths
  if (!Array.isArray(paths)) return undefined
  if (b < paths.length) return Array.isArray(paths[b]?.steps) ? (paths[b].steps as Step[]) : undefined
  if (b === paths.length && s.type === 'branch') return Array.isArray(s.config?.else?.steps) ? (s.config.else.steps as Step[]) : undefined
  return undefined
}

function exitsSummary(c: Record<string, any>): string {
  const exits = c?.exits
  if (!Array.isArray(exits)) return ''
  const parts = exits.map((e: any) => {
    const inner = Array.isArray(e?.steps) ? seqSummary(e.steps as Step[]) : ''
    return `if ${typeof e?.key === 'string' ? e.key : 'done'}: ${inner || 'nothing more'}`
  })
  return parts.length ? ` — ${parts.join('; ')}` : ''
}

/** describe.rs describe_wait. */
export function describeWait(c: Record<string, any>): string {
  switch (dg(c, 'mode') || 'duration') {
    case 'until_time':
      return `Wait until ${ds(c?.at, 'a set time')}`
    case 'until_window':
      return 'Wait until working hours'
    case 'until_anchor': {
      const mins = Math.trunc(dn(c, 'offset_minutes') ?? 0) + Math.trunc(dn(c, 'offset_hours') ?? 0) * 60 + Math.trunc(dn(c, 'offset_days') ?? 0) * 1440
      const a = ANCHOR_LABELS[dg(c, 'anchor')] ?? 'the date on the record'
      if (mins === 0) return `Wait until ${a}`
      const abs = Math.abs(mins)
      const [n, unit] = abs % 1440 === 0 ? ([abs / 1440, 'day'] as const) : abs % 60 === 0 ? ([abs / 60, 'hour'] as const) : ([abs, 'minute'] as const)
      return `Wait until ${srvPlural(n, unit)} ${mins < 0 ? 'before' : 'after'} ${a}`
    }
    case 'until_event': {
      const ev = ({ 'message.received': 'they reply', 'invoice.paid': 'they pay', 'estimate.accepted': 'they accept', 'appointment.booked': 'they book' } as Record<string, string>)[dg(c, 'event')] ?? dg(c, 'event')
      const m = dn(c, 'timeout_minutes')
      const base =
        m !== undefined && m > 0
          ? m % 1440 === 0
            ? `Wait until ${ev} (up to ${srvPlural(m / 1440, 'day')})`
            : m % 60 === 0
              ? `Wait until ${ev} (up to ${srvPlural(m / 60, 'hour')})`
              : `Wait until ${ev} (up to ${Math.trunc(m)} min)`
          : `Wait until ${ev}`
      return `${base}${exitsSummary(c)}`
    }
    case 'until_condition': {
      const poll = dn(c, 'poll_minutes')
      const p = poll !== undefined && poll > 0 ? poll : 15
      return `Wait until the condition is true (checking every ${srvPlural(p, 'minute')})${exitsSummary(c)}`
    }
    default: {
      const amount = dn(c, 'amount') ?? dn(c, 'minutes') ?? 0
      const unit = dg(c, 'unit') || (dn(c, 'minutes') !== undefined ? 'minutes' : 'hours')
      const base = `Wait ${srvPlural(amount, unit)}`
      return c?.window && typeof c.window === 'object' ? `${base}, then resume in working hours` : base
    }
  }
}

/** describe.rs app_name: first letter capitalized, nothing fancier ("slack" -> "Slack"). */
function appNameSrv(toolkit: string): string {
  return toolkit ? toolkit.charAt(0).toUpperCase() + toolkit.slice(1) : 'an app'
}

/** describe.rs tool_phrase: SLACK_SEND_MESSAGE in slack -> "Send message". */
function toolPhraseSrv(tool: string, toolkit: string): string {
  let t = tool.toLowerCase()
  const prefix = `${toolkit.toLowerCase()}_`
  if (t.startsWith(prefix)) t = t.slice(prefix.length)
  t = t.replace(/_/g, ' ')
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Run an action'
}

function pathNames(c: Record<string, any>): string[] {
  return Array.isArray(c?.paths) ? c.paths.map((p: any) => (typeof p?.name === 'string' ? p.name : 'Path')) : []
}

const FORMAT_OP_WORDS: Record<string, string> = {
  date_format: 'show a date', date_add: 'move a date', currency: 'money',
  upper: 'text', lower: 'text', title: 'text', trim: 'text', replace: 'text', truncate: 'text', digits: 'text', first_word: 'text',
  split: 'a list', join: 'a list', count: 'a list', first: 'a list', last: 'a list', default: 'fallback value',
}

/** One step in plain words, from its config alone (describe.rs describe_step; the step's name is not part of this — the label rule lives with the caller). */
export function describeStep(step: { type: string; config: Record<string, any> }): string {
  const c = step.config ?? {}
  const g = (k: string) => dg(c, k)
  switch (step.type) {
    case 'sms':
      return `Text “${srvClip(g('body'), 70)}”`
    case 'email':
      return `Email “${srvClip(g('subject'), 60)}”`
    case 'wait':
      return describeWait(c)
    case 'branch': {
      const names = pathNames(c)
      return `Check: ${names.length ? names.join(' / ') : 'conditions'}`
    }
    case 'split':
      return 'Split test'
    case 'router': {
      const names = pathNames(c)
      return `Do all of these that match: ${names.length ? names.join(' / ') : 'the paths'}`
    }
    case 'goal': {
      const evs = Array.isArray(c.events) ? c.events.filter((e: any) => typeof e === 'string') : g('events').split(',').map((s) => s.trim()).filter(Boolean)
      const what = evs.length ? evs.join(' or ') : 'the goal happens'
      return `Goal: jump here as soon as ${what}${g('then') === 'continue' ? ', then carry on' : ''}`
    }
    case 'goto':
      return `Go to step ${g('target')}`
    case 'approve': {
      const t = g('title')
      return t ? `Wait for your OK: ${srvClip(t, 60)}` : 'Wait for your OK'
    }
    case 'lookup': {
      const src = g('source') === 'billing' ? 'estimates and invoices' : g('source') === 'cal' ? 'the calendar' : 'contacts and deals'
      const s = g('save_as')
      return `Look up the record in ${src}${s ? ` and save it as ${s}` : ''}`
    }
    case 'storage': {
      const s = g('save_as')
      switch (g('op')) {
        case 'set':
          return `Remember across runs: ${g('key')} = “${srvClip(g('value'), 40)}”`
        case 'incr':
          return `Add one to the ${g('key')} counter (remembered across runs)`
        case 'delete':
          return `Forget the remembered value ${g('key')}`
        default:
          return `Read the remembered value ${g('key')}${s ? ` into ${s}` : ''}`
      }
    }
    case 'digest': {
      const s = g('save_as')
      return g('mode') === 'flush' ? `Release the ${g('name')} digest${s ? ` as ${s}` : ''}` : `Add this to the ${g('name')} digest`
    }
    case 'code':
      return `Custom step (${g('language') || 'javascript'}): ${srvClip(g('code').split('\n')[0] ?? '', 50)}`
    case 'collect': {
      const fields = Array.isArray(c.fields) ? c.fields : []
      const f = fields[0] ?? {}
      const q = typeof f?.question === 'string' ? f.question : ''
      const field = typeof f?.field === 'string' ? f.field : ''
      if (!q) return `Ask questions and save the answers${exitsSummary(c)}`
      return `Ask “${srvClip(q, 60)}” and save the answer to ${field}${fields.length > 1 ? ` (${fields.length} questions in all)` : ''}${exitsSummary(c)}`
    }
    case 'loop':
      return `For each item in ${g('over').replace(/^trigger\.data\./, '').replace(/^vars\./, '')}`
    case 'set_variable':
      return `Remember ${g('name')} = “${srvClip(g('value'), 40)}”`
    case 'formatter':
      return `Format: ${FORMAT_OP_WORDS[g('op')] ?? g('op')}`
    case 'ai': {
      const task = g('task')
      if (task === 'summarize') return `AI summarizes: ${srvClip(g('input'), 50)}`
      if (task === 'translate') return `AI translates into ${g('language')}: ${srvClip(g('input'), 40)}`
      const verb = task === 'classify' ? 'sorts' : task === 'extract' ? 'pulls out details' : task === 'reply' ? 'writes a reply' : 'helps'
      return `AI ${verb}: ${srvClip(g('prompt'), 50)}`
    }
    case 'filter':
      return 'Only continue if the rules match'
    case 'tag':
      return `${g('action') === 'remove' ? 'Remove' : 'Add'} tag “${g('tag')}”`
    case 'update_contact':
      return `Set ${g('field')} to “${srvClip(g('value'), 40)}”`
    case 'task':
      return `Create task: ${srvClip(g('title'), 60)}`
    case 'note':
      return `Add a CRM note: ${srvClip(g('body'), 50)}`
    case 'deal_stage':
      return `Move the deal to ${g('stage')}`
    case 'notify':
      return `Notify you: ${srvClip(g('message'), 60)}`
    case 'agent':
      return `Agent task: ${srvClip(g('prompt'), 60)}`
    case 'book':
      return `Book: ${srvClip(g('title'), 50)}`
    case 'webhook': {
      const u = g('url')
      let host = ''
      try {
        host = new URL(u).hostname
      } catch {
        host = ''
      }
      return `Call ${host || u}`
    }
    case 'app_action':
      return `${toolPhraseSrv(g('tool'), g('toolkit'))} in ${appNameSrv(g('toolkit'))}`
    case 'enroll':
      return 'Run another automation'
    case 'end':
      return 'End'
    default:
      return step.type
  }
}

const TRIGGER_BASE: Record<string, string> = {
  'contact.created': 'a new contact is added', 'contact.tag_added': 'a tag is added', 'contact.tag_removed': 'a tag is removed', 'contact.updated': 'a contact changes',
  'message.received': 'a customer texts you', 'message.failed': 'a text fails to deliver', 'call.missed': 'a call is missed', 'call.completed': 'a call ends',
  'voicemail.received': 'someone leaves a voicemail', 'tracking_call.attributed': 'a tracked call comes in', 'appointment.booked': 'a booking is made',
  'appointment.rescheduled': 'a booking is moved', 'appointment.canceled': 'a booking is canceled', 'appointment.completed': 'a visit is completed', 'appointment.no_show': 'someone no-shows',
  'meeting.summary_ready': 'a meeting summary is ready', 'estimate.sent': 'an estimate is sent', 'estimate.viewed': 'an estimate is viewed', 'estimate.accepted': 'an estimate is accepted',
  'estimate.declined': 'an estimate is declined', 'estimate.expired': 'an estimate expires', 'invoice.sent': 'an invoice is sent', 'invoice.viewed': 'an invoice is viewed',
  'invoice.overdue': 'an invoice goes overdue', 'invoice.paid': 'an invoice is paid', 'invoice.partially_paid': 'an invoice is part-paid', 'payment.recorded': 'a payment arrives',
  'payment.failed': 'a payment fails', 'deal.created': 'a deal is created', 'deal.stage_changed': 'a deal changes stage', 'task.completed': 'a task is completed',
  'review.received': 'a review is left',
  'form.submitted': 'a form is submitted', 'webhook.received': 'another app calls the webhook', manual: 'you start it by hand',
}

/** The trigger in plain words (describe.rs describe_trigger — the service's wording, raw "09:00" and all, not triggerFace's friendlier paraphrase). */
export function describeTrigger(t: Trigger): string {
  const ty = t?.type ?? ''
  if (ty === 'app_event') {
    const kit = appNameSrv(dg(t, 'toolkit'))
    return t.mode === 'poll' ? `When a new item appears in ${kit}` : `When ${toolPhraseSrv(dg(t, 'trigger_slug'), dg(t, 'toolkit')).toLowerCase()} in ${kit}`
  }
  if (ty === 'date_reached') {
    const f = ds(t?.field, 'a date on their record')
    const off = Math.trunc(dn(t, 'offset_days') ?? 0)
    return `When ${f} arrives${off < 0 ? ` (${-off} days before)` : off > 0 ? ` (${off} days after)` : ''}`
  }
  if (ty === 'inactivity') return `When a contact has been quiet for ${Math.trunc(dn(t, 'days') ?? 30)} days`
  if (ty === 'schedule') {
    const freq = ds(t?.frequency, 'daily')
    return `Every ${freq === 'weekly' ? 'week' : freq === 'monthly' ? 'month' : 'day'} at ${ds(t?.at, '09:00')}`
  }
  const base = TRIGGER_BASE[ty] ?? ty
  const hasFilter = Array.isArray(t?.when?.rules) && t.when.rules.length > 0
  return `When ${base}${hasFilter ? ' (with filters)' : ''}`
}

/** describe.rs seq_summary: one phrase per step, waits folded into the step that follows them. */
function seqSummary(list: Step[]): string {
  const out: string[] = []
  let after: string | null = null
  for (const s of list ?? []) {
    if (s.enabled === false) continue
    const t = s.type
    if (t === 'wait') {
      after = srvLc(describeWait(s.config ?? {})).replace('wait ', '')
      continue
    }
    if (t === 'end') continue
    let part: string
    if (t === 'branch') {
      const parts: string[] = []
      const paths = Array.isArray(s.config?.paths) ? s.config.paths : []
      paths.forEach((p: any, i: number) => {
        const inner = seqSummary(childSteps(s, i) ?? [])
        parts.push(`if ${srvLc(ds(p?.name, 'it matches'))}: ${inner || 'nothing'}`)
      })
      const e = seqSummary(childSteps(s, paths.length) ?? [])
      if (e) parts.push(`otherwise ${e}`)
      part = parts.join('; ')
    } else if (t === 'router') {
      const paths = Array.isArray(s.config?.paths) ? s.config.paths : []
      part = `do all of these that match — ${paths
        .map((p: any, i: number) => {
          const inner = seqSummary(childSteps(s, i) ?? [])
          return `if ${srvLc(ds(p?.name, 'it matches'))}: ${inner || 'nothing'}`
        })
        .join('; also ')}`
    } else if (t === 'goal') {
      const inner = seqSummary(childSteps(s, 0) ?? [])
      part = `${srvLc(describeStep(s))}: ${inner || 'nothing more'}`
    } else if (t === 'approve') {
      const parts = [srvLc(describeStep(s))]
      const paths = Array.isArray(s.config?.paths) ? s.config.paths : []
      paths.forEach((p: any, i: number) => {
        const inner = seqSummary(childSteps(s, i) ?? [])
        if (inner) parts.push(`if ${srvLc(ds(p?.name, 'decided'))}: ${inner}`)
      })
      part = parts.join('; ')
    } else if (t === 'loop') {
      const inner = seqSummary(childSteps(s, 0) ?? [])
      part = `for each item: ${inner || 'nothing'}`
    } else if (t === 'split') {
      part = 'split contacts into test groups'
    } else {
      part = srvLc(describeStep(s))
    }
    out.push(after !== null ? `${after}, ${part}` : part)
    after = null
  }
  return out.join(', then ')
}

/** The whole flow in one sentence (describe.rs describe): trigger phrase, a phrase per step, then the stop rules. */
export function describeFlow(def: DescribeDef): string {
  let s = `${describeTrigger(def.trigger)}, ${seqSummary(def.steps ?? [])}.`
  const ex = (def.exit ?? []).map((e) => (typeof e?.label === 'string' ? e.label.toLowerCase() : '')).filter(Boolean)
  if (ex.length) s += ` Stops if ${ex.join(' or ')}.`
  if (def.stop_on_response === true) s += ' Stops when they reply.'
  if (def.concurrency === 'one_per_contact') s += ' One run per contact at a time.'
  return s
}

/**
 * The summary line the builder header shows. The service joins step phrases
 * into a sentence and lower-cases the first letter to continue it, which
 * mangles a leading "AI" into "aI" ("aI sorts: ."). Fix the acronym back at
 * display time — the wording itself is the service's, only the case is wrong.
 */
export function displaySummary(s?: string | null): string {
  if (!s) return ''
  return s.replace(/^aI(?=\s)/, 'AI').replace(/^ai(?=\s)/, 'AI')
}

const TRIGGER_WORDS: Record<string, string> = {
  manual: 'Started by hand',
  'contact.created': 'When a new contact is added',
  'contact.updated': 'When a contact changes',
  'message.received': 'When someone replies',
  'appointment.booked': 'When an appointment is booked',
  'appointment.canceled': 'When an appointment is canceled',
  'invoice.paid': 'When an invoice is paid',
  'estimate.accepted': 'When an estimate is accepted',
  'form.submitted': 'When a form is submitted',
}

/** A trigger in plain words for list rows: the catalog label when we have it, else the trigger's own face, else a humanised type. */
export function triggerWords(trigger: Trigger | undefined, catalogLabel?: string): string {
  if (!trigger?.type) return 'No trigger set'
  const face = triggerFace(trigger as Record<string, any>)
  if (trigger.type === 'schedule') return face ?? 'On a schedule'
  if (catalogLabel) return catalogLabel.replace(/^When\s+/i, 'When ')
  if (TRIGGER_WORDS[trigger.type]) return TRIGGER_WORDS[trigger.type]
  if (face) return face
  const human = trigger.type.replace(/[._]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
  return `When ${human.charAt(0).toLowerCase()}${human.slice(1)}`
}

/** The channels an automation actually uses, from its steps: "Text · Email · HubSpot". */
export function channelWords(steps: Step[] | undefined): string[] {
  const out: string[] = []
  const push = (w: string) => { if (w && !out.includes(w)) out.push(w) }
  for (const st of steps ?? []) {
    if (st.type === 'sms') push('Text')
    else if (st.type === 'email') push('Email')
    else if (st.type === 'app_action') push(st.config?.toolkit ? humanizeApp(String(st.config.toolkit)) : 'Connected app')
    else if (st.type === 'book') push('Calendar')
    else if (st.type === 'webhook') push('Webhook')
    else if (st.type === 'agent' || st.type === 'ai') push('Agent')
  }
  return out
}

export function ago(iso?: string | null): string {
  if (!iso) return 'Never'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 45) return 'Just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  if (s < 86400 * 7) return `${Math.round(s / 86400)} d ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function when(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function StatusPill({ status, className }: { status: string; className?: string }) {
  const tone =
    status === 'active' || status === 'completed' || status === 'sent' || status === 'ok' ? 'bg-success/10 text-success'
    : status === 'paused' || status === 'waiting' || status === 'dry_run' || status === 'stopped' || status === 'skipped' || status === 'filtered' ? 'bg-warning/15 text-warning-foreground'
    : status === 'failed' ? 'bg-destructive/10 text-destructive'
    : 'bg-muted text-muted-foreground'
  const label = status === 'dry_run' ? 'dry run' : status === 'waiting' ? 'waiting' : status
  return (
    <span className={cn('inline-flex h-5 items-center gap-1 rounded px-1.5 text-[11px] font-semibold capitalize', tone, className)}>
      {status === 'active' && <span className="size-1.5 rounded-full bg-success" />}
      {label}
    </span>
  )
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div role="tablist" className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
      {options.map((o) => (
        <Button variant="custom"
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('rounded px-2.5 py-1 text-xs font-medium transition-colors duration-300 max-md:min-h-9', value === o.value ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground')}
        >
          {o.label}
        </Button>
      ))}
    </div>
  )
}

export const inputCls =
  'h-9 w-full rounded-[var(--radius-control)] border border-border bg-background px-3 text-sm outline-none transition-colors focus:border-primary focus:shadow-glow max-md:h-11'
export const areaCls =
  'min-h-20 w-full rounded-[var(--radius-control)] border border-border bg-background px-3 py-2 text-sm outline-none transition-colors focus:border-primary focus:shadow-glow max-md:text-base'

export function Field({ label, hint, children, error }: { label: string; hint?: React.ReactNode; children: React.ReactNode; error?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      {children}
      {error ? <span className="text-meta text-destructive">{error}</span> : hint ? <span className="text-meta text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

export { Globe }

/** A tool's display name. Composio sometimes gives the slug as the name (SLACK_SEND_MESSAGE): turn that into "Send message". */
export function humanTool(name: string | undefined, slug: string, toolkit: string): string {
  if (name && !/^[A-Z0-9_]+$/.test(name)) return name
  const base = (name ?? slug).toLowerCase().replace(new RegExp(`^${toolkit.toLowerCase()}_`), '').replace(/_/g, ' ')
  return base.charAt(0).toUpperCase() + base.slice(1)
}
