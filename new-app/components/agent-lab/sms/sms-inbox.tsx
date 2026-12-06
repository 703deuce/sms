'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle, Archive, ArrowUpRight, Bot, Check, CheckCheck, Clock, ExternalLink, FileText, FlaskConical, Inbox, Loader2, MailOpen, MessageSquare,
  MessageSquarePlus, Paperclip, Pencil, Plus, Search, Send, Smile, Sparkles, StickyNote, Tag, UserRound, Workflow, X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { RequestPaymentButton } from '@/components/agent-lab/payments/request-sheet'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { avatarTone, clock, dayLabel, formatPhone, fullTime, initials, relTime, segments, smsApi, useSmsEvents } from './api'

type Conv = {
  id: string; contact_id: string; our_number: string; status: string; assignee: string | null; unread: number
  last_message_at: string | null; last_preview: string | null; last_direction: string | null; created_at: string
  contact: { phone: string; name: string | null; tags: string[]; opted_out: boolean }
}
type Msg = {
  id: string; conversation_id: string; direction: 'in' | 'out'; from: string; to: string; body: string; status: string; author: string
  error: string | null; segments: number; encoding: string | null; automation_id: string | null; campaign_id: string | null
  created_at: string; scheduled_at?: string | null; sent_at?: string | null; delivered_at?: string | null; media?: string[]
}
type Note = { id: string; author: string; body: string; created_at: string }
type Detail = { conversation: Conv; messages: Msg[]; notes: Note[]; contact: any; counts: { in: number; out: number }; convs: Conv[] }
/** One person = one conversation. The service keeps a row per (contact, sending number); the page shows them as one thread. */
type Group = { key: string; rep: Conv; ids: string[]; unread: number; numbers: string[] }
type Suggestion = { ids: string[]; body: string; at: number }
type Attachment = { url: string; preview: string }

function groupConvs(items: Conv[]): Group[] {
  const by = new Map<string, Group>()
  for (const c of items) {
    const g = by.get(c.contact_id)
    if (!g) by.set(c.contact_id, { key: c.contact_id, rep: c, ids: [c.id], unread: c.unread, numbers: [c.our_number] })
    else {
      g.ids.push(c.id)
      g.unread += c.unread
      if (!g.numbers.includes(c.our_number)) g.numbers.push(c.our_number)
      if ((c.last_message_at ?? c.created_at) > (g.rep.last_message_at ?? g.rep.created_at)) g.rep = c
    }
  }
  return [...by.values()].sort((a, b) => (b.rep.last_message_at ?? b.rep.created_at).localeCompare(a.rep.last_message_at ?? a.rep.created_at))
}

/** Merge fields in saved templates ({{first_name|there}}, {{last_name}}, {{phone}}, legacy {first_name}) are filled in for this contact. */
function fillMerge(body: string, name: string | null, phone: string): string {
  const [first = '', ...rest] = (name ?? '').trim().split(/\s+/).filter(Boolean)
  return body
    .replace(/\{\{\s*(\w+)\s*(?:\|([^}]*))?\}\}/g, (_m, k: string, fb?: string) => {
      const v = k === 'first_name' ? first : k === 'last_name' ? rest.join(' ') : k === 'phone' ? formatPhone(phone) : ''
      return v || (fb?.trim() ?? (k === 'first_name' ? 'there' : ''))
    })
    .replace(/\{first_name\}/g, first || 'there')
}
type NumberRow = { phone_number: string; type: string; can_text: boolean; why: string; caution: string | null }

const FILTERS = [
  { id: 'open', label: 'Open' },
  { id: 'unread', label: 'Unread' },
  { id: 'mine', label: 'Mine' },
  { id: 'agent', label: 'Agent' },
  { id: 'closed', label: 'Closed' },
] as const

const EMOJI = ['👍', '🙏', '😊', '🎉', '✅', '📅', '📍', '⏰', '🔧', '🏠', '👋', '❤️']

function Avatar({ name, phone, size = 'md' }: { name?: string | null; phone: string; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        avatarTone(phone),
        size === 'sm' && 'size-6 text-[10px]',
        size === 'md' && 'size-9 text-xs',
        size === 'lg' && 'size-14 text-base',
      )}
      aria-hidden
    >
      {initials(name, phone)}
    </span>
  )
}

function AssigneeChip({ who }: { who: string | null }) {
  if (!who) return null
  if (who === 'agent')
    return (
      <span title="Assigned to the agent" className="inline-flex size-4 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Bot className="size-2.5" />
      </span>
    )
  return (
    <span title="Assigned to you" className="inline-flex size-4 items-center justify-center rounded-full bg-foreground text-[8px] font-bold text-background">
      TJ
    </span>
  )
}

function StatusTick({ m }: { m: Msg }) {
  const s = m.status
  if (s === 'delivered') return <span className="inline-flex items-center gap-0.5 text-primary" title={`Delivered ${fullTime(m.delivered_at)}`}><CheckCheck className="size-3.5" />Delivered</span>
  if (s === 'sent') return <span className="inline-flex items-center gap-0.5" title="Sent to the carrier"><Check className="size-3.5" />Sent</span>
  if (s === 'queued' || s === 'sending') return <span className="inline-flex items-center gap-0.5"><Clock className="size-3" />Sending</span>
  if (s === 'scheduled') return <span className="inline-flex items-center gap-0.5" title={fullTime(m.scheduled_at)}><Clock className="size-3" />Scheduled {clock(m.scheduled_at)}</span>
  if (s === 'dry_run') return <span className="inline-flex items-center gap-0.5" title={m.error ?? 'Dry run: recorded, not sent'}><FlaskConical className="size-3" />Dry run</span>
  if (s === 'failed' || s === 'blocked') return <span className="inline-flex items-center gap-0.5 text-destructive" title={m.error ?? ''}><AlertCircle className="size-3" />{s === 'blocked' ? 'Not sent' : 'Failed'}</span>
  return <span>{s}</span>
}

export function SmsInbox() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('open')
  const [q, setQ] = useState('')
  const [convs, setConvs] = useState<Conv[] | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [config, setConfig] = useState<any>(null)
  const [numbers, setNumbers] = useState<NumberRow[] | null>(null)
  const [numbersErr, setNumbersErr] = useState<string | null>(null)
  const [templates, setTemplates] = useState<{ id: string; name: string; body: string }[]>([])
  const [automations, setAutomations] = useState<any[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  const convsRef = useRef<Conv[]>([])
  convsRef.current = convs ?? []
  const groups = useMemo(() => groupConvs(convs ?? []), [convs])
  const group = useMemo(() => groups.find((g) => sel != null && g.ids.includes(sel)) ?? null, [groups, sel])
  const groupRef = useRef<Group | null>(null)
  groupRef.current = group

  const loadList = useCallback(async () => {
    try {
      const r = await smsApi<{ items: Conv[] }>(`conversations?filter=${filter}${q.trim().length > 2 ? `&q=${encodeURIComponent(q.trim())}` : ''}`)
      setConvs(r.items)
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load conversations')
      setConvs([])
    }
  }, [filter, q])

  /** Loads every conversation of the same contact and merges them into one thread (messages and notes in time order). */
  const loadDetail = useCallback(async (id: string) => {
    try {
      const g = groupRef.current
      const ids = g && g.ids.includes(id) ? g.ids : [id]
      const ds = await Promise.all(ids.map((i) => smsApi<Omit<Detail, 'convs'>>(`conversations/${i}`)))
      const rep = ds.find((d) => d.conversation.id === g?.rep.id) ?? ds[0]!
      setDetail({
        conversation: { ...rep.conversation, unread: ds.reduce((n, d) => n + (d.conversation.unread ?? 0), 0) },
        messages: ds.flatMap((d) => d.messages).sort((a, b) => (a.scheduled_at ?? a.created_at).localeCompare(b.scheduled_at ?? b.created_at)),
        notes: ds.flatMap((d) => d.notes),
        contact: rep.contact,
        counts: { in: ds.reduce((n, d) => n + d.counts.in, 0), out: ds.reduce((n, d) => n + d.counts.out, 0) },
        convs: ds.map((d) => d.conversation),
      })
    } catch {
      setDetail(null)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(loadList, q ? 250 : 0)
    return () => clearTimeout(t)
  }, [loadList, q])

  useEffect(() => {
    smsApi('config').then(setConfig).catch(() => {})
    smsApi<{ items: any[] }>('templates').then((r) => setTemplates(r.items)).catch(() => {})
    smsApi<{ items: any[] }>('automations').then((r) => setAutomations(r.items)).catch(() => {})
    smsApi<{ items: NumberRow[] }>('numbers').then((r) => setNumbers(r.items)).catch((e) => setNumbersErr(e.message))
  }, [])

  // Deep link from a CRM contact (?contact=ct_…): open that person's thread once the list has loaded.
  const deepLinked = useRef(false)
  useEffect(() => {
    if (deepLinked.current || !convs?.length || typeof window === 'undefined') return
    const want = new URLSearchParams(window.location.search).get('contact')
    if (!want) return
    deepLinked.current = true
    const hit = convs.find((c) => c.contact_id === want)
    if (hit) setSel(hit.id)
  }, [convs])

  useEffect(() => {
    if (!sel) return setDetail(null)
    loadDetail(sel)
    for (const c of groupRef.current?.ids.length ? convsRef.current.filter((x) => groupRef.current!.ids.includes(x.id)) : convsRef.current.filter((x) => x.id === sel)) {
      if (c.unread > 0) smsApi(`conversations/${c.id}/read`, { method: 'POST', body: {} }).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, loadDetail])

  useSmsEvents((e) => {
    if (['message', 'conversation', 'contact'].includes(e.type)) loadList()
    const cid = e.data?.conversation_id ?? e.data?.id
    const mine = cid && (cid === sel || !!groupRef.current?.ids.includes(cid))
    if (sel && (mine || e.type === 'note' || e.type === 'contact')) loadDetail(sel)
    if (e.type === 'agent_event' && e.data?.kind === 'reply_suggestion' && typeof e.data.data?.body === 'string') {
      const sc = e.data.data.conversation_id as string
      setSuggestion({ ids: [sc], body: e.data.data.body, at: Date.now() })
    }
  })

  const eligible = useMemo(() => (numbers ?? []).filter((n) => n.can_text), [numbers])
  const flash = (t: string) => {
    setToast(t)
    setTimeout(() => setToast(null), 3500)
  }

  return (
    <div className="flex flex-col gap-3">
      {config?.dry_run && (
        <div className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[13px] text-warning-foreground" data-testid="dry-run-banner">
          <FlaskConical className="size-4 shrink-0" />
          <span>
            <b>Dry run.</b> Texts are recorded here but not sent to carriers
            {config.live_test_recipients > 0 ? ', except to the approved test recipient' : ''}.
          </span>
        </div>
      )}
      <div className="flex h-[calc(100dvh-12rem)] min-h-[560px] overflow-hidden rounded-card border border-border bg-card">
        {/* List */}
        <aside className="flex w-[320px] shrink-0 flex-col border-r border-border" aria-label="Conversations">
          <div className="flex items-center gap-2 px-3 pt-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name, number, text"
                className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-2 text-[13px] outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
              />
            </div>
            <Button size="icon-sm" onClick={() => setNewOpen(true)} title="New message" aria-label="New message">
              <MessageSquarePlus className="size-4" />
            </Button>
          </div>
          <div className="flex gap-0.5 border-b border-border px-2 pt-2" role="tablist">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  '-mb-px border-b-2 px-2 pb-2 pt-1 text-[12.5px] font-medium transition-colors',
                  filter === f.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {convs === null && <ListSkeleton />}
            {convs !== null && groups.length === 0 && (
              <div className="flex flex-col items-center px-6 py-14 text-center">
                <span className="mb-3 inline-flex size-10 items-center justify-center rounded-full bg-accent text-primary"><Inbox className="size-5" /></span>
                <p className="text-sm font-medium">{err ? 'SMS service unavailable' : q ? 'No matches' : filter === 'open' ? 'Inbox zero' : 'Nothing here'}</p>
                <p className="mt-1 text-xs text-muted-foreground">{err ?? (filter === 'open' ? 'New texts from customers land here in real time.' : 'Try another filter.')}</p>
              </div>
            )}
            {groups.map((g) => {
              const c = { ...g.rep, unread: g.unread }
              const active = g.ids.includes(sel ?? '')
              return (
                <button
                  key={g.key}
                  onClick={() => setSel(g.rep.id)}
                  className={cn(
                    'relative flex w-full gap-3 border-b border-border/70 px-3 py-3 text-left transition-colors',
                    active ? 'bg-accent' : 'hover:bg-muted',
                  )}
                  data-testid="conv-row"
                >
                  {c.unread > 0 && <span className="absolute left-1 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-primary" aria-label="Unread" />}
                  <Avatar name={c.contact.name} phone={c.contact.phone} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className={cn('truncate text-[13px]', c.unread > 0 ? 'font-semibold' : 'font-medium')}>
                        {c.contact.name || formatPhone(c.contact.phone)}
                      </span>
                      <AssigneeChip who={c.assignee} />
                      <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{relTime(c.last_message_at ?? c.created_at)}</span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5">
                      <span className={cn('line-clamp-1 text-[12.5px]', c.unread > 0 ? 'text-foreground' : 'text-muted-foreground')}>
                        {c.last_direction === 'out' && <span className="text-muted-foreground">You: </span>}
                        {c.last_preview || 'No messages yet'}
                      </span>
                      {c.unread > 0 && (
                        <span className="ml-auto inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                          {c.unread}
                        </span>
                      )}
                    </span>
                    {c.contact.opted_out && <span className="mt-1 inline-block rounded bg-destructive/10 px-1.5 text-[10.5px] font-medium text-destructive">Opted out</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </aside>

        {/* Thread */}
        <section className="flex min-w-0 flex-1 flex-col" aria-label="Thread">
          {!detail ? (
            <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
              <span className="mb-4 inline-flex size-12 items-center justify-center rounded-2xl bg-accent text-primary"><MessageSquare className="size-6" /></span>
              <p className="text-[15px] font-semibold">Pick a conversation</p>
              <p className="mt-1 max-w-xs text-[13px] text-muted-foreground">Replies, delivery receipts and opt-outs update live. The agent sees the same threads and can answer for you.</p>
              <Button className="mt-5" size="sm" onClick={() => setNewOpen(true)}><MessageSquarePlus className="size-4" />New message</Button>
            </div>
          ) : (
            <Thread
              key={detail.conversation.id}
              d={detail}
              eligible={eligible}
              numbersErr={numbersErr}
              templates={templates}
              automations={automations}
              defaultFrom={config?.default_from ?? null}
              suggestion={suggestion}
              onChanged={() => { loadDetail(detail.conversation.id); loadList() }}
              flash={flash}
            />
          )}
        </section>

        {/* Contact */}
        {detail && <ContactPane d={detail} automations={automations} onChanged={() => { loadDetail(detail.conversation.id); loadList() }} flash={flash} />}
      </div>

      <NewMessageDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        eligible={eligible}
        defaultFrom={config?.default_from ?? null}
        onSent={(convId) => { setNewOpen(false); loadList(); if (convId) setSel(convId) }}
      />
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-md bg-foreground px-3 py-2 text-[13px] text-background shadow-lg" role="status">{toast}</div>
      )}
    </div>
  )
}

function ListSkeleton() {
  return (
    <div className="flex flex-col">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex gap-3 border-b border-border/70 px-3 py-3">
          <span className="size-9 animate-pulse rounded-full bg-muted" />
          <span className="flex flex-1 flex-col gap-2 pt-1">
            <span className="h-3 w-2/5 animate-pulse rounded bg-muted" />
            <span className="h-3 w-4/5 animate-pulse rounded bg-muted" />
          </span>
        </div>
      ))}
    </div>
  )
}

function FromPicker({ eligible, value, onChange, numbersErr }: { eligible: NumberRow[]; value: string | null; onChange: (v: string) => void; numbersErr: string | null }) {
  return (
    <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
      <span>From</span>
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 rounded-md border border-border bg-background px-1.5 text-[12px] text-foreground outline-none"
        aria-label="Sending number"
      >
        {eligible.length === 0 && <option value={value ?? ''}>{value ? formatPhone(value) : numbersErr ? 'Numbers unavailable' : 'Loading…'}</option>}
        {eligible.map((n) => (
          <option key={n.phone_number} value={n.phone_number}>
            {formatPhone(n.phone_number)} · {n.type === 'toll_free' ? 'Toll-free' : '10DLC'}
          </option>
        ))}
      </select>
      <Link href="/app/agent-lab/phone-numbers" className="inline-flex items-center gap-0.5 hover:text-foreground">
        Numbers<ArrowUpRight className="size-3" />
      </Link>
    </div>
  )
}

function Thread({
  d, eligible, numbersErr, templates, automations, defaultFrom, suggestion, onChanged, flash,
}: {
  d: Detail; eligible: NumberRow[]; numbersErr: string | null; templates: { id: string; name: string; body: string }[]; automations: any[]
  defaultFrom: string | null; suggestion: Suggestion | null; onChanged: () => void; flash: (t: string) => void
}) {
  const c = d.conversation
  const convIds = d.convs.map((x) => x.id)
  const manyNumbers = new Set(d.messages.map((m) => (m.direction === 'out' ? m.from : m.to))).size > 1
  const [tpls, setTpls] = useState(templates)
  const [tplOpen, setTplOpen] = useState(false)
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [uploading, setUploading] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const seenSuggestion = useRef<number>(0)
  const suggestingRef = useRef(false)
  useEffect(() => { suggestingRef.current = suggesting }, [suggesting])
  useEffect(() => setTpls(templates), [templates])
  const [body, setBody] = useState('')
  const [mode, setMode] = useState<'reply' | 'note'>('reply')
  const [from, setFrom] = useState<string | null>(c.our_number || defaultFrom)
  const [when, setWhen] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const ta = useRef<HTMLTextAreaElement>(null)
  const seg = segments(body)

  const items = useMemo(() => {
    const all: ({ k: 'm'; at: string; m: Msg } | { k: 'n'; at: string; n: Note })[] = [
      ...d.messages.map((m) => ({ k: 'm' as const, at: m.created_at, m })),
      ...d.notes.map((n) => ({ k: 'n' as const, at: n.created_at, n })),
    ]
    return all.sort((a, b) => a.at.localeCompare(b.at))
  }, [d])

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [items.length])

  // A suggested reply from the agent lands in the composer as an editable draft (never sent). Typed text is never overwritten.
  useEffect(() => {
    if (!suggestion || suggestion.at === seenSuggestion.current || !suggestion.ids.some((i) => convIds.includes(i))) return
    seenSuggestion.current = suggestion.at
    setSuggesting(false)
    setMode('reply')
    if (!body.trim()) {
      setBody(suggestion.body)
      flash('Suggested reply added. Edit it, then send.')
    } else setPending(suggestion.body)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestion])
  useEffect(() => {
    if (!suggesting) return
    const t = setTimeout(() => { setSuggesting(false); flash('The agent did not answer in time. Try again.') }, 120_000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggesting])
  useEffect(() => {
    if (!tplOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setTplOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [tplOpen])

  async function suggestReply() {
    if (suggesting) return
    setSuggesting(true)
    suggestingRef.current = true
    try {
      // Remember where the agent's event log is now, queue the run, then wait for ITS suggestion on this thread. One click fills the
      // box: polling does not depend on the live stream, which may be reconnecting (a missed event used to mean a second click).
      let after = 0
      try { after = (await smsApi<{ items: { seq: number }[] }>('agent/events?limit=1')).items?.[0]?.seq ?? 0 } catch {}
      await smsApi(`conversations/${c.id}/suggest_reply`, { method: 'POST', body: {} })
      flash('The agent is drafting a reply…')
      const until = Date.now() + 120_000
      while (suggestingRef.current && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 2000))
        if (!suggestingRef.current) return // the live stream delivered it first
        let items: { seq: number; kind: string; data?: { conversation_id?: string; body?: string } }[] = []
        try { items = (await smsApi<{ items: typeof items }>(`agent/events?after=${after}&limit=50`)).items ?? [] } catch { continue }
        const hit = items.filter((e) => e.kind === 'reply_suggestion' && e.data?.conversation_id && convIds.includes(e.data.conversation_id) && e.data.body).sort((x, y) => y.seq - x.seq)[0]
        if (hit?.data?.body) {
          suggestingRef.current = false
          seenSuggestion.current = Date.now()
          setSuggesting(false)
          setMode('reply')
          if (!body.trim()) {
            setBody(hit.data.body)
            flash('Suggested reply added. Edit it, then send.')
          } else setPending(hit.data.body)
          return
        }
      }
    } catch (e) {
      setSuggesting(false)
      flash(e instanceof Error ? e.message : 'Could not ask the agent')
    }
  }

  async function refreshTemplates() {
    try { setTpls((await smsApi<{ items: any[] }>('templates')).items) } catch {}
  }

  // Template name is asked inline in the Templates popover (no native prompt()).
  const [tplName, setTplName] = useState<string | null>(null)
  async function saveAsTemplate(nameIn: string) {
    const text = body.trim()
    const name = nameIn.trim()
    if (!text || !name) return
    try {
      await smsApi('templates', { body: { name, body: text } })
      await refreshTemplates()
      setTplName(null)
      setTplOpen(false)
      flash('Saved as a template')
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not save the template')
    }
  }

  async function attach(file: File) {
    setError(null)
    if (!['image/jpeg', 'image/png', 'image/gif'].includes(file.type)) return setError('Pictures must be JPG, PNG or GIF.')
    if (file.size > 1_000_000) return setError('Pictures must be under 1 MB.')
    setUploading(true)
    try {
      const r = await fetch('/api/agent-lab/sms/media', { method: 'POST', headers: { 'Content-Type': file.type }, body: file })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? 'Upload failed')
      setAttachments((a) => [...a, { url: j.url, preview: URL.createObjectURL(file) }].slice(0, 3))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  async function submit() {
    const text = body.trim()
    if ((!text && !(mode === 'reply' && attachments.length)) || busy) return
    setBusy(true)
    setError(null)
    try {
      if (mode === 'note') await smsApi(`conversations/${c.id}/notes`, { body: { body: text, author: 'owner' } })
      else
        await smsApi('messages', {
          body: {
            conversation_id: convIds.length > 1 ? (d.convs.find((x) => x.our_number === from)?.id ?? c.id) : c.id,
            body: text, from: from ?? undefined, author: 'owner', scheduled_at: when ? new Date(when).toISOString() : undefined,
            media: attachments.length ? attachments.map((a) => a.url) : undefined,
          },
        })
      setBody('')
      setWhen('')
      setAttachments([])
      setPending(null)
      onChanged()
      if (when) flash('Scheduled')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Send failed')
    } finally {
      setBusy(false)
    }
  }

  async function act(path: string, b: object, msg: string) {
    try {
      await Promise.all(convIds.map((id) => smsApi(`conversations/${id}/${path}`, { body: b })))
      onChanged()
      flash(msg)
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed')
    }
  }

  const insert = (t: string) => {
    const el = ta.current
    if (!el) return setBody((b) => b + t)
    const s = el.selectionStart ?? body.length
    const nb = body.slice(0, s) + t + body.slice(el.selectionEnd ?? s)
    setBody(nb)
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = s + t.length })
  }

  let lastDay = ''
  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        <Avatar name={c.contact.name} phone={c.contact.phone} size="sm" />
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold leading-tight">{c.contact.name || formatPhone(c.contact.phone)}</p>
          <p className="truncate text-[11.5px] text-muted-foreground">
            {formatPhone(c.contact.phone)} · via {manyNumbers ? `${new Set(d.convs.map((x) => x.our_number)).size} numbers` : formatPhone(c.our_number)}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            title={c.unread > 0 ? 'Mark as read' : 'Mark as unread'}
            onClick={async () => {
              try {
                if (c.unread > 0) await Promise.all(convIds.map((id) => smsApi(`conversations/${id}/read`, { method: 'POST', body: {} })))
                else await smsApi(`conversations/${c.id}/unread`, { method: 'POST', body: {} })
                onChanged()
                flash(c.unread > 0 ? 'Marked read' : 'Marked unread')
              } catch (e) {
                flash(e instanceof Error ? e.message : 'Failed')
              }
            }}
          >
            <MailOpen className="size-3.5" />
            {c.unread > 0 ? 'Mark read' : 'Mark unread'}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
              {c.assignee === 'agent' ? <Bot className="size-3.5" /> : <UserRound className="size-3.5" />}
              {c.assignee === 'agent' ? 'Agent' : c.assignee === 'owner' ? 'You' : 'Unassigned'}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Assign to</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => act('assign', { assignee: 'owner' }, 'Assigned to you: the agent will not auto-reply here')}>You</DropdownMenuItem>
                <DropdownMenuItem onClick={() => act('assign', { assignee: 'agent' }, 'Assigned to the agent')}>Agent</DropdownMenuItem>
                <DropdownMenuItem onClick={() => act('assign', { assignee: null }, 'Unassigned')}>Unassigned</DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <AddToAutomation phone={c.contact.phone} automations={automations} flash={flash} />
          <RequestPaymentButton variant="ghost" label="Request payment" contact={{ id: c.contact_id, name: c.contact.name, phone: c.contact.phone }} />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => act('status', { status: c.status === 'open' ? 'closed' : 'open' }, c.status === 'open' ? 'Closed' : 'Reopened')}
          >
            <Archive className="size-3.5" />
            {c.status === 'open' ? 'Close' : 'Reopen'}
          </Button>
        </div>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-6 py-4" data-testid="thread">
        {items.length === 0 && <p className="py-10 text-center text-[13px] text-muted-foreground">No messages yet. Say hello.</p>}
        {items.map((it) => {
          const day = dayLabel(it.at)
          const divider = day !== lastDay ? (lastDay = day) : null
          return (
            <div key={it.k + (it.k === 'm' ? it.m.id : it.n.id)}>
              {divider && (
                <div className="my-4 flex items-center gap-3 text-[11px] font-medium text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />{divider}<span className="h-px flex-1 bg-border" />
                </div>
              )}
              {it.k === 'n' ? (
                <div className="mx-auto my-2 flex max-w-md gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[12.5px] text-foreground">
                  <StickyNote className="mt-0.5 size-3.5 shrink-0 text-warning-foreground" />
                  <div className="min-w-0">
                    <p className="whitespace-pre-wrap">{it.n.body}</p>
                    <p className="mt-0.5 text-[11px] text-warning-foreground">{it.n.author === 'agent' ? 'Agent' : it.n.author === 'system' ? 'System' : 'You'} · internal note · {clock(it.n.created_at)}</p>
                  </div>
                </div>
              ) : (
                <Bubble m={it.m} name={c.contact.name} phone={c.contact.phone} showNumber={manyNumbers} onChanged={onChanged} flash={flash} />
              )}
            </div>
          )
        })}
      </div>

      <div className="shrink-0 border-t border-border p-3">
        <div className={cn('rounded-lg border bg-background transition-colors focus-within:ring-2', mode === 'note' ? 'border-warning/40 bg-warning/5 focus-within:ring-warning/25' : 'border-border focus-within:border-primary/50 focus-within:ring-primary/15')}>
          <div className="flex items-center gap-3 px-3 pt-2 text-[12px]">
            {(['reply', 'note'] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={cn('font-medium', mode === m ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}>
                {m === 'reply' ? 'Text' : 'Internal note'}
              </button>
            ))}
            {mode === 'reply' && <span className="ml-auto"><FromPicker eligible={eligible} value={from} onChange={setFrom} numbersErr={numbersErr} /></span>}
          </div>
          <textarea
            ref={ta}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit() } }}
            rows={3}
            disabled={mode === 'reply' && c.contact.opted_out}
            placeholder={mode === 'note' ? 'Only your team and the agent see notes' : c.contact.opted_out ? 'This contact opted out. They must text START before you can text them.' : 'Write a text…'}
            className="block w-full resize-none bg-transparent px-3 py-2 text-[13.5px] outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
            data-testid="composer"
          />
          {pending && mode === 'reply' && (
            <div className="mx-3 mb-2 flex items-start gap-2 rounded-md bg-accent px-2.5 py-1.5 text-[12.5px]">
              <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span className="min-w-0 flex-1"><span className="font-medium">Suggested reply:</span> {pending}</span>
              <button className="shrink-0 font-medium text-primary hover:underline" onClick={() => { setBody(pending); setPending(null) }}>Use it</button>
              <button className="shrink-0 text-muted-foreground hover:text-foreground" aria-label="Dismiss suggestion" onClick={() => setPending(null)}><X className="size-3.5" /></button>
            </div>
          )}
          {mode === 'reply' && attachments.length > 0 && (
            <div className="flex gap-2 px-3 pb-2">
              {attachments.map((a, i) => (
                <span key={a.url} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.preview} alt="" className="size-14 rounded-md border border-border object-cover" />
                  <button aria-label="Remove picture" onClick={() => setAttachments(attachments.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-foreground text-background shadow-sm"><X className="size-3" /></button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-center gap-0.5 px-2 pb-2">
            {mode === 'reply' && (
              <>
                <Popover open={tplOpen} onOpenChange={(o) => { setTplOpen(o); if (o) void refreshTemplates(); else setTplName(null) }}>
                  <PopoverTrigger render={<Button variant="ghost" size="icon-sm" title="Templates" aria-label="Templates" />}><FileText className="size-4" /></PopoverTrigger>
                  <PopoverContent align="start" className="w-72 p-1">
                    <p className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Templates</p>
                    {tpls.length === 0 && <p className="px-2 pb-2 text-[12.5px] text-muted-foreground">No templates yet. Type a text and save it below, or make one on the SMS page.</p>}
                    {tpls.map((t) => (
                      <button key={t.id} onClick={() => { insert(fillMerge(t.body, c.contact.name, c.contact.phone)); setTplOpen(false) }} className="block w-full rounded-md px-2 py-1.5 text-left hover:bg-muted">
                        <span className="block text-[13px] font-medium">{t.name}</span>
                        <span className="line-clamp-1 text-[12px] text-muted-foreground">{t.body}</span>
                      </button>
                    ))}
                    <div className="mt-1 border-t border-border pt-1">
                      {tplName === null ? (
                        <button disabled={!body.trim()} onClick={() => setTplName('')} className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[12.5px] hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50">
                          <Plus className="size-3.5" />Save this text as a template
                        </button>
                      ) : (
                        <form onSubmit={(e) => { e.preventDefault(); void saveAsTemplate(tplName) }} className="space-y-1.5 p-1.5">
                          <label htmlFor="tpl-name" className="block text-[12px] font-medium">Template name</label>
                          <input
                            id="tpl-name"
                            autoFocus
                            value={tplName}
                            onChange={(e) => setTplName(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setTplName(null) } }}
                            placeholder="e.g. Running late"
                            maxLength={80}
                            className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                          />
                          <div className="flex justify-end gap-1">
                            <Button type="button" variant="ghost" size="sm" onClick={() => setTplName(null)}>Cancel</Button>
                            <Button type="submit" size="sm" disabled={!tplName.trim()}>Save</Button>
                          </div>
                        </form>
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
                <Popover>
                  <PopoverTrigger render={<Button variant="ghost" size="icon-sm" title="Emoji" aria-label="Emoji" />}><Smile className="size-4" /></PopoverTrigger>
                  <PopoverContent align="start" className="grid w-auto grid-cols-6 gap-0.5 p-1.5">
                    {EMOJI.map((e) => <button key={e} onClick={() => insert(e)} className="size-8 rounded-md text-lg hover:bg-muted">{e}</button>)}
                  </PopoverContent>
                </Popover>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/gif" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void attach(f); e.target.value = '' }} />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading || attachments.length >= 3 || c.contact.opted_out}
                  title="Attach a picture (JPG, PNG or GIF, under 1 MB)"
                  aria-label="Attach"
                >
                  {uploading ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />}
                </Button>
                <Button variant="ghost" size="icon-sm" onClick={suggestReply} disabled={suggesting || c.contact.opted_out} title="Suggest a reply: the agent drafts one for you to edit" aria-label="Suggest reply" data-testid="suggest-reply">
                  {suggesting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                </Button>
                <Popover>
                  <PopoverTrigger render={<Button variant="ghost" size="icon-sm" title="Schedule" aria-label="Schedule" className={when ? 'text-primary' : undefined} />}><Clock className="size-4" /></PopoverTrigger>
                  <PopoverContent align="start" className="w-64 p-3">
                    <p className="text-[12.5px] font-medium">Send later</p>
                    <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="mt-2 h-8 w-full rounded-md border border-border px-2 text-[13px]" />
                    {when && <button className="mt-2 text-[12px] text-muted-foreground hover:text-foreground" onClick={() => setWhen('')}>Clear</button>}
                  </PopoverContent>
                </Popover>
                <span className="ml-2 text-[11.5px] tabular-nums text-muted-foreground" data-testid="segment-counter" title={`${seg.encoding}: ${seg.perSegment} characters per segment`}>
                  {seg.units}/{seg.segments > 1 ? seg.segments * seg.perSegment : seg.perSegment} · {seg.segments || 0} segment{seg.segments === 1 ? '' : 's'}
                  {seg.encoding === 'UCS-2' && body ? ' · Unicode' : ''}
                </span>
              </>
            )}
            <span className="ml-auto flex items-center gap-2">
              {error && <span className="max-w-xs truncate text-[12px] text-destructive" title={error}>{error}</span>}
              <Button size="sm" onClick={submit} disabled={(!body.trim() && !(mode === 'reply' && attachments.length > 0)) || busy || (mode === 'reply' && c.contact.opted_out)} variant={mode === 'note' ? 'secondary' : 'default'}>
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : mode === 'note' ? <StickyNote className="size-3.5" /> : when ? <Clock className="size-3.5" /> : <Send className="size-3.5" />}
                {mode === 'note' ? 'Add note' : when ? 'Schedule' : 'Send'}
                <kbd className="ml-1 hidden text-[10px] opacity-70 sm:inline">⌘↵</kbd>
              </Button>
            </span>
          </div>
        </div>
      </div>
    </>
  )
}

/** ISO time -> value for <input type="datetime-local"> in the browser's zone. */
function toLocalInput(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Cancel / Edit for a text that is still scheduled. */
function ScheduledActions({ m, onChanged, flash }: { m: Msg; onChanged: () => void; flash: (t: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(m.body)
  const [when, setWhen] = useState(toLocalInput(m.scheduled_at))
  const [busy, setBusy] = useState(false)
  async function cancel() {
    setBusy(true)
    try {
      await smsApi(`messages/${m.id}`, { method: 'DELETE' })
      flash('Scheduled text canceled')
      onChanged()
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not cancel')
      onChanged()
    } finally {
      setBusy(false)
    }
  }
  async function save() {
    setBusy(true)
    try {
      await smsApi(`messages/${m.id}`, { method: 'PATCH', body: { body: text, scheduled_at: when ? new Date(when).toISOString() : undefined } })
      flash('Scheduled text updated')
      setEditing(false)
      onChanged()
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }
  if (editing)
    return (
      <div className="mt-1.5 flex w-72 max-w-full flex-col gap-1.5 rounded-lg border border-border bg-background p-2 text-left">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-label="Scheduled text" className="w-full resize-none rounded-md border border-border bg-background px-2 py-1.5 text-[13px] outline-none focus:border-primary/50" />
        <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Send at" className="h-8 w-full rounded-md border border-border px-2 text-[13px]" />
        <div className="flex justify-end gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setText(m.body); setWhen(toLocalInput(m.scheduled_at)) }} disabled={busy}>Close</Button>
          <Button size="sm" onClick={save} disabled={busy || !text.trim()}>{busy && <Loader2 className="size-3.5 animate-spin" />}Save</Button>
        </div>
      </div>
    )
  return (
    <div className="mt-0.5 flex items-center gap-2 px-1 text-[11px]">
      <button className="inline-flex items-center gap-0.5 text-muted-foreground hover:text-foreground" onClick={() => setEditing(true)} disabled={busy}><Pencil className="size-3" />Edit</button>
      <button className="inline-flex items-center gap-0.5 text-destructive hover:underline" onClick={cancel} disabled={busy}>{busy ? <Loader2 className="size-3 animate-spin" /> : <X className="size-3" />}Cancel send</button>
    </div>
  )
}

function Bubble({ m, name, phone, showNumber, onChanged, flash }: { m: Msg; name: string | null; phone: string; showNumber: boolean; onChanged: () => void; flash: (t: string) => void }) {
  const out = m.direction === 'out'
  const via = out ? m.from : m.to
  return (
    <div className={cn('my-1.5 flex items-end gap-2', out ? 'justify-end' : 'justify-start')} data-testid={out ? 'bubble-out' : 'bubble-in'}>
      {!out && <Avatar name={name} phone={phone} size="sm" />}
      <div className={cn('flex max-w-[68%] flex-col', out ? 'items-end' : 'items-start')}>
        <div
          className={cn(
            'whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[13.5px] leading-snug',
            out ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md bg-muted text-foreground ring-1 ring-inset ring-border/60',
            out && (m.status === 'failed' || m.status === 'blocked') && 'bg-destructive/10 text-destructive ring-1 ring-destructive/30',
            out && m.status === 'scheduled' && 'bg-primary/10 text-foreground ring-1 ring-dashed ring-primary/40',
          )}
        >
          {(m.media ?? []).length > 0 && (
            <span className="mb-1 flex flex-wrap gap-1">
              {m.media!.map((u) => (
                <a key={u} href={u} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt="Picture message" className="max-h-48 max-w-full rounded-lg object-cover" />
                </a>
              ))}
            </span>
          )}
          {m.body}
        </div>
        <div className="mt-1 flex items-center gap-1.5 px-1 text-[10.5px] text-muted-foreground">
          {showNumber && <span className="rounded bg-muted px-1 tabular-nums" title={out ? 'Sent from this number' : 'Received on this number'}>{out ? 'from' : 'to'} {formatPhone(via)}</span>}
          {out && m.author === 'agent' && <span className="inline-flex items-center gap-0.5 text-primary"><Bot className="size-3" />Agent</span>}
          {out && m.automation_id && <span className="inline-flex items-center gap-0.5"><Workflow className="size-3" />Automation</span>}
          {out && m.campaign_id && <span>Campaign</span>}
          <span>{clock(m.created_at)}</span>
          {out && <StatusTick m={m} />}
          {out && m.segments > 1 && <span>· {m.segments} seg</span>}
        </div>
        {out && (m.status === 'failed' || m.status === 'blocked') && m.error && <p className="max-w-full px-1 text-[11px] text-destructive">{m.error}</p>}
        {out && m.status === 'scheduled' && <ScheduledActions key={m.id + (m.scheduled_at ?? '') + m.body} m={m} onChanged={onChanged} flash={flash} />}
      </div>
    </div>
  )
}

function AddToAutomation({ phone, automations, flash }: { phone: string; automations: any[]; flash: (t: string) => void }) {
  const drips = automations.filter((a) => a.kind === 'drip')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" data-testid="add-to-automation" />}>
        <Workflow className="size-3.5" />Add to automation
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
        <DropdownMenuLabel>Drips</DropdownMenuLabel>
        {drips.length === 0 && <p className="px-2 py-1.5 text-[12.5px] text-muted-foreground">No drips yet.</p>}
        {drips.map((a) => (
          <DropdownMenuItem
            key={a.id}
            disabled={a.status !== 'active'}
            onClick={async () => {
              try {
                await smsApi(`automations/${a.id}/enroll`, { body: { phone, by: 'owner' } })
                flash(`Added to “${a.name}”`)
              } catch (e) {
                flash(e instanceof Error ? e.message : 'Could not add')
              }
            }}
          >
            <span className="flex-1 truncate">{a.name}</span>
            <span className="text-[11px] text-muted-foreground">{a.status === 'active' ? `${a.steps?.length ?? 0} steps` : a.status}</span>
          </DropdownMenuItem>
        ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/app/agent-lab/automations" />}>
          <ArrowUpRight className="size-3.5" />Open Automations
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ContactPane({ d, automations, onChanged, flash }: { d: Detail; automations: any[]; onChanged: () => void; flash: (t: string) => void }) {
  const ct = d.contact ?? {}
  const [name, setName] = useState<string>(ct.name ?? '')
  const [tag, setTag] = useState('')
  useEffect(() => setName(ct.name ?? ''), [ct.name])
  const save = async (patch: object, msg?: string) => {
    try {
      await smsApi(`contacts/${ct.id}`, { method: 'PATCH', body: patch })
      onChanged()
      if (msg) flash(msg)
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Save failed')
    }
  }
  const tags: string[] = ct.tags ?? []
  // The CRM keeps its own contact record (ids differ from the SMS service); find it by phone number.
  const [crmId, setCrmId] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    const digits = String(ct.phone ?? '').replace(/\D/g, '').slice(-10)
    if (digits.length < 10) return setCrmId(null)
    let live = true
    setCrmId(undefined)
    fetch(`/api/agent-lab/crm/contacts?q=${digits}&limit=10`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j) => { if (live) setCrmId((j.items ?? []).find((x: any) => String(x.phone ?? '').replace(/\D/g, '').slice(-10) === digits)?.id ?? null) })
      .catch(() => { if (live) setCrmId(null) })
    return () => { live = false }
  }, [ct.phone])
  return (
    <aside className="hidden w-[280px] shrink-0 flex-col overflow-y-auto border-l border-border xl:flex" aria-label="Contact">
      <div className="flex flex-col items-center border-b border-border px-5 py-6 text-center">
        <Avatar name={ct.name} phone={ct.phone ?? ''} size="lg" />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() !== (ct.name ?? '') && save({ name: name.trim() }, 'Name saved')}
          placeholder="Add a name"
          className="mt-3 w-full rounded-md bg-transparent px-1 text-center text-[15px] font-semibold outline-none hover:bg-muted focus:bg-muted"
        />
        <p className="text-[12.5px] text-muted-foreground">{formatPhone(ct.phone)}</p>
        {ct.opted_out ? (
          <span className="mt-2 rounded bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">Opted out {ct.opted_out_at ? relTime(ct.opted_out_at) : ''}</span>
        ) : (
          <span className="mt-2 rounded bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">Can receive texts</span>
        )}
      </div>
      <dl className="divide-y divide-border text-[12.5px]">
        <Row label="CRM">
          {crmId ? (
            <Link href={`/app/agent-lab/contacts/${encodeURIComponent(crmId)}`} className="inline-flex items-center gap-1 text-primary hover:underline" data-testid="crm-link">
              Open contact record<ExternalLink className="size-3" />
            </Link>
          ) : crmId === null ? (
            <Link href={`/app/agent-lab/contacts?q=${encodeURIComponent(ct.phone ?? '')}`} className="inline-flex items-center gap-1 text-primary hover:underline">
              Find in Contacts<ExternalLink className="size-3" />
            </Link>
          ) : <span className="text-muted-foreground">Looking up…</span>}
        </Row>
        <Row label="Messages">{d.counts.in} in · {d.counts.out} out</Row>
        {d.convs.length > 1 && <Row label="Numbers">{[...new Set(d.convs.map((x) => formatPhone(x.our_number)))].join(' · ')}</Row>}
        <Row label="Source">{ct.source ?? '—'}</Row>
        <Row label="First seen">{fullTime(ct.created_at)}</Row>
        <div className="px-5 py-3">
          <dt className="mb-1.5 flex items-center gap-1 text-muted-foreground"><Tag className="size-3" />Tags</dt>
          <dd className="flex flex-wrap gap-1">
            {tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-[11.5px]">
                {t}
                <button aria-label={`Remove ${t}`} onClick={() => save({ tags: tags.filter((x) => x !== t) })}><X className="size-3 text-muted-foreground hover:text-foreground" /></button>
              </span>
            ))}
            <input
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && tag.trim()) { save({ tags: [...tags, tag.trim()] }, `Tagged ${tag.trim()}`); setTag('') } }}
              placeholder="+ tag"
              className="w-16 bg-transparent text-[11.5px] outline-none placeholder:text-muted-foreground"
            />
          </dd>
        </div>
        <div className="px-5 py-3">
          <dt className="mb-1.5 flex items-center gap-1 text-muted-foreground"><Workflow className="size-3" />Automations</dt>
          <dd><AddToAutomation phone={ct.phone} automations={automations} flash={flash} /></dd>
        </div>
      </dl>
    </aside>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 px-5 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  )
}

function NewMessageDialog({
  open, onOpenChange, eligible, defaultFrom, onSent,
}: { open: boolean; onOpenChange: (o: boolean) => void; eligible: NumberRow[]; defaultFrom: string | null; onSent: (convId: string | null) => void }) {
  const [to, setTo] = useState('')
  const [body, setBody] = useState('')
  const [from, setFrom] = useState<string | null>(defaultFrom)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (defaultFrom) setFrom((f) => f ?? defaultFrom) }, [defaultFrom])
  const seg = segments(body)
  async function send() {
    setBusy(true)
    setError(null)
    try {
      const r = await smsApi<any>('messages', { body: { to, body, from: from ?? undefined, author: 'owner' } })
      setTo('')
      setBody('')
      onSent(r?.conversation_id ?? r?.message?.conversation_id ?? null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Send failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>New message</DialogTitle></DialogHeader>
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[12.5px] font-medium">
            To
            <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="(555) 123-4567" className="h-9 rounded-md border border-border px-3 text-[13.5px] font-normal outline-none focus:border-primary/50" />
          </label>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="Write a text…" className="rounded-md border border-border px-3 py-2 text-[13.5px] outline-none focus:border-primary/50" />
          <div className="flex items-center justify-between">
            <FromPicker eligible={eligible} value={from} onChange={setFrom} numbersErr={null} />
            <span className="text-[11.5px] tabular-nums text-muted-foreground">{seg.units} chars · {seg.segments} segment{seg.segments === 1 ? '' : 's'}</span>
          </div>
          {error && <p className="text-[12.5px] text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button size="sm" onClick={send} disabled={busy || !to.trim() || !body.trim()}>{busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}Send</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}


/** One broadcast to a list (all opted-in contacts or a tag), now or at one scheduled time. Multi-step sequences live in Automations. */
