'use client'

import {
  Bell, Bot, CalendarPlus, CircleStop, Clock, Code2, Database, Filter, Flag, GitFork, Kanban, Layers, Mail, MessageSquare, MessagesSquare, Milestone,
  Plug, Repeat, Route, ScanSearch, Sparkles, Split, SquareCheck, Tag, UserCheck, UserPen, UserPlus,
  Variable, StickyNote, WandSparkles, Webhook, Workflow, Zap, Phone, Radar, Receipt, Users, CalendarDays, Globe, type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'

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
