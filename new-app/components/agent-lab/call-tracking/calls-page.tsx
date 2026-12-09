'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Bot, Download, History, Mic, PhoneIncoming, PhoneOutgoing, Search, Target, Voicemail } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/app/page-primitives'
import { cn } from '@/lib/utils'
import { ct, useCt, useCtLive } from '@/lib/calltrack/client'
import type { CallList, CallRow, Source, Tag } from '@/lib/calltrack/types'
import { STATUS_LABEL, callTitle, csvCell, dur, phoneFmt, relTime, whenFull } from '@/lib/calltrack/format'
import { fromUnix, gbUrl, type Call, type CallsDoc } from '@/components/agent-lab/ops/gb14'
import { CallSheet } from './call-sheet'
import { CallerTimelineSheet } from './caller-timeline'
import { CtFrame } from './ct-frame'
import { ChannelChip, Chip, ErrorLine, Loading, Segmented, inputCls, statusTone } from './ct-ui'

type Origin = 'all' | 'tracked' | 'receptionist' | 'agent'
const PAGE = 100

function ymd(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
}

function digits(s: string | null | undefined): string {
  if (!s) return ''
  let out = ''
  for (const ch of s) if (ch >= '0' && ch <= '9') out += ch
  return out
}

function isPhoneLike(s: string | null | undefined): boolean {
  if (!s) return false
  const t = s.startsWith('+') ? s.slice(1) : s
  return t.length >= 7 && [...t].every((ch) => ch >= '0' && ch <= '9')
}

// Agent calls that never connected: the plan was refused, the run was a dry run, the
// dial failed, nobody answered, or the line was busy. Exact statuses, from the calls
// the agent actually records — not a pattern over the text.
const MISSED_AGENT = new Set(['failed', 'no_answer', 'no-answer', 'no answer', 'busy', 'refused', 'dry_run'])

function toAgentRow(c: Call): CallRow {
  const iso = fromUnix(c.at) ?? new Date().toISOString()
  const ended = fromUnix(c.ended_at)
  const st = (c.status ?? '').toLowerCase()
  return {
    id: c.id, origin: 'agent', started_at: iso, ended_at: ended, duration_s: c.duration_s ?? null,
    caller: c.to ?? c.who ?? null, contact_name: c.who && !isPhoneLike(c.who) ? c.who : null,
    status: MISSED_AGENT.has(st) ? 'missed' : st === 'in_progress' || st === 'ringing' ? st : 'answered',
    outcome: c.outcome ?? c.status ?? undefined, summary: c.summary ?? c.goal ?? null, source_label: c.agent_name ? `Agent call · ${c.agent_name}` : 'Agent call', tags: [],
  }
}

function LeadCell({ c }: { c: CallRow }) {
  if (c.origin === 'agent') return <span className="text-muted-foreground">–</span>
  if (c.qualified === true) return <Chip tone="success">Qualified{c.lead_band ? ` · ${c.lead_band}` : ''}</Chip>
  if (c.qualified === false) return <Chip>{(c.tags ?? []).includes('Spam') ? 'Spam' : 'Not a lead'}</Chip>
  if (c.lead_band) return <Chip>{c.lead_band}{c.lead_score != null ? ` · ${c.lead_score}` : ''}</Chip>
  // Unscored is a state, never a 0: receptionist calls the model could not score
  // (no caller speech) and calls not scored yet both read UNSCORED with the reason.
  if (c.origin === 'receptionist') return <Chip title={c.unscored_reason ?? undefined}>UNSCORED</Chip>
  return <span className="text-muted-foreground">–</span>
}

function SourceCell({ c }: { c: CallRow }) {
  if (c.origin === 'receptionist') return <span className="inline-flex items-center gap-1.5 text-sm"><Bot className="size-3.5 text-muted-foreground" />AI receptionist{c.source_label && c.source_label !== 'AI receptionist' ? ` · ${c.source_label}` : ''}</span>
  if (c.origin === 'agent') return <span className="inline-flex items-center gap-1.5 text-sm"><PhoneOutgoing className="size-3.5 text-muted-foreground" />{c.source_label}</span>
  return (
    <div className="min-w-0">
      <ChannelChip channel={c.channel} label={c.source_label} />
      {(c.campaign || c.keyword) && <p className="truncate text-xs text-muted-foreground">{[c.campaign, c.keyword].filter(Boolean).join(' · ')}</p>}
    </div>
  )
}

function Row({ c, active, onOpen, onShowCaller }: { c: CallRow; active: boolean; onOpen: () => void; onShowCaller: () => void }) {
  const conv = c.conversions?.some((x) => x.status === 'uploaded')
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      aria-label={`Open call from ${callTitle(c)}`}
      data-call-row={c.id}
      className={cn(
        'grid w-full cursor-pointer items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none',
        'grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[7rem_minmax(0,1.1fr)_minmax(0,1.2fr)_4rem_6.5rem_8.5rem_3.5rem]',
        active && 'bg-primary/5',
      )}
    >
      <span className="order-3 col-span-2 text-xs text-muted-foreground md:order-none md:col-span-1" title={whenFull(c.started_at)}>{relTime(c.started_at)}</span>
      <span className="order-1 min-w-0 md:order-none">
        <span className="flex items-center gap-2">
          {c.origin === 'agent' ? <PhoneOutgoing className="size-3.5 shrink-0 text-muted-foreground" /> : <PhoneIncoming className="size-3.5 shrink-0 text-muted-foreground" />}
          <span className="truncate text-sm font-medium">{callTitle(c)}</span>
          {c.first_time_caller && <Chip tone="primary" className="max-sm:hidden">First call</Chip>}
        </span>
        {c.contact_name && <span className="ml-5.5 block truncate text-xs text-muted-foreground">{phoneFmt(c.caller)}</span>}
      </span>
      <span className="order-4 col-span-2 min-w-0 md:order-none md:col-span-1"><SourceCell c={c} /></span>
      <span className="hidden text-sm text-muted-foreground tabular md:block">{dur(c.duration_s)}</span>
      <span className="order-2 justify-self-end md:order-none md:justify-self-start">
        <Chip tone={statusTone(c.status)}>{c.origin !== 'tracked' && c.outcome ? c.outcome : STATUS_LABEL[c.status] ?? c.status}</Chip>
      </span>
      <span className="hidden md:block"><LeadCell c={c} /></span>
      <span className="hidden items-center justify-end gap-1.5 text-muted-foreground md:flex">
        {c.voicemail && <Voicemail className="size-3.5" aria-label="Voicemail" />}
        {c.has_recording && <Mic className="size-3.5" aria-label="Recording" />}
        {conv && <Target className="size-3.5 text-success" aria-label="Sent to ads" />}
        {c.caller && (
          <button
            type="button"
            aria-label={`See everything from ${callTitle(c)}`}
            title="See everything from this caller"
            onClick={(e) => {
              e.stopPropagation()
              onShowCaller()
            }}
            className="grid size-8 place-items-center rounded-md transition-colors hover:bg-muted hover:text-foreground"
          >
            <History className="size-4" />
          </button>
        )}
      </span>
    </div>
  )
}

export function CallsPage() {
  const router = useRouter()
  const path = usePathname()
  const sp = useSearchParams()
  const openId = sp.get('call')
  const [origin, setOrigin] = useState<Origin>('all')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState(sp.get('status') ?? '')
  const [source, setSource] = useState('')
  const [qual, setQual] = useState('')
  const [spam, setSpam] = useState(false)
  const [first, setFirst] = useState(false)
  const [tag, setTag] = useState('')
  const [days, setDays] = useState('30')
  const [limit, setLimit] = useState(PAGE)
  const [agent, setAgent] = useState<Call[]>([])
  const [agentErr, setAgentErr] = useState<string | null>(null)
  const [callerRow, setCallerRow] = useState<CallRow | null>(null)

  const query = useMemo(() => {
    const p = new URLSearchParams()
    p.set('origin', origin === 'agent' ? 'tracked' : origin)
    p.set('limit', String(limit))
    if (days !== 'all') {
      p.set('from', ymd(new Date(Date.now() - (Number(days) - 1) * 86400000)))
      p.set('to', ymd(new Date()))
    } else p.set('from', '2020-01-01')
    if (q.trim()) p.set('q', q.trim())
    if (status) p.set('status', status)
    if (source) p.set('source', source)
    if (qual) p.set('qualified', qual)
    if (spam) p.set('spam', '1')
    if (first) p.set('first_time', '1')
    if (tag) p.set('tag', tag)
    return p.toString()
  }, [origin, limit, days, q, status, source, qual, spam, first, tag])
  const list = useCt<CallList>(origin === 'agent' ? null : `calls?${query}`, ['call'])
  // CT-25: status chips with counts. Each count is the service's own total for the current filters with that chip's
  // status/lead filter in place of the user's (limit=1, only the total is read), so counts cover every page, not just
  // the rows loaded. Agent calls (loaded in full below) are counted on the page.
  const chipQuery = useCallback((st: string, ql: string) => {
    const p = new URLSearchParams(query)
    p.delete('status')
    p.delete('qualified')
    p.set('limit', '1')
    if (st) p.set('status', st)
    if (ql) p.set('qualified', ql)
    return origin === 'agent' ? null : `calls?${p.toString()}`
  }, [query, origin])
  const cAll = useCt<CallList>(chipQuery('', ''), ['call'])
  const cAnswered = useCt<CallList>(chipQuery('answered', ''), ['call'])
  const cMissed = useCt<CallList>(chipQuery('missed', ''), ['call'])
  const cQualified = useCt<CallList>(chipQuery('', 'yes'), ['call'])
  const sources = useCt<{ items: Source[] }>('sources', ['source'])
  const tags = useCt<{ items: Tag[] }>('tags', ['settings'])

  const loadAgent = useCallback(() => {
    void fetch(gbUrl('calls?kind=outbound&limit=200'), { cache: 'no-store' })
      .then(async (r) => ((await r.json().catch(() => ({}))) as CallsDoc))
      .then((d) => {
        setAgent((d.items ?? []).filter((c) => (c.kind ?? '').toLowerCase().startsWith('out')))
        setAgentErr(null)
      })
      .catch(() => setAgentErr('Agent calls could not be loaded'))
  }, [])
  useEffect(() => {
    if (origin === 'all' || origin === 'agent') loadAgent()
  }, [origin, loadAgent])
  useCtLive((t) => {
    if (t === 'call' && (origin === 'all' || origin === 'agent')) loadAgent()
  })

  const filtersOn = !!(q || status || source || qual || spam || first || tag)
  // Agent rows go through the same filters as every other row, on their own fields.
  // First-time here means the agent has never reached this recipient before: a refused
  // plan or a dry run never reached anyone, so it never makes the next call a repeat.
  const outgoingAny = useMemo(() => {
    if (origin !== 'all' && origin !== 'agent') return []
    const needle = q.trim().toLowerCase()
    const nd = digits(needle)
    const rows = agent.map(toAgentRow)
    const reached = new Set<string>()
    for (const r of [...rows].sort((a, b) => a.started_at.localeCompare(b.started_at))) {
      const key = digits(r.caller) || (r.contact_name ?? '')
      r.first_time_caller = key ? !reached.has(key) : true
      if (r.status === 'answered' && key) reached.add(key)
    }
    return rows.filter((r) => {
      if (source && r.source_label !== source) return false
      if (spam) return false
      if (first && !r.first_time_caller) return false
      if (tag) return false
      if (days !== 'all' && Date.now() - new Date(r.started_at).getTime() > Number(days) * 86400000) return false
      if (needle) {
        const hay = `${r.caller ?? ''} ${r.contact_name ?? ''} ${r.summary ?? ''}`.toLowerCase()
        if (!hay.includes(needle) && !(nd && (digits(r.caller).includes(nd) || hay.includes(nd)))) return false
      }
      return true
    })
  }, [origin, agent, q, source, spam, first, tag, days])
  // Status and lead filters on top (agent calls are never scored as leads, so a lead filter leaves none).
  const outgoing = useMemo(
    () => outgoingAny.filter((r) => !(status && r.status !== status) && !(qual === 'yes' || qual === 'no')),
    [outgoingAny, status, qual],
  )
  const chips = [
    { key: 'all', label: 'All', st: '', ql: '', n: (cAll.data?.total ?? 0) + outgoingAny.length, ready: origin === 'agent' || !!cAll.data },
    { key: 'answered', label: 'Answered', st: 'answered', ql: '', n: (cAnswered.data?.total ?? 0) + outgoingAny.filter((r) => r.status === 'answered').length, ready: origin === 'agent' || !!cAnswered.data },
    { key: 'missed', label: 'Missed', st: 'missed', ql: '', n: (cMissed.data?.total ?? 0) + outgoingAny.filter((r) => r.status === 'missed').length, ready: origin === 'agent' || !!cMissed.data },
    { key: 'qualified', label: 'Qualified', st: '', ql: 'yes', n: cQualified.data?.total ?? 0, ready: origin === 'agent' || !!cQualified.data },
  ]
  const rows = useMemo(() => {
    const base = origin === 'agent' ? [] : list.data?.items ?? []
    return [...base, ...outgoing].sort((a, b) => b.started_at.localeCompare(a.started_at))
  }, [origin, list.data, outgoing])
  const agentSources = useMemo(() => [...new Set(agent.map((c) => (c.agent_name ? `Agent call · ${c.agent_name}` : 'Agent call')))], [agent])

  const current = rows.find((r) => r.id === openId) ?? null
  const [fallback, setFallback] = useState<CallRow | null>(null)
  useEffect(() => {
    // deep link to a call that is not in the current page of results
    if (!openId || current) return setFallback(null)
    let off = false
    void ct<CallRow>(`calls/${openId}`).then((d) => !off && setFallback({ ...d, origin: d.origin ?? 'tracked' })).catch(() => !off && setFallback(null))
    return () => {
      off = true
    }
  }, [openId, current])
  const shown = current ?? (openId ? fallback : null)

  const setOpen = useCallback(
    (id: string | null) => {
      const p = new URLSearchParams(sp.toString())
      if (id) p.set('call', id)
      else p.delete('call')
      router.replace(`${path}${p.toString() ? `?${p}` : ''}`, { scroll: false })
    },
    [router, path, sp],
  )

  // j / k to move, Enter to open
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, select, [role=dialog]') || e.metaKey || e.ctrlKey) return
      if (e.key !== 'j' && e.key !== 'k') return
      const btns = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('[data-call-row]') ?? [])
      if (!btns.length) return
      const i = btns.findIndex((b) => b === document.activeElement)
      btns[Math.min(btns.length - 1, Math.max(0, i + (e.key === 'j' ? 1 : -1)))]?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function exportCsv() {
    const head = ['Time', 'Caller', 'Name', 'Source', 'Campaign', 'Keyword', 'Duration (s)', 'Status', 'Qualified', 'Tags', 'Value', 'Quoted', 'Paid']
    const lines = rows.map((r) => [r.started_at, r.caller, r.contact_name, r.source_label, r.campaign, r.keyword, r.duration_s, r.status, r.qualified, (r.tags ?? []).join('|'), r.value_cents != null ? r.value_cents / 100 : '', r.estimate_value_cents != null ? r.estimate_value_cents / 100 : '', r.paid_value_cents != null ? r.paid_value_cents / 100 : ''].map(csvCell).join(','))
    const blob = new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `calls-${ymd(new Date())}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
    toast.success(`Exported ${rows.length} call${rows.length === 1 ? '' : 's'} to CSV`)
  }

  const total = list.data?.total ?? 0
  // The footer counts what the list actually shows: the server total plus the agent
  // calls merged in on this page. The Show more button still compares the server page
  // against the server total, which is what it pages through.
  const shownTotal = total + (origin === 'agent' ? 0 : outgoing.length)
  const loading = list.loading && !list.data && origin !== 'agent'
  return (
    <CtFrame
      title="Calls"
      subtitle="Every call to your tracking numbers, your AI receptionist, and your agent, with where it came from."
      actions={<Button variant="outline" onClick={exportCsv} disabled={!rows.length}><Download className="size-4" />Export</Button>}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1 md:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, number or summary" aria-label="Search calls" className={cn(inputCls, 'pl-9')} />
          </div>
          <Segmented<Origin>
            label="Call type"
            value={origin}
            onChange={(v) => { setOrigin(v); setLimit(PAGE) }}
            options={[{ value: 'all', label: 'All' }, { value: 'tracked', label: 'Tracked' }, { value: 'receptionist', label: 'Receptionist' }, { value: 'agent', label: 'Agent' }]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Call status" data-testid="call-status-chips">
          {chips.map((c) => {
            const on = status === c.st && qual === c.ql
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={on}
                onClick={() => { setStatus(c.st); setQual(c.ql); setLimit(PAGE) }}
                className={cn('inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition', on ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground')}
              >
                {c.label}
                <span className="tabular-nums">{c.ready ? c.n : '…'}</span>
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Date range" value={days} onChange={(e) => setDays(e.target.value)} className={cn(inputCls, 'w-auto min-w-36')}>
            <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last year</option><option value="all">All time</option>
          </select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={cn(inputCls, 'w-auto min-w-32')}>
            <option value="">Any status</option><option value="answered">Answered</option><option value="missed">Missed</option><option value="voicemail">Voicemail</option>
          </select>
          <select aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)} className={cn(inputCls, 'w-auto min-w-36')}>
            <option value="">Any source</option>
            {(sources.data?.items ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="AI receptionist">AI receptionist</option>
            {agentSources.map((label) => <option key={label} value={label}>{label}</option>)}
          </select>
          <select aria-label="Lead" value={qual} onChange={(e) => setQual(e.target.value)} className={cn(inputCls, 'w-auto min-w-32')}>
            <option value="">Any lead</option><option value="yes">Qualified</option><option value="no">Not a lead</option><option value="unscored">Not scored</option>
          </select>
          <select aria-label="Tag" value={tag} onChange={(e) => setTag(e.target.value)} className={cn(inputCls, 'w-auto min-w-28')}>
            <option value="">Any tag</option>
            {(tags.data?.items ?? []).map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
          </select>
          <button
            type="button"
            aria-pressed={first}
            onClick={() => setFirst(!first)}
            className={cn('h-11 rounded-[var(--radius-control)] border px-3 text-sm font-medium transition-colors md:h-11', first ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted')}
          >
            First-time callers
          </button>
          <button
            type="button"
            aria-pressed={spam}
            onClick={() => setSpam(!spam)}
            className={cn('h-11 rounded-[var(--radius-control)] border px-3 text-sm font-medium transition-colors md:h-11', spam ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted')}
          >
            Spam only
          </button>
          {filtersOn && (
            <button type="button" className="h-11 px-2 text-sm text-primary" onClick={() => { setQ(''); setStatus(''); setSource(''); setQual(''); setSpam(false); setFirst(false); setTag('') }}>Clear filters</button>
          )}
        </div>

        <ErrorLine error={list.error ?? agentErr} />
        {loading ? (
          <Loading rows={8} />
        ) : rows.length === 0 ? (
          <div className="rounded-card border border-border bg-card">
            <EmptyState
              icon={PhoneIncoming}
              title={filtersOn ? 'No calls match these filters' : 'No calls yet'}
              description={filtersOn ? 'Try a wider date range or clear a filter.' : 'Calls to your tracking numbers, your AI receptionist and your agent show up here as they happen.'}
            />
          </div>
        ) : (
          <div ref={listRef} className="overflow-hidden rounded-card border border-border bg-card">
            <div className="hidden grid-cols-[7rem_minmax(0,1.1fr)_minmax(0,1.2fr)_4rem_6.5rem_8.5rem_3.5rem] gap-x-4 border-b border-border px-4 py-2.5 text-xs font-medium text-muted-foreground md:grid">
              <span>When</span><span>Caller</span><span>Source</span><span>Length</span><span>Status</span><span>Lead</span><span />
            </div>
            <div className="divide-y divide-border/70">
              {rows.map((c) => <Row key={c.id} c={c} active={c.id === openId} onOpen={() => setOpen(c.id)} onShowCaller={() => setCallerRow(c)} />)}
            </div>
            <div className="flex items-center justify-between border-t border-border/70 px-4 py-3 text-xs text-muted-foreground">
              <span>{rows.length} call{rows.length === 1 ? '' : 's'} shown{origin !== 'agent' && shownTotal > 0 ? ` of ${shownTotal}` : ''}</span>
              {origin !== 'agent' && (list.data?.items.length ?? 0) < total && (
                <Button variant="outline" size="sm" onClick={() => setLimit((l) => l + PAGE)}>Show more</Button>
              )}
            </div>
          </div>
        )}
      </div>
      <CallSheet row={shown} tags={tags.data?.items ?? []} onClose={() => setOpen(null)} onChanged={() => void list.reload()} onShowCaller={(r) => { setOpen(null); setCallerRow(r) }} />
      <CallerTimelineSheet row={callerRow} onClose={() => setCallerRow(null)} />
    </CtFrame>
  )
}

