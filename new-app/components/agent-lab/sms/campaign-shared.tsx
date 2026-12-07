'use client'

import { cn } from '@/lib/utils'

/** Shared campaign types and small pieces used by the SMS campaigns list and the composer. */
export type Audience = { all?: boolean; none?: boolean; lists?: string[]; segments?: string[]; keywords?: string[]; contacts?: string[]; tags?: string[] }
export type CampaignStats = {
  recipients: number; sent: number; not_sent: number; audience_size: number; excluded_opted_out: number; selected: number; segments_per_message: number
  mms: boolean; estimated_segments: number; delivered: number; failed: number; replies: number; opt_outs: number; clicks: number; unique_clicks: number
}
export type Campaign = {
  id: string; name: string; body: string; from: string; audience: Audience; status: string; scheduled_at: string | null; created_by: string
  created_at: string; sent_at: string | null; media: string[]; footer: string | null; recurrence: { freq: string; every: number; until: string | null; count?: number | null } | null
  timezone: string | null; parent_id: string | null; track_links: boolean; stats: CampaignStats
  links?: { code: string; url: string; clicks: number; unique: number }[]
}
/** A Contacts (CRM) list or segment as SMS sees it: reachable people and how many opted out. */
export type ListRow = { id: string; name: string; contacts: number; opted_out: number }
export type Audiences = { items: ListRow[]; segments: ListRow[]; keywords: { keyword: string; contacts: number }[]; tags: { tag: string; contacts: number }[]; subscribed: number; contacts: number; crm_error?: string | null }

export const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft', scheduled: 'Scheduled', sending: 'Sending', sent: 'Sent', dry_run: 'Sent (dry run)', canceled: 'Canceled', failed: 'Failed',
}

export function StatusPill({ status, recurring }: { status: string; recurring?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1.5 rounded-full px-2 text-[11.5px] font-medium whitespace-nowrap',
        status === 'sent' && 'bg-success/10 text-success',
        status === 'dry_run' && 'bg-warning/12 text-warning-foreground',
        (status === 'scheduled' || status === 'sending') && 'bg-accent text-accent-foreground',
        (status === 'draft' || status === 'canceled') && 'bg-muted text-muted-foreground',
        status === 'failed' && 'bg-destructive/10 text-destructive',
      )}
    >
      <span className={cn('size-1.5 rounded-full bg-current', status === 'sending' && 'animate-pulse')} aria-hidden />
      {STATUS_LABEL[status] ?? status}
      {recurring && <span className="text-current/70">· repeats</span>}
    </span>
  )
}

export function pct(n: number, d: number): string {
  return d > 0 ? `${Math.round((n / d) * 100)}%` : '–'
}

export function audienceLabel(a: Audience, aud?: Audiences | null): string {
  if (a.all) return 'All subscribers'
  const names: string[] = []
  for (const id of a.lists ?? []) names.push(aud?.items.find((l) => l.id === id)?.name ?? 'List')
  for (const id of a.segments ?? []) names.push(aud?.segments.find((s) => s.id === id)?.name ?? 'Segment')
  for (const k of a.keywords ?? []) names.push(`Texted ${k}`)
  for (const t of a.tags ?? []) names.push(`Tag: ${t}`)
  if (a.contacts?.length) names.push(`${a.contacts.length} contact${a.contacts.length === 1 ? '' : 's'}`)
  return names.length ? names.join(', ') : 'No one yet'
}

export const TIMEZONES = [
  { id: 'America/New_York', label: 'Eastern (ET)' },
  { id: 'America/Chicago', label: 'Central (CT)' },
  { id: 'America/Denver', label: 'Mountain (MT)' },
  { id: 'America/Phoenix', label: 'Arizona (MST)' },
  { id: 'America/Los_Angeles', label: 'Pacific (PT)' },
  { id: 'America/Anchorage', label: 'Alaska (AKT)' },
  { id: 'Pacific/Honolulu', label: 'Hawaii (HT)' },
  { id: 'UTC', label: 'UTC' },
]

/** Wall-clock date + time in a named zone -> ISO instant (no library: find the offset that zone has at that moment). */
export function zonedToIso(date: string, time: string, tz: string): string | null {
  if (!date || !time) return null
  const guess = new Date(`${date}T${time}:00Z`)
  if (Number.isNaN(guess.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(guess).reduce<Record<string, string>>((m, p) => ((m[p.type] = p.value), m), {})
  const asZone = Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!)
  return new Date(guess.getTime() - (asZone - guess.getTime())).toISOString()
}

/** ISO instant -> { date, time } wall clock in a zone (for editing a scheduled campaign). */
export function isoToZoned(iso: string, tz: string): { date: string; time: string } {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(iso)).reduce<Record<string, string>>((m, x) => ((m[x.type] = x.value), m), {})
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

export function whenLabel(iso: string | null, tz?: string | null): string {
  if (!iso) return ''
  const zone = tz || 'America/New_York'
  const s = new Date(iso).toLocaleString('en-US', { timeZone: zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const abbr = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' }).formatToParts(new Date(iso)).find((p) => p.type === 'timeZoneName')?.value
  return `${s} ${abbr ?? ''}`.trim()
}

/** Merge fields as the Rust service renders them ({{first_name|fallback}}). */
export function renderMerge(body: string, name: string | null): string {
  const [first = '', ...rest] = (name ?? '').trim().split(/\s+/).filter(Boolean)
  return body
    .replace(/\{\{\s*(\w+)\s*(?:\|([^}]*))?\}\}/g, (_m, k: string, fb?: string) => {
      const v = k === 'first_name' ? first : k === 'last_name' ? rest.join(' ') : k === 'phone' ? '(555) 010-0000' : ''
      return v || (fb?.trim() ?? (k === 'first_name' ? 'there' : ''))
    })
    .replace(/\{first_name\}/g, first || 'there')
}
