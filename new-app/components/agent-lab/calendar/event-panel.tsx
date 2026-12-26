'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { CalendarClock, ExternalLink, MapPin, Trash2, User, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { cal } from '@/lib/calendar/client'
import { prettyDate, rrLabel, timeRange } from '@/lib/calendar/format'
import type { Appointment, Calendar, Guest } from '@/lib/calendar/types'
import { cn } from '@/lib/utils'
import { inputCls } from './cal-frame'
import { ConfirmDialog } from './cal-dialogs'
import { ContactPicker } from './contact-picker'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'

export function EventPanel({
  open,
  appointment,
  calendars,
  tz,
  onClose,
  onChanged,
  variant = 'side',
}: {
  open: boolean
  appointment: Appointment | null
  calendars: Calendar[]
  tz: string
  onClose: () => void
  onChanged: (next?: Appointment) => void
  variant?: 'side' | 'sheet'
}) {
  if (variant === 'sheet') {
    return (
      <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
        <SheetContent className="w-full sm:max-w-md overflow-y-auto">
          <SheetTitle className="sr-only">Event</SheetTitle>
          <SheetDescription className="sr-only">Event details</SheetDescription>
          {appointment && <EventForm appointment={appointment} calendars={calendars} tz={tz} onClose={onClose} onChanged={onChanged} />}
        </SheetContent>
      </Sheet>
    )
  }
  if (!open || !appointment) {
    return (
      <aside className="hidden w-[340px] shrink-0 border-l border-border bg-background lg:block">
        <div className="flex h-full items-center justify-center px-8 text-center text-sm text-muted-foreground">
          Select an event, or drag on the grid to create one.
        </div>
      </aside>
    )
  }
  return (
    <aside className="hidden w-[340px] shrink-0 overflow-y-auto border-l border-border bg-background lg:block">
      <EventForm appointment={appointment} calendars={calendars} tz={tz} onClose={onClose} onChanged={onChanged} />
    </aside>
  )
}

function EventForm({
  appointment,
  calendars,
  tz,
  onClose,
  onChanged,
}: {
  appointment: Appointment
  calendars: Calendar[]
  tz: string
  onClose: () => void
  onChanged: (next?: Appointment) => void
}) {
  const durOf = (a: Appointment) => Math.max(5, Math.round((new Date(a.end_at).getTime() - new Date(a.start_at).getTime()) / 60000))
  const contactOf = (a: Appointment) => (a.contact_id ? { id: a.contact_id, label: a.contact_name || a.contact_phone || 'Contact' } : null)
  const [title, setTitle] = useState(appointment.title)
  const [notes, setNotes] = useState(appointment.notes ?? '')
  const [location, setLocation] = useState(appointment.location_value ?? '')
  const [meet, setMeet] = useState(appointment.meet_url ?? '')
  const [guestText, setGuestText] = useState((appointment.guests ?? []).map((g) => g.email).join(', '))
  const [calendarId, setCalendarId] = useState(appointment.calendar_id ?? 'cal_mine')
  const [contact, setContact] = useState<{ id: string; label: string } | null>(contactOf(appointment))
  const [duration, setDuration] = useState(durOf(appointment))
  const [notify, setNotify] = useState(Boolean(appointment.notify))
  // Per-appointment reminder timing, in minutes before the start: [] = business
  // default, [0] = when booked, anything else = that many minutes before.
  // The server stores plain numbers ([1440, 60]) or { minutes } objects.
  const minutesOf = (rs?: unknown): number[] => {
    if (!Array.isArray(rs)) return []
    return rs
      .map((r) => (typeof r === 'number' ? r : (r as { minutes?: number })?.minutes ?? NaN))
      .filter((n) => Number.isFinite(n) && n >= 0)
  }
  // Up to three reminders per appointment, each with its own timing (minutes
  // before the start; 0 = when booked). Empty list = the business default.
  const REM_PRESETS = [0, 15, 30, 60, 120, 1440, 2880]
  const presetOf = (m: number) => (REM_PRESETS.includes(m) ? String(m) : 'custom')
  const slotsOf = (rs?: unknown): number[] => {
    const mins = minutesOf(rs)
    return mins.length ? [...new Set(mins)].sort((a, b) => b - a).slice(0, 3) : [1440, 60]
  }
  const [remDefault, setRemDefault] = useState(minutesOf(appointment.reminders).length === 0)
  const [remSlots, setRemSlots] = useState<number[]>(() => slotsOf(appointment.reminders))
  const reminderMinutes = (): number[] => {
    if (remDefault) return []
    return [...new Set(remSlots.filter((n) => Number.isFinite(n) && n >= 0))].sort((a, b) => b - a).slice(0, 3)
  }
  const setSlot = (i: number, m: number) => setRemSlots((prev) => prev.map((v, j) => (j === i ? m : v)))
  const [scope, setScope] = useState<'this' | 'following' | 'all'>(appointment.occurrence ? 'this' : 'all')
  const [busy, setBusy] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const repeating = Boolean(appointment.rrule || appointment.occurrence)
  // Fields reset only when a different event opens or the server copy really changed (not on every live refresh),
  // so unsaved typing and the chosen scope survive background reloads.
  const stamp = `${appointment.id}|${appointment.updated_at}|${appointment.start_at}|${appointment.end_at}`
  const idRef = useState({ id: appointment.id })[0]
  useEffect(() => {
    setTitle(appointment.title)
    setNotes(appointment.notes ?? '')
    setLocation(appointment.location_value ?? '')
    setMeet(appointment.meet_url ?? '')
    setGuestText((appointment.guests ?? []).map((g) => g.email).join(', '))
    setCalendarId(appointment.calendar_id ?? 'cal_mine')
    setContact(contactOf(appointment))
    setDuration(durOf(appointment))
    setNotify(Boolean(appointment.notify))
    setRemDefault(minutesOf(appointment.reminders).length === 0)
    setRemSlots(slotsOf(appointment.reminders))
    if (idRef.id !== appointment.id) {
      idRef.id = appointment.id
      setScope(appointment.occurrence ? 'this' : 'all')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp])

  const evTz = appointment.tz || tz
  const color = appointment.calendar_color || appointment.type_color || 'var(--primary)'
  const bookedBy = appointment.answers && typeof appointment.answers.guest_name === 'string' ? (appointment.answers.guest_name as string) : null
  const mirrored = appointment.source === 'google' || appointment.source === 'outlook'
  const remDisabled = !notify && !mirrored

  async function save() {
    setBusy(true)
    try {
      const guests: Guest[] = guestText
        .split(/[,;\s]+/)
        .map((e) => e.trim())
        .filter(Boolean)
        .map((email) => {
          const old = (appointment.guests ?? []).find((g) => g.email.toLowerCase() === email.toLowerCase())
          return old ?? { email }
        })
      let current = appointment
      if (!appointment.all_day && duration !== durOf(appointment) && duration >= 5) {
        const at = new Date(appointment.start_at)
        current = await cal<Appointment>(`appointments/${encodeURIComponent(appointment.id)}/reschedule`, {
          method: 'POST',
          body: { at: appointment.start_at, end_at: new Date(at.getTime() + duration * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z'), scope },
        })
      }
      const next = await cal<Appointment>(`appointments/${encodeURIComponent(current.id)}`, {
        method: 'PATCH',
        // A series edit that already split into its own row is a plain "all" edit.
        body: { title, notes, location_value: location, meet_url: meet || null, guests, calendar_id: calendarId, contact_id: contact?.id ?? null, notify, reminders: reminderMinutes(), scope: current.id === appointment.id ? scope : 'all' },
      })
      toast.success('Event updated')
      onChanged(next)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  async function act(path: string, body?: unknown) {
    setBusy(true)
    try {
      await cal(`appointments/${encodeURIComponent(appointment.id)}/${path}`, { method: 'POST', body: { ...(body as object), scope } })
      toast.success(path === 'cancel' ? 'Canceled' : path === 'complete' ? 'Marked done' : path === 'reopen' ? 'Back to booked' : 'Marked no-show')
      setConfirmCancel(false)
      onChanged()
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not update')
    } finally {
      setBusy(false)
    }
  }

  const scopeText = !repeating ? '' : scope === 'this' ? ' Only this occurrence is canceled.' : scope === 'following' ? ' This and all later occurrences are canceled.' : ' The whole series is canceled.'
  const willNotify = Boolean(appointment.notify && appointment.contact_id)

  return (
    <div className="flex flex-col gap-5 p-5">
      <div className="flex items-start gap-3">
        <span className="mt-2 size-3 shrink-0 rounded-sm" style={{ background: color }} />
        <div className="min-w-0 flex-1">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-auto w-full rounded-none border-0 bg-transparent p-0 text-page-title tracking-tight shadow-none outline-none focus-visible:ring-0 dark:bg-transparent md:text-page-title"
            aria-label="Event title"
          />
          <p className="mt-1 text-sm text-muted-foreground" data-testid="event-when">
            {prettyDate(appointment.start_at, evTz)}
            <span className="mx-1.5 text-border">·</span>
            {timeRange(appointment.start_at, appointment.end_at, evTz, appointment.all_day)}
          </p>
          {rrLabel(appointment.rrule) && <p className="mt-0.5 text-meta text-primary">{rrLabel(appointment.rrule)}</p>}
          {bookedBy && bookedBy !== appointment.contact_name && <p className="mt-0.5 text-meta text-muted-foreground">Booked by {bookedBy}</p>}
          {appointment.payment_status && appointment.payment_status !== 'none' && (
            <p className="mt-0.5 text-meta text-muted-foreground">
              {appointment.payment_status === 'deposit_pending' && <>Deposit due: ${((appointment.deposit_due_cents ?? 0) / 100).toFixed(2)} — waiting for payment{appointment.checkout_url && <> · <a className="text-primary hover:underline" href={appointment.checkout_url} target="_blank" rel="noreferrer">Payment link</a></>}</>}
              {appointment.payment_status === 'deposit_paid' && <>Deposit paid: ${((appointment.deposit_paid_cents ?? 0) / 100).toFixed(2)}</>}
              {appointment.payment_status === 'paid' && <>Paid in full: ${((appointment.deposit_paid_cents ?? 0) / 100).toFixed(2)}</>}
              {appointment.is_group ? ` · ${appointment.seats_booked ?? 1} seat${(appointment.seats_booked ?? 1) === 1 ? '' : 's'} booked` : ''}
            </p>
          )}
        </div>
      </div>

      {repeating && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-meta font-medium text-muted-foreground">Edit</legend>
          <div className="flex flex-col">
            {(
              [
                ['this', 'This event'],
                ['following', 'This and following'],
                ['all', 'All events'],
              ] as const
            ).map(([v, l]) => (
              <label key={v} className="flex h-10 cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name="scope" value={v} checked={scope === v} onChange={() => setScope(v)} className="accent-[var(--primary)]" />
                {l}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Calendar</span>
          <NativeSelect value={calendarId} onChange={(e) => setCalendarId(e.target.value)} className={inputCls}>
            {calendars.filter((c) => c.kind !== 'agent').map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        {!appointment.all_day && (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-meta font-medium text-muted-foreground">Duration (minutes)</span>
            <Input type="number" min={5} step={5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className={inputCls} aria-label="Duration in minutes" />
          </label>
        )}
      </div>

      <div className="flex flex-col gap-1.5 text-sm">
        <span className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
          <User className="size-3.5" /> Contact
        </span>
        <ContactPicker value={contact} onChange={(c) => setContact(c ? { id: c.id, label: c.label } : null)} />
        {contact && (
          <div className="flex items-center justify-between gap-2">
            <Link href={`/app/agent-lab/contacts/${contact.id}`} className="text-sm text-primary hover:underline">
              Open contact
            </Link>
            <label className="flex items-center gap-2 text-meta text-muted-foreground">
              <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
              Send confirmation and reminders
            </label>
          </div>
        )}
      </div>

      {(contact || mirrored) && (
        <div className="flex flex-col gap-1.5 text-sm">
          <span className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
            <CalendarClock className="size-3.5" /> Reminders
          </span>
          <NativeSelect
            value={remDefault ? 'default' : 'custom'}
            onChange={(e) => setRemDefault(e.target.value === 'default')}
            disabled={remDisabled}
            className={inputCls}
            aria-label="Reminder timing"
          >
            <option value="default">Business default (24 hours + 1 hour before)</option>
            <option value="custom">Choose reminders (up to three)…</option>
          </NativeSelect>
          {!remDefault && (
            <div className="flex flex-col gap-2">
              {remSlots.map((m, i) => (
                <div key={i} className="flex items-center gap-2">
                  <NativeSelect
                    value={presetOf(m)}
                    onChange={(e) => setSlot(i, e.target.value === 'custom' ? 45 : Number(e.target.value))}
                    disabled={remDisabled}
                    className={inputCls}
                    aria-label={`Reminder ${i + 1} timing`}
                  >
                    <option value="0">When booked</option>
                    <option value="15">15 minutes before</option>
                    <option value="30">30 minutes before</option>
                    <option value="60">1 hour before</option>
                    <option value="120">2 hours before</option>
                    <option value="1440">24 hours before</option>
                    <option value="2880">2 days before</option>
                    <option value="custom">Custom minutes…</option>
                  </NativeSelect>
                  {presetOf(m) === 'custom' && (
                    <Input
                      type="number"
                      min={1}
                      max={525600}
                      value={m}
                      onChange={(e) => setSlot(i, Number(e.target.value))}
                      disabled={remDisabled}
                      className={inputCls}
                      aria-label={`Reminder ${i + 1} custom minutes before`}
                    />
                  )}
                  {remSlots.length > 1 && (
                    <Button variant="custom" type="button" onClick={() => setRemSlots((prev) => prev.filter((_, j) => j !== i))} disabled={remDisabled} className="shrink-0 text-meta text-muted-foreground hover:text-foreground" aria-label={`Remove reminder ${i + 1}`}>
                      Remove
                    </Button>
                  )}
                </div>
              ))}
              {remSlots.length < 3 && (
                <Button variant="custom" type="button" onClick={() => setRemSlots((prev) => [...prev, 60])} disabled={remDisabled} className="self-start text-sm text-primary hover:underline">
                  Add a reminder
                </Button>
              )}
              <span className="text-meta text-muted-foreground">Up to three reminders — each one sends at its own time, down to a minute before.</span>
            </div>
          )}
          {mirrored ? (
            <span className="text-meta text-muted-foreground">Mirrored from {appointment.source === 'google' ? 'Google Calendar' : 'Outlook'} — reminders go to the guests on this appointment.</span>
          ) : (
            !notify && <span className="text-meta text-muted-foreground">Turn on “Send confirmation and reminders” for these to send.</span>
          )}
        </div>
      )}

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
          <User className="size-3.5" /> Guests
        </span>
        <Input value={guestText} onChange={(e) => setGuestText(e.target.value)} placeholder="email, email" className={inputCls} />
        <span className="text-meta text-muted-foreground">New guests get an email invite with a calendar file when you save.</span>
        {(appointment.guests ?? []).length > 0 && (
          <ul className="mt-1 divide-y divide-border">
            {(appointment.guests ?? []).map((g) => (
              <li key={g.email} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="truncate">{g.name || g.email}</span>
                <span className="shrink-0 text-meta text-muted-foreground" title={g.invite_error ?? undefined}>
                  {g.status === 'accepted' || g.status === 'declined' || g.status === 'tentative'
                    ? g.status
                    : g.invited_at
                      ? 'Invite sent'
                      : g.invite_error
                        ? 'Not sent'
                        : 'Invite pending'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
          <MapPin className="size-3.5" /> Location
        </span>
        <Input value={location} onChange={(e) => setLocation(e.target.value)} className={inputCls} />
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
          <Video className="size-3.5" /> Video link
        </span>
        <Input value={meet} onChange={(e) => setMeet(e.target.value)} placeholder="https://meet.google.com/…" className={inputCls} />
        {meet && (
          <a href={meet} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary">
            Join <ExternalLink className="size-3.5" />
          </a>
        )}
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-meta font-medium text-muted-foreground">Notes</span>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} className={cn(inputCls, 'h-auto py-2')} />
      </label>

      {(appointment.notices ?? []).length > 0 && (
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
            <CalendarClock className="size-3.5" /> Notices and reminders
          </p>
          <ul className="text-sm text-muted-foreground">
            {(appointment.notices ?? []).map((r) => (
              <li key={r.id}>
                {r.name}
                {r.offset_min < 0 ? ` · ${Math.abs(r.offset_min) >= 60 ? `${Math.abs(r.offset_min) / 60} h` : `${Math.abs(r.offset_min)} min`} before` : ''} · {r.status}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-2">
        <Button onClick={() => void save()} disabled={busy}>
          Save
        </Button>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Close
        </Button>
        {appointment.status === 'completed' ? (
          <Button variant="outline" onClick={() => void act('reopen')} disabled={busy}>
            Reopen
          </Button>
        ) : (
          <Button variant="outline" onClick={() => void act('complete')} disabled={busy}>
            Mark done
          </Button>
        )}
        <Button variant="outline" onClick={() => void act('no-show')} disabled={busy}>
          No-show
        </Button>
        <Button variant="ghost" className="text-destructive" onClick={() => setConfirmCancel(true)} disabled={busy}>
          <Trash2 className="size-4" />
          Cancel event
        </Button>
      </div>
      {confirmCancel && (
        <ConfirmDialog
          title="Cancel this event?"
          description={`${appointment.title} · ${prettyDate(appointment.start_at, evTz)} ${timeRange(appointment.start_at, appointment.end_at, evTz, appointment.all_day)}.${scopeText}${willNotify ? ' The contact gets a cancellation text and email.' : ''}`}
          confirmLabel="Cancel event"
          destructive
          busy={busy}
          onConfirm={() => void act('cancel')}
          onClose={() => setConfirmCancel(false)}
        />
      )}
    </div>
  )
}
