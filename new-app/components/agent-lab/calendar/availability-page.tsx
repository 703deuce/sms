'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cal, useCal } from '@/lib/calendar/client'
import { DOW, hm, prettyDate, ymd } from '@/lib/calendar/format'
import type { Override, Schedule, TimeOff } from '@/lib/calendar/types'
import { CalFrame, inputCls } from './cal-frame'
import { FieldRow, Modal } from './cal-dialogs'

export function AvailabilityPage() {
  const schedules = useCal<{ items: Schedule[] }>('schedules', ['schedule'])
  const overrides = useCal<{ items: Override[] }>('overrides', ['schedule'])
  const off = useCal<{ items: TimeOff[] }>('time-off', ['schedule'])
  const sched = schedules.data?.items?.[0]
  const tz = sched?.tz ?? 'America/New_York'
  const [dialog, setDialog] = useState<'override' | 'off' | null>(null)
  // Do not render the week with no schedule loaded: every day shows
  // "Unavailable" and time off shows empty until the fetch lands.
  if ((schedules.loading || overrides.loading || off.loading) && !schedules.data) {
    return (
      <CalFrame title="Availability" subtitle="Weekly hours, date overrides and time off. Booking types use these windows.">
        <div className="flex flex-col gap-10">
          <div className="skeleton-shimmer h-40 rounded-[var(--radius-panel)]" />
          <div className="skeleton-shimmer h-20 rounded-[var(--radius-panel)]" />
          <div className="skeleton-shimmer h-20 rounded-[var(--radius-panel)]" />
        </div>
      </CalFrame>
    )
  }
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
  return (
    <CalFrame
      title="Availability"
      subtitle="Weekly hours, date overrides and time off. Booking types use these windows."
      actions={
        <Button variant="outline" onClick={() => setDialog('override')}>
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
            <Button variant="outline" size="sm" onClick={() => setDialog('off')}>Add time off</Button>
          </div>
          {(off.data?.items ?? []).length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No time off on the calendar.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {(off.data?.items ?? []).map((t) => (
                <li key={t.id} className="flex items-center justify-between py-3 text-sm">
                  <span>
                    {fmtSpan(t.start_at, t.end_at, tz)}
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
      {dialog === 'override' && sched && (
        <OverrideDialog
          tz={tz}
          onClose={() => setDialog(null)}
          onSave={async (body) => {
            await cal('overrides', { method: 'POST', body: { schedule_id: sched.id, ...body } })
            overrides.reload()
            setDialog(null)
          }}
        />
      )}
      {dialog === 'off' && (
        <TimeOffDialog
          tz={tz}
          onClose={() => setDialog(null)}
          onSave={async (body) => {
            await cal('time-off', { method: 'POST', body })
            off.reload()
            setDialog(null)
          }}
        />
      )}
    </CalFrame>
  )
}

function fmtSpan(startAt: string, endAt: string, tz: string) {
  const st = hm(startAt, tz)
  const et = hm(endAt, tz)
  // All-day rows are stored as an exclusive end at the next midnight, so "Dec 17 through Dec 17"
  // is 00:00 on the 17th to 00:00 on the 18th. Label the last included day, not the exclusive end.
  const startsMidnight = st === '12 AM' || st === '12:00 AM'
  const endsMidnight = et === '12 AM' || et === '12:00 AM'
  const endForLabel = startsMidnight && endsMidnight ? new Date(new Date(endAt).getTime() - 1000).toISOString() : endAt
  const sd = ymd(startAt, tz)
  const ed = ymd(endForLabel, tz)
  const whole = startsMidnight && (endsMidnight || et === '11:59 PM')
  if (whole) return sd === ed ? prettyDate(startAt, tz) : `${prettyDate(startAt, tz)} – ${prettyDate(endForLabel, tz)}`
  return sd === ed ? `${prettyDate(startAt, tz)}, ${st} – ${et}` : `${prettyDate(startAt, tz)} ${st} – ${prettyDate(endAt, tz)} ${et}`
}

const today = () => new Date().toISOString().slice(0, 10)

function OverrideDialog({ tz, onClose, onSave }: { tz: string; onClose: () => void; onSave: (b: { date: string; ranges: [string, string][] | null; unavailable: boolean }) => Promise<void> }) {
  const [date, setDate] = useState(today())
  const [mode, setMode] = useState<'closed' | 'hours'>('closed')
  const [from, setFrom] = useState('10:00')
  const [to, setTo] = useState('14:00')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit() {
    if (!date) return setErr('Pick a date.')
    if (mode === 'hours' && from >= to) return setErr('The end time must be after the start time.')
    setBusy(true)
    try {
      await onSave({ date, ranges: mode === 'closed' ? null : [[from, to]], unavailable: mode === 'closed' })
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save')
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Date override"
      description={`Change one date's hours. Times are in ${tz}.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={busy}>Save override</Button>
        </>
      }
    >
      <FieldRow label="Date">
        <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
      </FieldRow>
      <fieldset className="flex flex-col">
        <label className="flex h-10 cursor-pointer items-center gap-2 text-sm">
          <input type="radio" name="override-mode" checked={mode === 'closed'} onChange={() => setMode('closed')} className="accent-[var(--primary)]" />
          Unavailable all day
        </label>
        <label className="flex h-10 cursor-pointer items-center gap-2 text-sm">
          <input type="radio" name="override-mode" checked={mode === 'hours'} onChange={() => setMode('hours')} className="accent-[var(--primary)]" />
          Custom hours
        </label>
      </fieldset>
      {mode === 'hours' && (
        <div className="flex items-center gap-2">
          <input type="time" aria-label="From" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="text-sm text-muted-foreground">to</span>
          <input type="time" aria-label="To" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      )}
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    </Modal>
  )
}

function TimeOffDialog({ tz, onClose, onSave }: { tz: string; onClose: () => void; onSave: (b: { start_at: string; end_at: string; reason?: string }) => Promise<void> }) {
  const [start, setStart] = useState(today())
  const [end, setEnd] = useState(today())
  const [allDay, setAllDay] = useState(true)
  const [from, setFrom] = useState('09:00')
  const [to, setTo] = useState('17:00')
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit() {
    if (!start || !end) return setErr('Pick the dates.')
    if (end < start) return setErr('The end date is before the start date.')
    if (!allDay && start === end && from >= to) return setErr('The end time must be after the start time.')
    setBusy(true)
    try {
      await onSave({
        start_at: allDay ? start : `${start}T${from}`,
        end_at: allDay ? end : `${end}T${to}`,
        reason: reason.trim() || undefined,
      })
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save')
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Add time off"
      description={`Nobody can book you during this time. Times are in ${tz}.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={busy}>Add time off</Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label="From">
          <input type="date" className={inputCls} value={start} onChange={(e) => (setStart(e.target.value), end < e.target.value && setEnd(e.target.value))} />
        </FieldRow>
        <FieldRow label="Through">
          <input type="date" className={inputCls} value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </FieldRow>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
        All day
      </label>
      {!allDay && (
        <div className="flex items-center gap-2">
          <input type="time" aria-label="Start time" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="text-sm text-muted-foreground">to</span>
          <input type="time" aria-label="End time" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      )}
      <FieldRow label="Reason (optional)">
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Vacation, holiday…" />
      </FieldRow>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    </Modal>
  )
}
