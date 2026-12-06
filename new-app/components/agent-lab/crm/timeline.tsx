'use client'

import { useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ArrowRightLeft, Bot, CalendarCheck, CheckCircle2, CircleDot, FileText, Loader2, Mail, Merge, MessageSquareText, PhoneIncoming, PhoneOutgoing, Sparkles, StickyNote, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crm } from '@/lib/customers/client'
import { dayLabel, fullTime, prettyPhone } from '@/lib/customers/format'
import type { TimelineItem } from '@/lib/customers/types'
import { cn } from '@/lib/utils'

function iconFor(it: TimelineItem) {
  if (it.type === 'sms') return MessageSquareText
  if (it.type === 'call') return PhoneIncoming
  if (it.type === 'note') return StickyNote
  if (it.type === 'task') return CheckCircle2
  switch (it.kind) {
    case 'email':
      return Mail
    case 'call':
      return PhoneOutgoing
    case 'merged':
      return Merge
    case 'stage_changed':
      return ArrowRightLeft
    case 'deal_created':
      return CircleDot
    case 'created':
      return UserPlus
    case 'appointment':
      return CalendarCheck
    case 'invoice':
    case 'estimate':
      return FileText
    default:
      return Sparkles
  }
}

function who(actor?: string) {
  if (actor === 'agent') return 'Agent'
  if (actor === 'contact') return null
  if (actor === 'system') return 'Transovo'
  return 'You'
}

/** Notes composer: Cmd/Ctrl+Enter saves. */
export function NoteComposer({ target }: { target: { contact_id?: string; deal_id?: string; company_id?: string } }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [focus, setFocus] = useState(false)
  async function save() {
    if (!body.trim()) return
    setBusy(true)
    try {
      await crm('notes', { method: 'POST', body: { ...target, body } })
      setBody('')
      toast.success('Note saved')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the note')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={cn('rounded-lg border bg-white transition-shadow', focus ? 'border-primary/50 ring-3 ring-primary/10' : 'border-border')}>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void save()
          }
        }}
        rows={focus || body ? 3 : 1}
        placeholder="Write a note…"
        aria-label="Write a note"
        className="block w-full resize-none bg-transparent px-3.5 py-2.5 text-[13.5px] outline-none placeholder:text-muted-foreground/70"
      />
      {focus || body ? (
        <div className="flex items-center justify-between border-t border-border px-3 py-2">
          <span className="text-[11.5px] text-muted-foreground">Enter to save, Shift+Enter for a new line. Your agent reads notes too.</span>
          <Button size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => void save()} disabled={busy || !body.trim()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Save note
          </Button>
        </div>
      ) : null}
    </div>
  )
}

export type TimelineFilter = 'all' | 'sms' | 'call' | 'note' | 'email'
/** Which tab an item belongs to: logged calls and sent emails are CRM activities with kind call/email. */
export function inTab(i: TimelineItem, f: TimelineFilter) {
  if (f === 'all') return true
  if (f === 'email') return i.type === 'activity' && i.kind === 'email'
  if (f === 'call') return i.type === 'call' || (i.type === 'activity' && i.kind === 'call')
  return i.type === f
}

export function Timeline({ items, filter = 'all' }: { items: TimelineItem[]; filter?: TimelineFilter }) {
  const list = items.filter((i) => inTab(i, filter))
  if (!list.length) {
    return <p className="py-10 text-center text-[13.5px] text-muted-foreground">Nothing here yet. Texts, calls, notes and changes show up as they happen.</p>
  }
  const groups: { day: string; items: TimelineItem[] }[] = []
  for (const it of list) {
    const d = dayLabel(it.at)
    const g = groups[groups.length - 1]
    if (g && g.day === d) g.items.push(it)
    else groups.push({ day: d, items: [it] })
  }
  return (
    <div className="flex flex-col gap-7">
      {groups.map((g) => (
        <section key={g.day}>
          <h4 className="mb-3 text-[12px] font-medium text-muted-foreground">{g.day}</h4>
          <ol className="relative flex flex-col">
            <span aria-hidden className="absolute bottom-3 left-[13px] top-3 w-px bg-border" />
            {g.items.map((it) => (
              <Row key={`${it.type}-${it.id}`} it={it} />
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}

function Row({ it }: { it: TimelineItem }) {
  const Icon = iconFor(it)
  const time = fullTime(it.at).split(' at ')[1]
  const by = who(it.actor)
  const tone =
    it.type === 'sms' ? 'text-chart-2' : it.type === 'call' ? 'text-success' : it.type === 'note' ? 'text-warning' : it.actor === 'agent' ? 'text-primary' : 'text-muted-foreground'
  return (
    <li className="relative flex gap-3.5 pb-4 last:pb-0">
      <span className={cn('relative z-10 mt-0.5 grid size-[27px] shrink-0 place-items-center rounded-full border border-border bg-white', tone)}>
        <Icon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1 pt-[3px]">
        <div className="flex flex-wrap items-baseline gap-x-2 text-[13.5px]">
          {it.href ? (
            <Link href={it.href} className="font-medium text-foreground underline-offset-4 hover:text-primary hover:underline">{it.title}</Link>
          ) : (
            <span className="font-medium text-foreground">{it.title}</span>
          )}
          {by ? (
            <span className={cn('inline-flex items-center gap-1 text-[12px]', by === 'Agent' ? 'text-primary' : 'text-muted-foreground')}>
              {by === 'Agent' ? <Bot className="size-3" /> : null}
              {by}
            </span>
          ) : null}
          <span className="ml-auto text-[12px] tabular-nums text-muted-foreground">{time}</span>
        </div>
        {it.type === 'sms' ? (
          <div className={cn('mt-1.5 flex', it.direction === 'out' ? 'justify-end' : 'justify-start')}>
            <p
              className={cn(
                'max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[13.5px] leading-relaxed',
                it.direction === 'out' ? 'rounded-br-sm bg-primary text-white' : 'rounded-bl-md bg-secondary text-foreground',
              )}
            >
              {it.body}
            </p>
          </div>
        ) : it.type === 'call' ? (
          <div className="mt-1 text-[13px] text-muted-foreground">
            {it.duration_s ? `${Math.floor(it.duration_s / 60)}m ${it.duration_s % 60}s` : null}
            {it.our_number ? `, to ${prettyPhone(it.our_number)}` : null}
            {it.body ? <p className="mt-1.5 leading-relaxed text-foreground/85">{it.body}</p> : null}
          </div>
        ) : it.type === 'note' ? (
          <p className="mt-1.5 whitespace-pre-wrap border-l-2 border-warning/40 pl-3 text-[13.5px] leading-relaxed text-foreground/90">{it.body}</p>
        ) : it.kind === 'email' && it.data ? (
          <div className="mt-1.5 rounded-lg border border-border bg-muted/30 px-3 py-2 text-[13px]">
            <p className="text-meta text-muted-foreground">
              To {String(it.data.to ?? '')}
              {it.data.status === 'failed' ? <span className="ml-2 font-medium text-destructive">Not sent{it.data.error ? `: ${String(it.data.error).slice(0, 120)}` : ''}</span> : null}
            </p>
            <p className="mt-1 whitespace-pre-wrap leading-relaxed text-foreground/90">{String(it.data.body ?? '')}</p>
          </div>
        ) : it.kind === 'call' && it.data && (it.data.outcome || it.data.minutes || it.data.notes) ? (
          <p className="mt-1 text-[13px] text-muted-foreground">
            {[it.data.outcome ? String(it.data.outcome).replace('_', ' ') : null, it.data.minutes ? `${String(it.data.minutes)} min` : null].filter(Boolean).join(', ')}
            {it.data.notes ? <span className="mt-1 block whitespace-pre-wrap text-foreground/85">{String(it.data.notes)}</span> : null}
          </p>
        ) : it.body ? (
          <p className="mt-1 text-[13px] text-muted-foreground">{it.body}</p>
        ) : null}
      </div>
    </li>
  )
}
