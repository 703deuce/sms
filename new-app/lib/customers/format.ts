export function money(cents: number, compact = false): string {
  const d = cents / 100
  if (compact && Math.abs(d) >= 1000) {
    return `$${(d / 1000).toFixed(d >= 100_000 ? 0 : 1).replace(/\.0$/, '')}k`
  }
  return d.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
}

/**
 * R-PICK (page fix plan, Dec 9): the shared contacts table keeps a placeholder in the phone column when a contact has
 * no usable number of its own: "email:<id>" for an email-only contact and "shared:<id>" when another contact already
 * holds the number (constants NOPHONE / SHAREDPHONE in the Rust services). Those are internal keys, never a phone
 * number, so every display goes through this and gets '' for them.
 */
export const PLACEHOLDER_PHONE_PREFIXES = ['email:', 'shared:'] as const

export function realPhone(p: string | null | undefined): string {
  if (!p) return ''
  return PLACEHOLDER_PHONE_PREFIXES.some((pre) => p.startsWith(pre)) ? '' : p
}

export function prettyPhone(raw: string | null | undefined): string {
  const p = realPhone(raw)
  if (!p) return ''
  const d = p.replace(/\D/g, '')
  const n = d.length === 11 && d.startsWith('1') ? d.slice(1) : d
  return n.length === 10 ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}` : p
}

/** Display name for a contact: name, else phone, else email (email-only contacts have no phone). */
export function contactLabel(c: { name?: string | null; phone?: string | null; email?: string | null }): string {
  return c.name?.trim() || prettyPhone(c.phone) || c.email || 'Unnamed contact'
}

export function initials(name: string | null | undefined, fallback = '#'): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return fallback
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

const TZ = 'America/New_York'

/** "just now", "12m", "3h", "Yesterday", "Tue", "Dec 1", "Dec 1, 2025" */
export function relTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const t = new Date(iso)
  const diff = (Date.now() - t.getTime()) / 1000
  if (diff >= 0 && diff < 60) return 'just now'
  if (diff >= 0 && diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff >= 0 && diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff >= 0 && diff < 172800) return 'Yesterday'
  const sameYear = t.getFullYear() === new Date().getFullYear()
  return t.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
}

/** "Tue, Dec 1 at 9:00 AM" */
export function fullTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const t = new Date(iso)
  const d = t.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' })
  const h = t.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
  return `${d} at ${h}`
}

export function dayLabel(iso: string): string {
  const t = new Date(iso)
  const key = (x: Date) => x.toLocaleDateString('en-CA', { timeZone: TZ })
  const today = new Date()
  const yest = new Date(Date.now() - 86400000)
  if (key(t) === key(today)) return 'Today'
  if (key(t) === key(yest)) return 'Yesterday'
  return t.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric' })
}

/** Due label relative to today in ET: "Overdue since Dec 3", "Today", "Tomorrow", "Fri, Dec 12". */
export function dueLabel(iso: string | null | undefined): { text: string; tone: 'overdue' | 'today' | 'soon' | 'later' | 'none' } {
  if (!iso) return { text: 'No due date', tone: 'none' }
  const key = (x: Date) => x.toLocaleDateString('en-CA', { timeZone: TZ })
  const t = new Date(iso)
  const today = key(new Date())
  const tomorrow = key(new Date(Date.now() + 86400000))
  const k = key(t)
  const short = t.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' })
  if (k < today) return { text: `Overdue since ${short}`, tone: 'overdue' }
  if (k === today) return { text: 'Today', tone: 'today' }
  if (k === tomorrow) return { text: 'Tomorrow', tone: 'soon' }
  return { text: short, tone: 'later' }
}

export function daysSince(iso: string | null | undefined): number {
  if (!iso) return 0
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
}

export const LIFECYCLE_LABEL: Record<string, string> = {
  lead: 'Lead',
  prospect: 'Prospect',
  customer: 'Customer',
  past: 'Past customer',
  other: 'Other',
}
