'use client'

import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cal, useCal } from '@/lib/calendar/client'
import { DOW } from '@/lib/calendar/format'
import type { Override, Schedule, TimeOff } from '@/lib/calendar/types'
import { CalFrame, inputCls } from './cal-frame'

export function AvailabilityPage() {
  const schedules = useCal<{ items: Schedule[] }>('schedules', ['schedule'])
  const overrides = useCal<{ items: Override[] }>('overrides', ['schedule'])
  const off = useCal<{ items: TimeOff[] }>('time-off', ['schedule'])
  const sched = schedules.data?.items?.[0]
  async function setWeekly(dow: number, enabled: boolean, ranges: [string, string][]) {
    if (!sched) return
    const weekly = (sched.weekly ?? []).filter((w) => w.dow !== dow)
    if (enabled) weekly.push({ dow, ranges })
    weekly.sort((a, b) => a.dow - b.dow)
    try {
      await cal(`schedules/${sched.id}`, { method: 'PATCH', body: { weekly } })
      schedules.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  async function addOverride() {
    if (!sched) return
    const date = prompt('Date (YYYY-MM-DD)')
    if (!date) return
    const closed = confirm('Mark this date unavailable? Cancel to set custom hours instead.')
    try {
      await cal('overrides', { method: 'POST', body: { schedule_id: sched.id, date, ranges: closed ? null : [['10:00', '14:00']], unavailable: closed } })
      overrides.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  return (
    <CalFrame
      title="Availability"
      subtitle="Weekly hours, date overrides and time off. Booking types use these windows."
      actions={
        <Button variant="outline" onClick={() => void addOverride()}>
          Date override
        </Button>
      }
    >
      <div className="flex flex-col gap-10">
        <section>
          <h2 className="text-section-title">{sched?.name ?? 'Working hours'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Timezone: {sched?.tz ?? 'America/New_York'}</p>
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {DOW.map((name, dow) => {
              const row = sched?.weekly.find((w) => w.dow === dow)
              const on = Boolean(row && row.ranges.length)
              const range = row?.ranges[0] ?? (['09:00', '17:00'] as [string, string])
              return (
                <li key={dow} className="flex flex-wrap items-center gap-3 py-3">
                  <label className="flex w-40 items-center gap-2 text-sm">
                    <input type="checkbox" checked={on} onChange={(e) => void setWeekly(dow, e.target.checked, [range])} />
                    {name}
                  </label>
                  {on && (
                    <div className="flex items-center gap-2">
                      <input type="time" className={inputCls + ' w-32'} value={range[0]} onChange={(e) => void setWeekly(dow, true, [[e.target.value, range[1]]])} />
                      <span className="text-muted-foreground">to</span>
                      <input type="time" className={inputCls + ' w-32'} value={range[1]} onChange={(e) => void setWeekly(dow, true, [[range[0], e.target.value]])} />
                    </div>
                  )}
                  {!on && <span className="text-sm text-muted-foreground">Unavailable</span>}
                </li>
              )
            })}
          </ul>
        </section>
        <section>
          <h2 className="text-section-title">Date overrides</h2>
          {(overrides.data?.items ?? []).length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No overrides. Use these for holidays or a Saturday opening.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {(overrides.data?.items ?? []).map((o) => (
                <li key={o.id} className="flex items-center justify-between py-3 text-sm">
                  <span>
                    {o.date} · {o.ranges ? o.ranges.map((r) => r.join('–')).join(', ') : 'Unavailable'}
                  </span>
                  <Button variant="ghost" size="sm" onClick={async () => { await cal(`overrides/${o.id}`, { method: 'DELETE' }); overrides.reload() }}>
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-section-title">Time off</h2>
            <Button variant="outline" size="sm" onClick={async () => {
              const start = prompt('Starts (YYYY-MM-DD or ISO)')
              if (!start) return
              const end = prompt('Ends (YYYY-MM-DD or ISO)')
              if (!end) return
              const reason = prompt('Reason (optional)') || undefined
              try {
                await cal('time-off', { method: 'POST', body: { start_at: start.length === 10 ? `${start}T00:00:00` : start, end_at: end.length === 10 ? `${end}T23:59:00` : end, reason } })
                off.reload()
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'Could not save')
              }
            }}>Add time off</Button>
          </div>
          {(off.data?.items ?? []).length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No time off on the calendar.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {(off.data?.items ?? []).map((t) => (
                <li key={t.id} className="flex items-center justify-between py-3 text-sm">
                  <span>
                    {t.start_at.slice(0, 16).replace('T', ' ')} – {t.end_at.slice(0, 16).replace('T', ' ')}
                    {t.reason ? ` · ${t.reason}` : ''}
                  </span>
                  <Button variant="ghost" size="sm" onClick={async () => { await cal(`time-off/${t.id}`, { method: 'DELETE' }); off.reload() }}>
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </CalFrame>
  )
}
