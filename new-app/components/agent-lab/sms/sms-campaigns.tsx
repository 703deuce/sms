'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CalendarDays, ChevronLeft, ChevronRight, Copy, FileText, FlaskConical, Hash, Inbox, ListChecks, Loader2, Megaphone, MoreHorizontal,
  Pencil, Plus, Repeat, Search, Trash2, Users, X,
} from 'lucide-react'
import { HeroHeader, StatStrip } from '@/components/app/hero-header'
import { EmptyState } from '@/components/app/page-primitives'
import { Button, buttonVariants } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { formatPhone, smsApi, useSmsEvents } from './api'
import { type Audiences, type Campaign, StatusPill, audienceLabel, pct, whenLabel } from './campaign-shared'

const TABS = [
  { id: 'campaigns', label: 'Campaigns', icon: Megaphone },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'audiences', label: 'Lists & segments', icon: Users },
  { id: 'templates', label: 'Templates', icon: FileText },
  { id: 'keywords', label: 'Keywords', icon: Hash },
] as const
type TabId = (typeof TABS)[number]['id']

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Drafts' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'sent', label: 'Sent' },
  { id: 'recurring', label: 'Recurring' },
  { id: 'canceled', label: 'Canceled' },
] as const

const fmt = (n: number) => n.toLocaleString('en-US')

/** SMS landing: campaigns (one send to a list or segment, now / later / on repeat), with lists, templates and keywords beside them. */
export function SmsCampaigns() {
  const router = useRouter()
  const params = useSearchParams()
  const tab = (TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'campaigns') as TabId
  const [items, setItems] = useState<Campaign[] | null>(null)
  const [aud, setAud] = useState<Audiences | null>(null)
  const [config, setConfig] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [c, a] = await Promise.all([smsApi<{ items: Campaign[] }>('campaigns'), smsApi<Audiences>('lists')])
      setItems(c.items)
      setAud(a)
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load campaigns')
      setItems([])
    }
  }, [])
  useEffect(() => {
    load()
    smsApi('config').then(setConfig).catch(() => {})
  }, [load])
  useSmsEvents((e) => {
    if (['campaign', 'message', 'contact'].includes(e.type)) load()
  })

  const totals = useMemo(() => {
    const done = (items ?? []).filter((c) => ['sent', 'dry_run'].includes(c.status))
    const sum = (k: keyof Campaign['stats']) => done.reduce((n, c) => n + (c.stats[k] as number), 0)
    return { sent: sum('sent'), delivered: sum('delivered'), replies: sum('replies'), optOuts: sum('opt_outs'), clicks: sum('unique_clicks'), scheduled: (items ?? []).filter((c) => c.status === 'scheduled').length }
  }, [items])

  const setTab = (t: TabId) => router.replace(t === 'campaigns' ? '?' : `?tab=${t}`, { scroll: false })

  return (
    <div className="flex flex-col gap-6">
      <HeroHeader
        icon={Megaphone}
        kicker="SMS"
        title="Campaigns"
        description="Text a list or a segment now, at a set time, or on repeat. Replies land in Inbox; multi-step drips live in Automations."
        actions={
          <>
            <Link href="/app/agent-lab/inbox" className={cn(buttonVariants({ variant: 'outline' }), 'max-md:h-11')}>
              <Inbox className="size-4" /> Inbox
            </Link>
            <Link href="/app/agent-lab/sms/new" className={cn(buttonVariants(), 'shadow-sm max-md:h-11')} data-testid="new-campaign">
              <Plus className="size-4" /> New campaign
            </Link>
          </>
        }
      >
        <StatStrip
          items={[
            { label: 'Texts sent', value: items ? fmt(totals.sent) : '–' },
            { label: 'Delivered', value: items ? pct(totals.delivered, totals.sent) : '–', hint: items ? `${fmt(totals.delivered)} confirmed by carriers` : undefined },
            { label: 'Replies', value: items ? fmt(totals.replies) : '–' },
            { label: 'Link clicks', value: items ? fmt(totals.clicks) : '–', hint: 'unique people' },
            { label: 'Opt-outs', value: items ? fmt(totals.optOuts) : '–' },
            { label: 'Subscribers', value: aud ? fmt(aud.subscribed) : '–', hint: aud ? `${fmt(aud.contacts - aud.subscribed)} opted out` : undefined },
          ]}
        />
      </HeroHeader>

      {config?.dry_run && (
        <p className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[13px] text-warning-foreground" data-testid="dry-run-banner">
          <FlaskConical className="size-4 shrink-0" />
          <span><b>Dry run.</b> Campaigns are recorded with full results but not sent to carriers{config.live_test_recipients > 0 ? ', except to the approved test recipient' : ''}.</span>
        </p>
      )}
      {err && <p className="text-sm text-destructive">{err}</p>}

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabId)}>
        <TabsList variant="line" className="w-full justify-start gap-1 overflow-x-auto border-b border-border pb-0">
          {TABS.map(({ id, label, icon: Icon }) => (
            <TabsTrigger key={id} value={id} className="flex-none gap-1.5 px-3 max-md:h-11">
              <Icon className="size-4" aria-hidden /> {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {tab === 'campaigns' && <CampaignTable items={items} aud={aud} onOpen={setOpen} reload={load} />}
      {tab === 'calendar' && <CampaignCalendar items={items ?? []} onOpen={setOpen} />}
      {tab === 'audiences' && <AudiencesTab aud={aud} reload={load} />}
      {tab === 'templates' && <TemplatesTab />}
      {tab === 'keywords' && <KeywordsTab />}

      <CampaignReport id={open} aud={aud} onClose={() => setOpen(null)} reload={load} />
    </div>
  )
}

function CampaignActions({ c, reload, onOpen }: { c: Campaign; reload: () => void; onOpen?: (id: string) => void }) {
  const router = useRouter()
  const editable = ['draft', 'scheduled'].includes(c.status)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.name}`} onClick={(e) => e.stopPropagation()} />}>
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44" onClick={(e) => e.stopPropagation()}>
        {onOpen && <DropdownMenuItem onClick={() => onOpen(c.id)}><ListChecks className="size-4" /> Results</DropdownMenuItem>}
        {editable && <DropdownMenuItem onClick={() => router.push(`/app/agent-lab/sms/new?id=${c.id}`)}><Pencil className="size-4" /> Edit</DropdownMenuItem>}
        <DropdownMenuItem
          onClick={async () => {
            const d = await smsApi<Campaign>(`campaigns/${c.id}/duplicate`, { method: 'POST', body: {} })
            router.push(`/app/agent-lab/sms/new?id=${d.id}`)
          }}
        >
          <Copy className="size-4" /> Duplicate
        </DropdownMenuItem>
        {editable && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={async () => { await smsApi(`campaigns/${c.id}/cancel`, { method: 'POST', body: {} }); reload() }}>
              <X className="size-4" /> {c.status === 'scheduled' ? 'Cancel send' : 'Discard draft'}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function CampaignTable({ items, aud, onOpen, reload }: { items: Campaign[] | null; aud: Audiences | null; onOpen: (id: string) => void; reload: () => void }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all')
  const [q, setQ] = useState('')
  const rows = (items ?? []).filter((c) => {
    if (q && !`${c.name} ${c.body}`.toLowerCase().includes(q.toLowerCase())) return false
    if (filter === 'all') return true
    if (filter === 'sent') return ['sent', 'dry_run', 'sending'].includes(c.status)
    if (filter === 'recurring') return !!c.recurrence
    return c.status === filter
  })
  const count = (f: string) => (items ?? []).filter((c) => (f === 'sent' ? ['sent', 'dry_run', 'sending'].includes(c.status) : f === 'recurring' ? !!c.recurrence : f === 'all' || c.status === f)).length

  if (items && items.length === 0)
    return (
      <EmptyState
        icon={Megaphone}
        title="No campaigns yet"
        description="Write one text, pick who gets it, and send it now or schedule it. You'll see deliveries, replies and clicks here."
        action={<Link href="/app/agent-lab/sms/new" className={buttonVariants()}><Plus className="size-4" /> New campaign</Link>}
      />
    )

  return (
    <section className="flex flex-col gap-3" aria-label="Campaigns">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter campaigns">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors duration-300 max-md:h-11',
                filter === f.id ? 'border-primary/30 bg-accent text-accent-foreground' : 'border-border text-muted-foreground hover:text-foreground',
              )}
            >
              {f.label}
              <span className="tabular-nums opacity-70">{items ? count(f.id) : ''}</span>
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search campaigns"
            aria-label="Search campaigns"
            className="h-8 w-full rounded-md border border-border bg-background pr-2 pl-8 text-[13px] outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15 max-md:h-11"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-card border border-border bg-card">
        <table className="w-full min-w-[880px] text-[13px]">
          <thead className="sticky top-0 bg-card">
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2.5 pr-3 pl-4 font-medium">Campaign</th>
              <th className="px-3 font-medium">Status</th>
              <th className="px-3 font-medium">Audience</th>
              <th className="px-3 text-right font-medium">Sent</th>
              <th className="px-3 text-right font-medium">Delivered</th>
              <th className="px-3 text-right font-medium">Replies</th>
              <th className="px-3 text-right font-medium">Clicks</th>
              <th className="px-3 text-right font-medium">Opt-outs</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {!items &&
              Array.from({ length: 4 }, (_, i) => (
                <tr key={i}><td colSpan={9} className="px-4 py-3"><Skeleton className="h-8 w-full" /></td></tr>
              ))}
            {rows.map((c) => {
              const s = c.stats
              const done = ['sent', 'dry_run', 'sending'].includes(c.status)
              return (
                <tr key={c.id} onClick={() => onOpen(c.id)} className="group cursor-pointer transition-colors hover:bg-muted/50" data-testid="campaign-row">
                  <td className="max-w-[340px] py-3 pr-3 pl-4">
                    <p className="truncate font-medium text-foreground">{c.name}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                      {c.recurrence && <Repeat className="size-3 shrink-0" aria-label="Repeats" />}
                      {done && c.sent_at ? `Sent ${whenLabel(c.sent_at, c.timezone)}` : c.scheduled_at ? `${c.status === 'scheduled' ? 'Sends' : 'Planned for'} ${whenLabel(c.scheduled_at, c.timezone)}` : c.body || 'No message yet'}
                    </p>
                  </td>
                  <td className="px-3"><StatusPill status={c.status} recurring={!!c.recurrence} /></td>
                  <td className="max-w-[200px] px-3">
                    <p className="truncate">{audienceLabel(c.audience, aud)}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">{fmt(done ? s.recipients : s.audience_size)} people</p>
                  </td>
                  <td className="px-3 text-right tabular-nums">{done ? fmt(s.sent) : '–'}</td>
                  <td className="px-3 text-right tabular-nums">{done ? pct(s.delivered, s.sent) : '–'}</td>
                  <td className="px-3 text-right tabular-nums">{done ? fmt(s.replies) : '–'}</td>
                  <td className="px-3 text-right tabular-nums">{done ? fmt(s.unique_clicks) : '–'}</td>
                  <td className="px-3 text-right tabular-nums">{done ? fmt(s.opt_outs) : '–'}</td>
                  <td className="pr-2"><CampaignActions c={c} reload={reload} onOpen={onOpen} /></td>
                </tr>
              )
            })}
            {items && rows.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">No campaigns match.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** Month grid of scheduled and sent campaigns (ET). */
function CampaignCalendar({ items, onOpen }: { items: Campaign[]; onOpen: (id: string) => void }) {
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const days = useMemo(() => {
    const start = new Date(cursor)
    start.setDate(1 - start.getDay())
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  }, [cursor])
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
  const byDay = useMemo(() => {
    const m = new Map<string, Campaign[]>()
    for (const c of items) {
      const at = c.sent_at ?? c.scheduled_at
      if (!at || c.status === 'canceled') continue
      const p = new Date(new Date(at).toLocaleString('en-US', { timeZone: c.timezone || 'America/New_York' }))
      const k = key(p)
      m.set(k, [...(m.get(k) ?? []), c])
    }
    return m
  }, [items])
  const today = key(new Date())
  return (
    <section aria-label="Campaign calendar" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="text-section-title font-semibold">{cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2>
        <div className="ml-auto flex gap-1">
          <Button variant="outline" size="icon-sm" aria-label="Previous month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}><ChevronLeft className="size-4" /></Button>
          <Button variant="outline" size="sm" onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)) }}>Today</Button>
          <Button variant="outline" size="icon-sm" aria-label="Next month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}><ChevronRight className="size-4" /></Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-card border border-border bg-card">
        <div className="grid grid-cols-7 border-b border-border text-xs text-muted-foreground">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="px-2.5 py-2 font-medium">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d, i) => {
            const list = byDay.get(key(d)) ?? []
            const inMonth = d.getMonth() === cursor.getMonth()
            return (
              <div key={i} className={cn('min-h-24 border-border p-1.5', i % 7 !== 6 && 'border-r', i < 35 && 'border-b', !inMonth && 'bg-muted/40')}>
                <span className={cn('inline-grid size-6 place-items-center rounded-full text-xs tabular-nums', key(d) === today ? 'bg-primary text-primary-foreground' : inMonth ? 'text-foreground' : 'text-muted-foreground/60')}>
                  {d.getDate()}
                </span>
                <div className="mt-1 flex flex-col gap-1">
                  {list.slice(0, 3).map((c) => (
                    <button key={c.id} onClick={() => onOpen(c.id)} className={cn('truncate rounded-[4px] px-1.5 py-0.5 text-left text-[11.5px] transition-colors', c.status === 'scheduled' ? 'bg-accent text-accent-foreground hover:bg-accent/70' : 'bg-muted text-foreground hover:bg-muted/70')}>
                      {new Date(c.sent_at ?? c.scheduled_at!).toLocaleTimeString('en-US', { timeZone: c.timezone || 'America/New_York', hour: 'numeric', minute: '2-digit' })} {c.name}
                    </button>
                  ))}
                  {list.length > 3 && <span className="px-1.5 text-[11px] text-muted-foreground">+{list.length - 3} more</span>}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Times are shown in each campaign’s own time zone.</p>
    </section>
  )
}

/** Results sheet for one campaign: delivery funnel, replies, clicks per link, the message as sent. */
function CampaignReport({ id, aud, onClose, reload }: { id: string | null; aud: Audiences | null; onClose: () => void; reload: () => void }) {
  const [c, setC] = useState<Campaign | null>(null)
  useEffect(() => {
    setC(null)
    if (id) smsApi<Campaign>(`campaigns/${id}`).then(setC).catch(() => {})
  }, [id])
  useSmsEvents((e) => {
    if (id && ['campaign', 'message'].includes(e.type)) smsApi<Campaign>(`campaigns/${id}`).then(setC).catch(() => {})
  })
  const s = c?.stats
  const done = c && ['sent', 'dry_run', 'sending'].includes(c.status)
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border">
          <SheetTitle className="pr-8 text-base">{c?.name ?? 'Campaign'}</SheetTitle>
          {c && <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><StatusPill status={c.status} recurring={!!c.recurrence} />{done && c.sent_at ? `Sent ${whenLabel(c.sent_at, c.timezone)}` : c.scheduled_at ? `Sends ${whenLabel(c.scheduled_at, c.timezone)}` : 'Not scheduled'}</div>}
        </SheetHeader>
        {!c ? (
          <div className="flex flex-col gap-3 p-4"><Skeleton className="h-16" /><Skeleton className="h-40" /></div>
        ) : (
          <div className="flex flex-col gap-6 overflow-y-auto p-4">
            {done && s && (
              <dl className="grid grid-cols-3 gap-y-4 border-b border-border pb-5">
                {[
                  ['Sent', fmt(s.sent)], ['Delivered', pct(s.delivered, s.sent)], ['Failed', fmt(s.failed + s.not_sent)],
                  ['Replies', fmt(s.replies)], ['Clicked', fmt(s.unique_clicks)], ['Opt-outs', fmt(s.opt_outs)],
                ].map(([l, v]) => (
                  <div key={l}><dd className="text-2xl leading-none font-light tracking-[-0.02em] tabular-nums">{v}</dd><dt className="mt-1 text-xs text-muted-foreground">{l}</dt></div>
                ))}
              </dl>
            )}
            <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2.5 text-[13px]">
              <dt className="text-muted-foreground">From</dt><dd>{formatPhone(c.from) || '–'}</dd>
              <dt className="text-muted-foreground">To</dt><dd>{audienceLabel(c.audience, aud)} <span className="text-muted-foreground">· {fmt(done ? s!.recipients : s!.audience_size)} people{s!.excluded_opted_out ? `, ${s!.excluded_opted_out} opted out (skipped)` : ''}</span></dd>
              <dt className="text-muted-foreground">Size</dt><dd>{s!.mms ? 'MMS (picture message)' : `${s!.segments_per_message} segment${s!.segments_per_message === 1 ? '' : 's'} per text`} · ~{fmt(s!.estimated_segments)} total</dd>
              {c.recurrence && <><dt className="text-muted-foreground">Repeats</dt><dd>Every {c.recurrence.every > 1 ? `${c.recurrence.every} ` : ''}{({ daily: 'day', weekly: 'week', monthly: 'month' } as Record<string, string>)[c.recurrence.freq]}{c.recurrence.every > 1 ? 's' : ''}{c.recurrence.until ? ` until ${whenLabel(c.recurrence.until, c.timezone)}` : ''}</dd></>}
            </dl>
            <div>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">Message</h3>
              <div className="rounded-panel border border-border bg-muted/40 p-3 text-[13px] whitespace-pre-wrap">
                {c.media?.length > 0 && <p className="mb-2 text-xs text-muted-foreground">{c.media.length} image{c.media.length > 1 ? 's' : ''} attached</p>}
                {c.body}{c.footer ? `\n${c.footer}` : ''}
              </div>
            </div>
            {!!c.links?.length && (
              <div>
                <h3 className="mb-2 text-xs font-medium text-muted-foreground">Links</h3>
                <ul className="divide-y divide-border rounded-panel border border-border text-[13px]">
                  {c.links.map((l) => (
                    <li key={l.code} className="flex items-center gap-3 px-3 py-2.5">
                      <span className="min-w-0 flex-1 truncate">{l.url}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{fmt(l.unique)} people · {fmt(l.clicks)} clicks</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex gap-2 border-t border-border pt-4">
              {['draft', 'scheduled'].includes(c.status) && <Link href={`/app/agent-lab/sms/new?id=${c.id}`} className={buttonVariants({ size: 'sm' })}><Pencil className="size-4" /> Edit</Link>}
              <DuplicateButton id={c.id} />
              {['draft', 'scheduled'].includes(c.status) && (
                <Button size="sm" variant="ghost" className="text-destructive" onClick={async () => { await smsApi(`campaigns/${c.id}/cancel`, { method: 'POST', body: {} }); reload(); onClose() }}>
                  <X className="size-4" /> {c.status === 'scheduled' ? 'Cancel send' : 'Discard'}
                </Button>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

function DuplicateButton({ id }: { id: string }) {
  const router = useRouter()
  return (
    <Button size="sm" variant="outline" onClick={async () => { const d = await smsApi<Campaign>(`campaigns/${id}/duplicate`, { method: 'POST', body: {} }); router.push(`/app/agent-lab/sms/new?id=${d.id}`) }}>
      <Copy className="size-4" /> Duplicate
    </Button>
  )
}

function AudiencesTab({ aud, reload }: { aud: Audiences | null; reload: () => void }) {
  const [newList, setNewList] = useState(false)
  const [importTo, setImportTo] = useState<string | null>(null)
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section className="flex flex-col gap-3" aria-label="Lists">
        <div className="flex items-end justify-between gap-2">
          <div>
            <h2 className="text-section-title font-semibold">Lists</h2>
            <p className="text-xs text-muted-foreground">Fixed groups you add people to, by hand or from a spreadsheet.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setNewList(true)}><Plus className="size-4" /> New list</Button>
        </div>
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {!aud && <li className="p-3"><Skeleton className="h-10" /></li>}
          {aud?.items.map((l) => (
            <li key={l.id} className="flex items-center gap-3 px-4 py-3">
              <span className="grid size-8 place-items-center rounded-md bg-accent text-accent-foreground"><Users className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{l.name}</p>
                <p className="truncate text-xs text-muted-foreground">{fmt(l.contacts)} people{l.opted_out ? ` · ${l.opted_out} opted out` : ''}{l.description ? ` · ${l.description}` : ''}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setImportTo(l.id)}>Add people</Button>
            </li>
          ))}
          {aud && aud.items.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No lists yet.</li>}
        </ul>
      </section>
      <section className="flex flex-col gap-3" aria-label="Segments">
        <div className="flex items-end justify-between gap-2">
          <div>
            <h2 className="text-section-title font-semibold">Segments</h2>
            <p className="text-xs text-muted-foreground">Saved filters on your contacts. They update by themselves.</p>
          </div>
          <SegmentDialogButton onDone={reload} />
        </div>
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {aud?.segments.map((g) => (
            <li key={g.id} className="flex items-center gap-3 px-4 py-3">
              <span className="grid size-8 place-items-center rounded-md bg-accent text-accent-foreground"><ListChecks className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{g.name}</p>
                <p className="truncate text-xs text-muted-foreground">{fmt(g.contacts)} people now · {describeFilter(g.filter)}</p>
              </div>
            </li>
          ))}
          {aud && aud.segments.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No segments yet.</li>}
        </ul>
        <h3 className="mt-3 text-section-title font-semibold">Keyword groups</h3>
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {aud?.keywords.map((k) => (
            <li key={k.keyword} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <Hash className="size-4 text-muted-foreground" /> <span className="font-medium">{k.keyword}</span>
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">{fmt(k.contacts)} people texted it</span>
            </li>
          ))}
          {aud && aud.keywords.length === 0 && <li className="px-4 py-4 text-center text-sm text-muted-foreground">People who text one of your keywords show up here.</li>}
        </ul>
      </section>
      <NewListDialog open={newList} onOpenChange={setNewList} onDone={(id) => { setNewList(false); reload(); setImportTo(id) }} />
      <ImportDialog listId={importTo} onClose={() => setImportTo(null)} onDone={reload} />
    </div>
  )
}

export function describeFilter(f: Record<string, any>): string {
  const p: string[] = []
  if (f.tags_any?.length) p.push(`tag ${f.tags_any.join(' or ')}`)
  if (f.sources?.length) p.push(`source ${f.sources.join(' or ')}`)
  if (f.opted_in) p.push('subscribed')
  if (f.texted_within_days) p.push(`texted in last ${f.texted_within_days} days`)
  if (f.not_texted_days) p.push(`not texted in ${f.not_texted_days} days`)
  return p.join(', ') || 'everyone'
}

function NewListDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: (id: string) => void }) {
  const [name, setName] = useState('')
  const [err, setErr] = useState<string | null>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>New list</DialogTitle></DialogHeader>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Spring promo" className="h-9 rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15" />
        {err && <p className="text-sm text-destructive">{err}</p>}
        <DialogFooter>
          <Button disabled={!name.trim()} onClick={async () => { try { const l = await smsApi<{ id: string }>('lists', { body: { name } }); setName(''); onDone(l.id) } catch (e) { setErr((e as Error).message) } }}>Create list</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ImportDialog({ listId, onClose, onDone }: { listId: string | null; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('')
  const [res, setRes] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const rows = text.split(/\r?\n/).map((l) => l.split(/[,\t]/).map((x) => x.trim())).filter((r) => /\d{7,}/.test((r[0] ?? '').replace(/\D/g, ''))).map((r) => ({ phone: r[0], name: r[1] || null }))
  return (
    <Dialog open={!!listId} onOpenChange={(o) => { if (!o) { onClose(); setRes(null); setText('') } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Add people</DialogTitle></DialogHeader>
        <p className="text-[13px] text-muted-foreground">Paste one person per line: phone number, then name (optional). A spreadsheet column copy works. People who opted out stay on the list but are never texted.</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} placeholder={'(555) 010-1234, Maria Lopez\n555-010-9876'} className="rounded-md border border-border bg-background p-3 font-mono text-[12.5px] outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15" />
        <label className="text-[13px] text-muted-foreground">
          or a CSV file{' '}
          <input type="file" accept=".csv,text/csv,text/plain" className="text-xs" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()) }} />
        </label>
        {res && <p className="text-sm text-success">{res}</p>}
        <DialogFooter>
          <Button disabled={!rows.length || busy} onClick={async () => {
            setBusy(true)
            try {
              const r = await smsApi<{ added: number; invalid: number; created: number }>(`lists/${listId}/members`, { body: { rows } })
              setRes(`Added ${r.added} (${r.created} new contacts${r.invalid ? `, ${r.invalid} numbers not valid` : ''}).`)
              setText('')
              onDone()
            } finally { setBusy(false) }
          }}>
            {busy && <Loader2 className="size-4 animate-spin" />} Add {rows.length || ''} {rows.length === 1 ? 'person' : 'people'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** New segment (saved filter on the shared contacts). Contacts will own this editor once the CRM page ships; same API. */
export function SegmentDialogButton({ onDone, variant = 'outline' }: { onDone: (id: string) => void; variant?: 'outline' | 'ghost' }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [tags, setTags] = useState('')
  const [optedIn, setOptedIn] = useState(true)
  const [within, setWithin] = useState('')
  const [notWithin, setNotWithin] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const filter = {
    ...(tags.trim() ? { tags_any: tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean) } : {}),
    ...(optedIn ? { opted_in: true } : {}),
    ...(within ? { texted_within_days: +within } : {}),
    ...(notWithin ? { not_texted_days: +notWithin } : {}),
  }
  const field = 'h-9 w-full rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15'
  return (
    <>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)} data-testid="new-segment"><Plus className="size-4" /> New segment</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>New segment</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-3 text-[13px]">
            <label className="flex flex-col gap-1">Name<input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Customers not texted in 60 days" /></label>
            <label className="flex flex-col gap-1">Has any of these tags<input className={field} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="customer, vip" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">Texted in the last (days)<input type="number" min={1} className={field} value={within} onChange={(e) => setWithin(e.target.value)} /></label>
              <label className="flex flex-col gap-1">Not texted in (days)<input type="number" min={1} className={field} value={notWithin} onChange={(e) => setNotWithin(e.target.value)} /></label>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={optedIn} onChange={(e) => setOptedIn(e.target.checked)} className="size-4 accent-primary" /> Only people who can receive texts</label>
            <p className="text-xs text-muted-foreground">Matches: {describeFilter(filter)}. Custom fields arrive with Contacts.</p>
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <DialogFooter>
            <Button disabled={!name.trim()} onClick={async () => {
              try { const g = await smsApi<{ id: string }>('segments', { body: { name, filter } }); setOpen(false); setName(''); onDone(g.id) } catch (e) { setErr((e as Error).message) }
            }}>Save segment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function TemplatesTab() {
  const [items, setItems] = useState<{ id: string; name: string; body: string; created_by: string }[] | null>(null)
  const [name, setName] = useState('')
  const [body, setBody] = useState('')
  const load = () => smsApi<{ items: any[] }>('templates').then((r) => setItems(r.items)).catch(() => setItems([]))
  useEffect(() => { load() }, [])
  const field = 'h-9 rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15'
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <ul className="divide-y divide-border self-start rounded-card border border-border bg-card">
        {!items && <li className="p-3"><Skeleton className="h-12" /></li>}
        {items?.map((t) => (
          <li key={t.id} className="group flex items-start gap-3 px-4 py-3">
            <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{t.name}</p>
              <p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">{t.body}</p>
            </div>
            <Link href={`/app/agent-lab/sms/new?template=${t.id}`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Use</Link>
            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${t.name}`} onClick={async () => { await smsApi(`templates/${t.id}`, { method: 'DELETE' }); load() }}><Trash2 className="size-4" /></Button>
          </li>
        ))}
        {items && items.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Save texts you send often. They show up in the composer and the inbox.</li>}
      </ul>
      <form className="flex flex-col gap-2 self-start" onSubmit={async (e) => { e.preventDefault(); await smsApi('templates', { body: { name, body } }); setName(''); setBody(''); load() }}>
        <h2 className="text-section-title font-semibold">New template</h2>
        <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Template name" />
        <textarea className={cn(field, 'h-auto py-2')} rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Hi {{first_name|there}}, …" aria-label="Template text" />
        <Button type="submit" disabled={!name.trim() || !body.trim()} className="self-start">Save template</Button>
      </form>
    </div>
  )
}

function KeywordsTab() {
  const [items, setItems] = useState<{ id: string; keyword: string; action: string; reply: string | null; system: boolean }[] | null>(null)
  const [kw, setKw] = useState('')
  const [reply, setReply] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const load = () => smsApi<{ items: any[] }>('keywords').then((r) => setItems(r.items)).catch(() => setItems([]))
  useEffect(() => { load() }, [])
  const field = 'h-9 rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15'
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <ul className="divide-y divide-border self-start rounded-card border border-border bg-card">
        {items?.map((k) => (
          <li key={k.id} className="flex items-start gap-3 px-4 py-3">
            <span className="mt-0.5 rounded-[4px] bg-muted px-1.5 py-0.5 font-mono text-xs font-medium">{k.keyword}</span>
            <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">{k.system ? ({ stop: 'Opts the person out (handled by the carrier and recorded here).', start: 'Opts the person back in.', info: 'Sends your help message.' } as Record<string, string>)[k.action] ?? k.action : k.reply}</p>
            {k.system ? <span className="text-xs text-muted-foreground">Required</span> : (
              <Button variant="ghost" size="icon-sm" aria-label={`Delete ${k.keyword}`} onClick={async () => { await smsApi(`keywords/${k.id}`, { method: 'DELETE' }); load() }}><Trash2 className="size-4" /></Button>
            )}
          </li>
        ))}
      </ul>
      <form className="flex flex-col gap-2 self-start" onSubmit={async (e) => { e.preventDefault(); try { await smsApi('keywords', { body: { keyword: kw, reply } }); setKw(''); setReply(''); setErr(null); load() } catch (x) { setErr((x as Error).message) } }}>
        <h2 className="text-section-title font-semibold">New keyword</h2>
        <p className="text-xs text-muted-foreground">When someone texts this word, they get the reply and join the keyword group, which you can send campaigns to.</p>
        <input className={cn(field, 'uppercase')} value={kw} onChange={(e) => setKw(e.target.value)} placeholder="JOIN" aria-label="Keyword" />
        <textarea className={cn(field, 'h-auto py-2')} rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Thanks for joining! …" aria-label="Auto reply" />
        {err && <p className="text-sm text-destructive">{err}</p>}
        <Button type="submit" disabled={!kw.trim() || !reply.trim()} className="self-start">Add keyword</Button>
      </form>
    </div>
  )
}
