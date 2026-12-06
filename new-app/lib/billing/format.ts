/**
 * Display helpers. No middle-dot meta strings (frontend-design).
 * Money is formatted from integer cents only — never (cents / 100) as a float:
 * a float division can render a cent off ($279.25 for 27926 cents) in some
 * paths, and every total on the page must read exactly what the service stored.
 */
export function money(cents: number | null | undefined, currency = 'usd') {
  const c = Math.trunc(cents ?? 0)
  const sign = c < 0 ? '-' : ''
  const abs = Math.abs(c)
  const dollars = Math.floor(abs / 100)
  const rem = abs % 100
  try {
    const parts = new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase(), currencyDisplay: 'narrowSymbol' }).formatToParts(0)
    const sym = parts.find((p) => p.type === 'currency')?.value ?? '$'
    return `${sign}${sym}${new Intl.NumberFormat('en-US').format(dollars)}.${String(rem).padStart(2, '0')}`
  } catch {
    return `${sign}$${dollars}.${String(rem).padStart(2, '0')}`
  }
}

export function shortDate(iso?: string | null) {
  if (!iso) return ''
  const day = iso.match(/^(\d{4})-(\d{2})-(\d{2})/)
  // Date-only values are calendar dates, not UTC instants (avoids a day shift in Eastern time).
  if (day && (iso.length === 10 || iso.slice(10).startsWith('T00:00:00'))) {
    const d = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d)
  }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }).format(d)
}

export function prettyTerms(t?: string | null) {
  if (!t) return ''
  const s = t.trim()
  if (s === 'custom') return ''
  if (s === 'due_on_receipt' || s === 'net_0') return 'Due on receipt'
  const m = s.match(/^net[_-]?(\d+)$/i)
  if (m) return `Net ${m[1]}`
  return s
}

/** Payment terms the invoice editor offers; "custom" means a hand-picked due date. */
export const PAYMENT_TERMS = [
  ['due_on_receipt', 'Due on receipt'],
  ['net_7', 'Net 7'],
  ['net_15', 'Net 15'],
  ['net_30', 'Net 30'],
  ['net_45', 'Net 45'],
  ['net_60', 'Net 60'],
  ['custom', 'Custom date'],
] as const

export function termsDays(t?: string | null): number | null {
  if (!t || t === 'custom') return null
  if (t === 'due_on_receipt') return 0
  const m = t.match(/^net[_-]?(\d+)$/i)
  return m ? Number(m[1]) : null
}

/** "Texted +1 703..., emailed a@b.com" from the per-channel results the billing service returns. */
export function deliverySummary(ds: { channel: string; status: string; to?: string; error?: string | null }[] | undefined): { ok: boolean; text: string } {
  const list = ds ?? []
  if (!list.length) return { ok: false, text: 'Nothing was sent' }
  const parts = list.map((d) => {
    const what = d.channel === 'sms' ? 'Text' : 'Email'
    if (d.status === 'sent') return `${what} sent to ${d.to ?? 'the customer'}`
    if (d.status === 'dry_run') return `${what} recorded as a preview (not sent)`
    if (d.status === 'skipped') return `${what} skipped: ${d.error ?? 'no address'}`
    return `${what} failed${d.error ? `: ${d.error}` : ''}`
  })
  return { ok: list.some((d) => d.status === 'sent'), text: parts.join('. ') }
}

export function relativeTime(iso?: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const sec = Math.round((Date.now() - d.getTime()) / 1000)
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  const abs = Math.abs(sec)
  if (abs < 60) return rtf.format(-Math.round(sec), 'second')
  if (abs < 3600) return rtf.format(-Math.round(sec / 60), 'minute')
  if (abs < 86400) return rtf.format(-Math.round(sec / 3600), 'hour')
  if (abs < 86400 * 14) return rtf.format(-Math.round(sec / 86400), 'day')
  return shortDate(iso)
}

export function statusLabel(s: string) {
  const t = s.replace(/_/g, ' ')
  return t ? t[0].toUpperCase() + t.slice(1) : t
}

/** Harbor / Stripe-study default brand accent. Documents use the brand gradient when this is the accent (no raw hex in components). */
export const HARBOR_ACCENT = '#1652f0'
export function isHarborAccent(value?: string | null) {
  if (!value) return true
  return value.trim().toLowerCase() === HARBOR_ACCENT
}
