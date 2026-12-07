'use client'

import {
  Bell, Bot, CalendarPlus, CircleStop, Clock, Code2, Database, Filter, Flag, GitFork, Kanban, Layers, Mail, MessageSquare, MessagesSquare, Milestone,
  Plug, Repeat, Route, ScanSearch, Sparkles, Split, SquareCheck, Tag, UserCheck, UserPen, UserPlus,
  Variable, StickyNote, WandSparkles, Webhook, Workflow, Zap, Phone, Radar, Receipt, Users, CalendarDays, Globe,
  CalendarCheck2, CalendarClock, CalendarX2, CircleDollarSign, Hourglass, ListChecks, MousePointerClick, PhoneCall, PhoneMissed, Star, Tags, UserX, Voicemail, type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Step, Trigger } from './types'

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
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('rounded px-2.5 py-1 text-xs font-medium transition-colors duration-300 max-md:min-h-9', value === o.value ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground')}
        >
          {o.label}
        </button>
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
