'use client'

/**
 * Contact record actions (test pass Dec 6 2026, Page 2): text, email, log a call and merge a duplicate, all without leaving the record.
 * Same service routes as the agent's `crm`/`sms` tools: POST /api/agent-lab/sms/messages, POST crm contacts/{id}/email,
 * POST crm activities (kind call), POST crm contacts/{id}/merge.
 */
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Mail, Merge, MessageSquareText, PhoneOutgoing, Search, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { segments, smsApi } from '@/components/agent-lab/sms/api'
import { crm } from '@/lib/customers/client'
import { prettyPhone, relTime, contactLabel } from '@/lib/customers/format'
import type { Contact } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { Avatar, Drawer, FieldLabel, inputCls } from './ui'

const areaCls = cn(inputCls, 'h-auto min-h-32 resize-y py-2.5 leading-relaxed')

function Hero({ icon: Icon, tone, children }: { icon: typeof Mail; tone: string; children: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-center gap-3 rounded-xl border border-border bg-gradient-to-br from-primary/[0.06] via-transparent to-chart-2/[0.08] px-4 py-3">
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg text-white shadow-sm', tone)}>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 text-[13.5px]">{children}</div>
    </div>
  )
}

export function TextDrawer({ contact, open, onClose }: { contact: Contact; open: boolean; onClose: () => void }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const seg = segments(body)
  async function send(e?: React.FormEvent) {
    e?.preventDefault()
    if (!body.trim() || busy) return
    if (!contact.phone) return setErr('This contact has no phone number.')
    setBusy(true)
    setErr(null)
    try {
      await smsApi('messages', { body: { to: contact.phone, body: body.trim(), author: 'owner' } })
      toast.success(`Text sent to ${contactLabel(contact)}`)
      setBody('')
      onClose()
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Could not send the text')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Text"
      description="Sent from your default texting number. The reply lands in Inbox and on this timeline."
      footer={
        <>
          <Link href={`/app/agent-lab/inbox?contact=${encodeURIComponent(contact.id)}`} className="mr-auto self-center text-[13px] text-muted-foreground hover:text-primary">
            Open the Inbox thread
          </Link>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="crm-text" disabled={busy || !body.trim() || contact.opted_out}>
            <Send className="size-4" />
            {busy ? 'Sending…' : 'Send text'}
          </Button>
        </>
      }
    >
      <Hero icon={MessageSquareText} tone="bg-gradient-to-br from-[#1652f0] to-[#38bdf8]">
        <p className="font-medium">{contactLabel(contact)}</p>
        <p className="text-muted-foreground tabular-nums">{prettyPhone(contact.phone)}</p>
      </Hero>
      {contact.opted_out ? <p className="mb-3 text-sm text-destructive">This person opted out of texts. Texting them is blocked.</p> : null}
      <form id="crm-text" onSubmit={send}>
        <FieldLabel htmlFor="crm-text-body" hint={body ? `${seg.segments} segment${seg.segments === 1 ? '' : 's'} · ${seg.encoding}` : undefined}>
          Message
        </FieldLabel>
        <textarea
          id="crm-text-body"
          autoFocus
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send()
          }}
          placeholder={`Hi ${contact.first_name ?? contact.name?.split(' ')[0] ?? 'there'}, …`}
          className={areaCls}
          maxLength={1600}
        />
        <p className="mt-1.5 text-meta text-muted-foreground">Ctrl/⌘ + Enter sends.</p>
        {err ? <p className="mt-3 text-sm text-destructive">{err}</p> : null}
      </form>
    </Drawer>
  )
}

export function EmailDrawer({ contact, open, onClose }: { contact: Contact; open: boolean; onClose: () => void }) {
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setErr(null)
    try {
      const r = await crm<{ status: string; to: string }>(`contacts/${contact.id}/email`, { method: 'POST', body: { subject, body } })
      toast.success(r.status === 'sent' ? `Email sent to ${r.to}` : `Email recorded (${r.status.replace('_', ' ')})`)
      setSubject('')
      setBody('')
      onClose()
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Could not send the email')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Email"
      description="Sent by Transovo email and saved on this contact's timeline."
      width={540}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="crm-email" disabled={busy || !contact.email || !subject.trim() || !body.trim()}>
            <Send className="size-4" />
            {busy ? 'Sending…' : 'Send email'}
          </Button>
        </>
      }
    >
      <Hero icon={Mail} tone="bg-gradient-to-br from-[#0f3fc4] to-[#2dd4bf]">
        <p className="font-medium">{contactLabel(contact)}</p>
        <p className="text-muted-foreground">{contact.email ?? 'No email address yet'}</p>
      </Hero>
      {!contact.email ? <p className="mb-3 text-sm text-muted-foreground">Add an email address in Details first.</p> : null}
      <form id="crm-email" onSubmit={send} className="space-y-4">
        <div>
          <FieldLabel htmlFor="crm-email-subject">Subject</FieldLabel>
          <input id="crm-email-subject" value={subject} onChange={(e) => setSubject(e.target.value)} className={inputCls} placeholder="Your estimate" maxLength={200} />
        </div>
        <div>
          <FieldLabel htmlFor="crm-email-body">Message</FieldLabel>
          <textarea id="crm-email-body" value={body} onChange={(e) => setBody(e.target.value)} className={cn(areaCls, 'min-h-48')} placeholder="Write your message" />
        </div>
        {err ? <p className="text-sm text-destructive">{err}</p> : null}
      </form>
    </Drawer>
  )
}

const OUTCOMES = [
  { value: 'connected', label: 'Connected' },
  { value: 'voicemail', label: 'Left voicemail' },
  { value: 'no_answer', label: 'No answer' },
  { value: 'busy', label: 'Busy' },
  { value: 'wrong_number', label: 'Wrong number' },
]

export function LogCallDrawer({ contact, open, onClose }: { contact: Contact; open: boolean; onClose: () => void }) {
  const [outcome, setOutcome] = useState('connected')
  const [direction, setDirection] = useState<'out' | 'in'>('out')
  const [minutes, setMinutes] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    const label = OUTCOMES.find((o) => o.value === outcome)?.label ?? outcome
    try {
      await crm('activities', {
        method: 'POST',
        body: {
          contact_id: contact.id,
          kind: 'call',
          object: 'call',
          summary: `${direction === 'out' ? 'Call made' : 'Call received'}: ${label}`,
          data: { outcome, direction, minutes: minutes ? Number(minutes) : undefined, notes: notes.trim() || undefined },
        },
      })
      toast.success('Call logged')
      setNotes('')
      setMinutes('')
      onClose()
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Could not log the call')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Log a call"
      description="For calls made from your own phone. Calls to your business number are logged automatically."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="crm-call" disabled={busy}>{busy ? 'Saving…' : 'Log call'}</Button>
        </>
      }
    >
      <Hero icon={PhoneOutgoing} tone="bg-gradient-to-br from-[#0e8a5f] to-[#2dd4bf]">
        <p className="font-medium">{contactLabel(contact)}</p>
        {contact.phone ? <a href={`tel:${contact.phone}`} className="text-muted-foreground tabular-nums hover:text-primary">{prettyPhone(contact.phone)}</a> : <span className="text-muted-foreground">{contact.email ?? 'No phone number'}</span>}
      </Hero>
      <form id="crm-call" onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="crm-call-dir">Direction</FieldLabel>
            <select id="crm-call-dir" value={direction} onChange={(e) => setDirection(e.target.value as 'out' | 'in')} className={inputCls}>
              <option value="out">I called them</option>
              <option value="in">They called me</option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="crm-call-min" hint="Optional">Minutes</FieldLabel>
            <input id="crm-call-min" type="number" min={0} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <FieldLabel>Outcome</FieldLabel>
          <div className="flex flex-wrap gap-1.5">
            {OUTCOMES.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => setOutcome(o.value)}
                aria-pressed={outcome === o.value}
                className={cn('rounded-full border px-3 py-1 text-[13px] transition-colors', outcome === o.value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground')}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="crm-call-notes" hint="Optional">Notes</FieldLabel>
          <textarea id="crm-call-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className={areaCls} placeholder="What you talked about, next steps" />
        </div>
        {err ? <p className="text-sm text-destructive">{err}</p> : null}
      </form>
    </Drawer>
  )
}

export function MergeDrawer({ contact, open, onClose, onMerged }: { contact: Contact; open: boolean; onClose: () => void; onMerged?: () => void }) {
  const [suggest, setSuggest] = useState<Contact[]>([])
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Contact[]>([])
  const [pick, setPick] = useState<Contact | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setPick(null)
    crm<{ items: Contact[] }>(`contacts/${contact.id}/duplicates`).then((r) => setSuggest(r.items)).catch(() => setSuggest([]))
  }, [open, contact.id])
  useEffect(() => {
    if (!q.trim()) return setFound([])
    const t = setTimeout(() => {
      crm<{ items: Contact[] }>(`contacts?q=${encodeURIComponent(q)}&limit=8`).then((r) => setFound(r.items.filter((x) => x.id !== contact.id))).catch(() => setFound([]))
    }, 180)
    return () => clearTimeout(t)
  }, [q, contact.id])
  async function merge() {
    if (!pick) return
    setBusy(true)
    try {
      await crm(`contacts/${contact.id}/merge`, { method: 'POST', body: { from: pick.id } })
      toast.success(`Merged ${contactLabel(pick)} into ${contactLabel(contact)}`)
      onClose()
      onMerged?.()
    } catch (x) {
      toast.error(x instanceof Error ? x.message : 'Could not merge')
    } finally {
      setBusy(false)
    }
  }
  const Row = ({ c }: { c: Contact }) => (
    <li>
      <button
        type="button"
        onClick={() => setPick(c)}
        className={cn('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors', pick?.id === c.id ? 'bg-primary/10 ring-1 ring-primary/40' : 'hover:bg-muted/60')}
      >
        <Avatar name={c.name} seed={c.id} size={28} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{contactLabel(c)}</span>
          <span className="block truncate text-meta text-muted-foreground">
            {prettyPhone(c.phone)}
            {c.email ? ` · ${c.email}` : ''} · active {relTime(c.last_activity_at)}
          </span>
        </span>
      </button>
    </li>
  )
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Merge a duplicate"
      description={`Keeps ${contactLabel(contact)}. The duplicate's tags, blank details, deals, tasks, notes, lists and texts move here, then it is archived.`}
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void merge()} disabled={!pick || busy}>
            <Merge className="size-4" />
            {busy ? 'Merging…' : pick ? `Merge ${contactLabel(pick)} in` : 'Pick a duplicate'}
          </Button>
        </>
      }
    >
      {suggest.length ? (
        <>
          <h3 className="mb-1 text-[13px] font-medium text-muted-foreground">Likely duplicates</h3>
          <ul className="mb-5 space-y-1">{suggest.map((c) => <Row key={c.id} c={c} />)}</ul>
        </>
      ) : (
        <p className="mb-4 text-[13px] text-muted-foreground">No likely duplicates (same email, name or phone ending). Search for one below.</p>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, phone or email" aria-label="Find the duplicate" className={`${inputCls} pl-9`} />
      </div>
      {found.length ? <ul className="mt-2 space-y-1">{found.map((c) => <Row key={c.id} c={c} />)}</ul> : null}
    </Drawer>
  )
}
