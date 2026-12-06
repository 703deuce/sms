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
  onChanged: () => void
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
  onChanged: () => void
}) {
  const [title, setTitle] = useState(appointment.title)
  const [notes, setNotes] = useState(appointment.notes ?? '')
  const [location, setLocation] = useState(appointment.location_value ?? '')
  const [meet, setMeet] = useState(appointment.meet_url ?? '')
  const [guestText, setGuestText] = useState((appointment.guests ?? []).map((g) => g.email).join(', '))
  const [calendarId, setCalendarId] = useState(appointment.calendar_id ?? 'cal_mine')
  const [scope, setScope] = useState<'this' | 'following' | 'all'>(appointment.occurrence ? 'this' : 'all')
  const [busy, setBusy] = useState(false)
  const repeating = Boolean(appointment.rrule || appointment.occurrence)
  useEffect(() => {
    setTitle(appointment.title)
    setNotes(appointment.notes ?? '')
    setLocation(appointment.location_value ?? '')
    setMeet(appointment.meet_url ?? '')
    setGuestText((appointment.guests ?? []).map((g) => g.email).join(', '))
    setCalendarId(appointment.calendar_id ?? 'cal_mine')
    setScope(appointment.occurrence ? 'this' : 'all')
  }, [appointment])

  const evTz = appointment.tz || tz
  const color = appointment.calendar_color || appointment.type_color || 'var(--primary)'

  async function save() {
    setBusy(true)
    try {
      const guests: Guest[] = guestText
        .split(/[,;\s]+/)
        .map((e) => e.trim())
        .filter(Boolean)
        .map((email) => ({ email }))
      await cal(`appointments/${encodeURIComponent(appointment.id)}`, {
        method: 'PATCH',
        body: { title, notes, location_value: location, meet_url: meet || null, guests, calendar_id: calendarId, scope },
      })
      toast.success('Event updated')
      onChanged()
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
      toast.success(path === 'cancel' ? 'Canceled' : path === 'complete' ? 'Marked done' : 'Marked no-show')
      onChanged()
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not update')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-5 p-5">
      <div className="flex items-start gap-3">
        <span className="mt-2 size-3 shrink-0 rounded-sm" style={{ background: color }} />
        <div className="min-w-0 flex-1">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full bg-transparent text-page-title tracking-tight outline-none"
            aria-label="Event title"
          />
          <p className="mt-1 text-sm text-muted-foreground">
            {prettyDate(appointment.start_at, evTz)}
            <span className="mx-1.5 text-border">·</span>
            {timeRange(appointment.start_at, appointment.end_at, evTz, appointment.all_day)}
          </p>
          {rrLabel(appointment.rrule) && <p className="mt-0.5 text-meta text-primary">{rrLabel(appointment.rrule)}</p>}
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
              <label key={v} className="flex h-10 items-center gap-2 text-sm">
                <input type="radio" name="scope" checked={scope === v} onChange={() => setScope(v)} className="accent-[var(--primary)]" />
                {l}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-meta font-medium text-muted-foreground">Calendar</span>
        <select value={calendarId} onChange={(e) => setCalendarId(e.target.value)} className={inputCls}>
          {calendars.filter((c) => c.kind !== 'agent').map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
          <User className="size-3.5" /> Guests
        </span>
        <input value={guestText} onChange={(e) => setGuestText(e.target.value)} placeholder="email, email" className={inputCls} />
        {(appointment.guests ?? []).length > 0 && (
          <ul className="mt-1 divide-y divide-border">
            {(appointment.guests ?? []).map((g) => (
              <li key={g.email} className="flex items-center justify-between py-1.5 text-sm">
                <span>{g.name || g.email}</span>
                <span className="text-meta text-muted-foreground">{g.status?.replace('_', ' ') || 'invited'}</span>
              </li>
            ))}
          </ul>
        )}
      </label>

      {appointment.contact_id && (
        <Link
          href={`/app/agent-lab/contacts/${appointment.contact_id}`}
          className="flex items-center gap-2 text-sm text-primary hover:underline"
        >
          <User className="size-3.5" />
          {appointment.contact_name || appointment.contact_phone || 'Open contact'}
        </Link>
      )}

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
          <MapPin className="size-3.5" /> Location
        </span>
        <input value={location} onChange={(e) => setLocation(e.target.value)} className={inputCls} />
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
          <Video className="size-3.5" /> Video link
        </span>
        <input value={meet} onChange={(e) => setMeet(e.target.value)} placeholder="https://meet.google.com/…" className={inputCls} />
        {meet && (
          <a href={meet} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary">
            Join <ExternalLink className="size-3.5" />
          </a>
        )}
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-meta font-medium text-muted-foreground">Notes</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} className={cn(inputCls, 'h-auto py-2')} />
      </label>

      {(appointment.reminders ?? []).length > 0 && (
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
            <CalendarClock className="size-3.5" /> Reminders
          </p>
          <ul className="text-sm text-muted-foreground">
            {(appointment.reminders ?? []).map((r, i) => (
              <li key={i}>
                {r.minutes >= 60 ? `${r.minutes / 60} hour${r.minutes === 60 ? '' : 's'}` : `${r.minutes} min`} before
                {r.channel ? ` · ${r.channel}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-2">
        <Button onClick={() => void save()} disabled={busy}>
          Save
        </Button>
        <Button variant="outline" onClick={() => void act('complete')} disabled={busy}>
          Done
        </Button>
        <Button variant="outline" onClick={() => void act('no-show')} disabled={busy}>
          No-show
        </Button>
        <Button variant="ghost" className="text-destructive" onClick={() => void act('cancel')} disabled={busy}>
          <Trash2 className="size-4" />
          Cancel event
        </Button>
      </div>
    </div>
  )
}
