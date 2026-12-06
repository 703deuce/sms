/** Display helpers. No middle-dot meta strings (frontend-design). */

export function money(cents: number | null | undefined, currency = 'usd') {
  const n = (cents ?? 0) / 100
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase(), currencyDisplay: 'narrowSymbol' }).format(n)
  } catch {
    return `$${n.toFixed(2)}`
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
  const m = s.match(/^net[_-]?(\d+)$/i)
  if (m) return `Net ${m[1]}`
  return s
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
