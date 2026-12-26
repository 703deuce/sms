import { parseEventTime } from '@/lib/agent-lab/progress'

/** An activity timestamp as local calendar time, e.g. "Dec 26, 4:35 AM". */
export function formatActivityTime(ts: string | number | null | undefined, timeZone?: string, locale?: string): string {
  const ms = parseEventTime(ts)
  if (ms == null || !Number.isFinite(ms)) return ''
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}) })
}
