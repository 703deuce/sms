import type { CallRow } from './types'

export const DEFAULT_TZ = 'America/New_York'

export function phoneFmt(p: string | null | undefined): string {
  if (!p) return 'Unknown caller'
  const m = p.match(/^\+1(\d{3})(\d{3})(\d{4})$/)
  if (m) return `(${m[1]}) ${m[2]}-${m[3]}`
  return p
}

export function dur(s: number | null | undefined): string {
  if (s == null || s <= 0) return '–'
  const m = Math.floor(s / 60)
  const r = s % 60
  if (m === 0) return `${r}s`
  return `${m}:${String(r).padStart(2, '0')}`
}

export function durLong(s: number | null | undefined): string {
  if (!s) return '0:00'
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function money(cents: number | null | undefined): string {
  if (cents == null) return '–'
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: cents % 100 === 0 ? 0 : 2 })
}

export function pct(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–'
  return `${Math.round(n)}%`
}

export function whenFull(iso: string, tz = DEFAULT_TZ): string {
  return new Date(iso).toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function dayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

export function relTime(iso: string, now = Date.now()): string {
  const s = Math.round((now - new Date(iso).getTime()) / 1000)
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  if (s < 86400 * 7) return `${Math.round(s / 86400)} d ago`
  return whenFull(iso)
}

export const CHANNEL_LABEL: Record<string, string> = {
  google_ads: 'Google Ads', gbp: 'Google Business Profile', meta: 'Meta ads', organic: 'Organic search', referral: 'Referral', direct: 'Direct',
  social: 'Social', print: 'Print', radio_tv: 'Radio and TV', directory: 'Directory', other: 'Other', other_paid: 'Other paid', campaign: 'Campaign',
}
export const channelLabel = (c: string | null | undefined) => (c ? CHANNEL_LABEL[c] ?? c.replaceAll('_', ' ') : '')
export const SOURCE_CHANNELS = ['google_ads', 'gbp', 'meta', 'organic', 'referral', 'direct', 'social', 'print', 'radio_tv', 'directory', 'other']

export const LEAD_STATUS: Record<string, string> = {
  contacted: 'Contacted', needs_follow_up: 'Needs follow-up', in_progress: 'In progress', closed_won: 'Closed won', closed_lost: 'Closed lost', not_a_lead: 'Not a lead',
}

export const STATUS_LABEL: Record<string, string> = {
  answered: 'Answered', missed: 'Missed', voicemail: 'Voicemail', ringing: 'Ringing', in_progress: 'In progress', blocked: 'Blocked', failed: 'Failed', completed: 'Completed',
}

export function callTitle(c: Pick<CallRow, 'contact_name' | 'caller'>): string {
  return c.contact_name?.trim() || phoneFmt(c.caller)
}

export function isPaid(channel: string | null | undefined): boolean {
  return channel === 'google_ads' || channel === 'meta' || channel === 'other_paid'
}

export function csvCell(v: unknown): string {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function parseSchedule(s: unknown): { tz?: string; weekly?: Record<string, [string, string][]> } | null {
  if (!s) return null
  if (typeof s === 'string') {
    try {
      return JSON.parse(s)
    } catch {
      return null
    }
  }
  return s as { tz?: string; weekly?: Record<string, [string, string][]> }
}
