'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cal, useCal } from '@/lib/calendar/client'
import type { Notice } from '@/lib/calendar/types'
import { cn } from '@/lib/utils'
import { inputCls } from './cal-frame'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type Payload = { items: Notice[]; tokens: string[]; business?: string; test_mode?: { email: boolean; sms: boolean } }

const GROUPS: { trigger: string; title: string; blurb: string }[] = [
  { trigger: 'appointment.booked', title: 'Booking confirmation', blurb: 'Sent right after someone books or you add an appointment for a contact.' },
  { trigger: 'appointment.reminder', title: 'Reminders', blurb: 'Sent before the appointment. Set up to three times, in hours before (e.g. 48, 24, 1).' },
  { trigger: 'appointment.rescheduled', title: 'Rescheduled notice', blurb: 'Sent when an appointment moves to a new time.' },
  { trigger: 'appointment.canceled', title: 'Canceled notice', blurb: 'Sent when an appointment is canceled.' },
]

/** Confirmation, reminder, reschedule and cancel notices: a toggle, editable text and a test send for each channel. */
export function NotificationsSettings() {
  const { data, reload } = useCal<Payload>('reminders', ['settings'])
  const items = data?.items ?? []
  return (
    <div className="border-t border-border pt-6">
      <h2 className="text-section-title">Confirmations and reminders</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Texts and emails to the person who booked, from {data?.business || 'your business'}. Emails are branded with your business name.
      </p>
      {data?.test_mode && (data.test_mode.email || data.test_mode.sms) && (
        <p className="mt-2 rounded-[var(--radius-control)] border border-border bg-surface-raised px-3 py-2 text-meta text-muted-foreground">
          Test mode is on: messages only go to the owner’s test numbers and email addresses until it is turned off.
        </p>
      )}
      <div className="mt-4 flex flex-col gap-8">
        {GROUPS.map((g) => {
          const rows = items.filter((i) => i.trigger_type === g.trigger)
          if (rows.length === 0) return null
          return (
            <section key={g.trigger}>
              <h3 className="text-sm font-medium">{g.title}</h3>
              <p className="text-meta text-muted-foreground">{g.blurb}</p>
              <ul className="mt-3 flex flex-col gap-3">
                {rows.map((r) => (
                  <NoticeRow key={r.id} row={r} tokens={data?.tokens ?? []} onSaved={reload} />
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}

const hoursOf = (offsets: number[]) => offsets.map((m) => +(Math.abs(m) / 60).toFixed(2)).join(', ')

function NoticeRow({ row, tokens, onSaved }: { row: Notice; tokens: string[]; onSaved: () => void }) {
  const isEmail = row.channel === 'email'
  const [active, setActive] = useState(row.active)
  const [message, setMessage] = useState(row.message ?? '')
  const [subject, setSubject] = useState(row.subject ?? '')
  const [hours, setHours] = useState(hoursOf(row.offsets ?? []))
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState<'save' | 'test' | null>(null)
  // CA-74: the test result only showed as a short toast; it now stays on the row.
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    setActive(row.active)
    setMessage(row.message ?? '')
    setSubject(row.subject ?? '')
    setHours(hoursOf(row.offsets ?? []))
  }, [row.id, row.active, row.message, row.subject, row.offsets])
  const reminder = row.trigger_type === 'appointment.reminder'
  const dirty =
    message !== (row.message ?? '') || subject !== (row.subject ?? '') || (reminder && hours.replace(/\s/g, '') !== hoursOf(row.offsets ?? []).replace(/\s/g, ''))

  async function patch(body: Record<string, unknown>, ok?: string) {
    try {
      await cal(`reminders/${row.id}`, { method: 'PATCH', body })
      if (ok) toast.success(ok)
      onSaved()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
      throw e
    }
  }
  async function save() {
    const body: Record<string, unknown> = { message }
    if (isEmail) body.subject = subject
    if (reminder) {
      const offs = hours
        .split(/[,\s]+/)
        .filter(Boolean)
        .map((h) => Math.round(parseFloat(h) * 60))
        .filter((n) => Number.isFinite(n) && n > 0)
      if (offs.length === 0) return toast.error('Enter at least one time, like 24, 1')
      body.offsets = offs
    }
    setBusy('save')
    try {
      await patch(body, 'Saved')
    } catch {
      /* toasted */
    } finally {
      setBusy(null)
    }
  }
  async function test() {
    if (!to.trim()) return toast.error(isEmail ? 'Enter an email address to test' : 'Enter a phone number to test')
    setBusy('test')
    setTestResult(null)
    const dest = to.trim()
    const at = () => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    try {
      const r = await cal<{ sent?: boolean; dry_run?: boolean }>(`reminders/${row.id}/test`, { method: 'POST', body: { to: dest } })
      toast.success(r.dry_run ? 'Test prepared (sending is off)' : 'Test sent')
      setTestResult(r.dry_run
        ? { ok: true, text: `Test prepared for ${dest} at ${at()}, but not sent: sending is off.` }
        : { ok: true, text: `Test sent to ${dest} at ${at()}.` })
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not send the test'
      toast.error(msg)
      setTestResult({ ok: false, text: `Test not sent: ${msg}` })
    } finally {
      setBusy(null)
    }
  }

  return (
    <li className="rounded-[var(--radius-panel)] border border-border p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{isEmail ? 'Email' : 'Text message'}</span>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => {
              setActive(e.target.checked)
              void patch({ active: e.target.checked }).catch(() => setActive(!e.target.checked))
            }}
          />
          {active ? 'On' : 'Off'}
        </label>
      </div>
      <div className={cn('mt-3 flex flex-col gap-3', !active && 'opacity-60')}>
        {reminder && (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-meta font-medium text-muted-foreground">Hours before the appointment</span>
            <Input className={cn(inputCls, 'w-48')} value={hours} onChange={(e) => setHours(e.target.value)} placeholder="24, 1" aria-label="Hours before" />
          </label>
        )}
        {isEmail && (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-meta font-medium text-muted-foreground">Subject</span>
            <Input className={inputCls} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </label>
        )}
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-meta font-medium text-muted-foreground">Message</span>
          <Textarea className={cn(inputCls, 'h-auto py-2')} rows={isEmail ? 5 : 3} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        <p className="text-meta text-muted-foreground">Fill-ins: {tokens.join(' ')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => void save()} disabled={!dirty || busy !== null}>
            {busy === 'save' ? 'Saving…' : 'Save'}
          </Button>
          <Input
            className={cn(inputCls, 'h-9 w-52')}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder={isEmail ? 'Send a test to (email)' : 'Send a test to (phone)'}
            aria-label="Test recipient"
          />
          <Button size="sm" variant="outline" onClick={() => void test()} disabled={busy !== null}>
            {busy === 'test' ? 'Sending…' : 'Send test'}
          </Button>
        </div>
        {testResult && (
          <p role="status" data-testid="notice-test-result" className={cn('mt-2 text-[12.5px]', testResult.ok ? 'text-muted-foreground' : 'text-destructive')}>{testResult.text}</p>
        )}
      </div>
    </li>
  )
}
