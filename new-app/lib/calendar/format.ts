export const DOW = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const DOW_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MON_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function tzDate(iso: string, tz: string) {
  try {
    return new Date(new Date(iso).toLocaleString('en-US', { timeZone: tz }))
  } catch {
    return new Date(iso)
  }
}

export function parts(iso: string, tz: string) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
  const map: Record<string, string> = {}
  for (const p of dtf.formatToParts(new Date(iso))) {
    if (p.type !== 'literal') map[p.type] = p.value
  }
  return map
}

export function ymd(iso: string, tz: string) {
  const p = parts(iso, tz)
  const m = p.month.padStart(2, '0')
  const d = p.day.padStart(2, '0')
  return `${p.year}-${m}-${d}`
}

export function hm(iso: string, tz: string) {
  const p = parts(iso, tz)
  const hour = p.hour
  const minute = p.minute
  const dayPeriod = p.dayPeriod ?? ''
  return minute === '00' ? `${hour} ${dayPeriod}`.trim() : `${hour}:${minute} ${dayPeriod}`.trim()
}

export function timeRange(start: string, end: string, tz: string, allDay?: boolean) {
  if (allDay) return 'All day'
  return `${hm(start, tz)} – ${hm(end, tz)}`
}

export function prettyDate(iso: string, tz: string) {
  const p = parts(iso, tz)
  const month = MON[Number(p.month) - 1]
  return `${p.weekday}, ${month} ${p.day}`
}

export function monthTitle(d: Date, tz: string) {
  const iso = d.toISOString()
  const p = parts(iso, tz)
  return `${MON[Number(p.month) - 1]} ${p.year}`
}

export function addDays(isoOrDate: string | Date, days: number) {
  const d = new Date(isoOrDate)
  d.setUTCDate(d.getUTCDate() + days)
  return d
}

export function startOfDayUtc(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

/** Monday of the week containing `d`, in the given tz, returned as a Date at local 00:00 of that Monday (as UTC instant). */
export function startOfWeek(d: Date, tz: string) {
  // Use the calendar date in tz, then walk back to Monday.
  const p = parts(d.toISOString(), tz)
  const local = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)))
  const wd = local.getUTCDay() // 0 sun
  const back = wd === 0 ? 6 : wd - 1
  local.setUTCDate(local.getUTCDate() - back)
  // interpret midnight in tz as UTC
  return fromLocalParts(local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate(), 0, 0, tz)
}

export function fromLocalParts(year: number, month: number, day: number, hour: number, minute: number, tz: string) {
  // Approximate: format a UTC guess and correct the offset.
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0))
  const shown = parts(guess.toISOString(), tz)
  const shownMin = Number(shown.hour === '12' && (shown.dayPeriod || '').toLowerCase().startsWith('a') ? 0 : hourFrom(shown)) * 60 + Number(shown.minute)
  const wantMin = hour * 60 + minute
  // Also date may shift; compute delta on the timestamp
  const shownDate = Date.UTC(Number(shown.year), Number(shown.month) - 1, Number(shown.day), 0, shownMin)
  const wantDate = Date.UTC(year, month - 1, day, 0, wantMin)
  return new Date(guess.getTime() + (wantDate - shownDate))
}

function hourFrom(p: Record<string, string>) {
  let h = Number(p.hour)
  const ap = (p.dayPeriod || '').toLowerCase()
  if (ap.startsWith('p') && h !== 12) h += 12
  if (ap.startsWith('a') && h === 12) h = 0
  return h
}

export function iso(d: Date) {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

export function rrLabel(rrule?: string | null) {
  if (!rrule) return null
  const u = rrule.toUpperCase()
  if (u.includes('FREQ=DAILY')) return u.includes('INTERVAL=2') ? 'Every 2 days' : 'Daily'
  if (u.includes('FREQ=WEEKLY')) return 'Weekly'
  if (u.includes('FREQ=MONTHLY')) return 'Monthly'
  if (u.includes('FREQ=YEARLY')) return 'Yearly'
  return 'Repeats'
}

export { DOW, DOW_SHORT, MON, MON_SHORT }
