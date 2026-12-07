'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import { CalendarCheck, ClipboardList, ExternalLink, MessageSquareText, PhoneIncoming, type LucideIcon } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { useCt } from '@/lib/calltrack/client'
import { useCrm } from '@/lib/customers/client'
import type { ContactDetail } from '@/lib/customers/types'
import type { CallerHistory, CallRow } from '@/lib/calltrack/types'
import { STATUS_LABEL, dur, phoneFmt, whenFull } from '@/lib/calltrack/format'
import { ChannelChip, Chip, ErrorLine, Loading } from './ct-ui'

type Entry = {
  id: string
  at: string
  kind: 'call' | 'text' | 'form' | 'booking'
  title: string
  body?: string | null
  meta?: string | null
  channel?: string | null
  sourceLabel?: string | null
  /** The source this entry counts as in the header stats — receptionist calls
   * count as "AI receptionist" even when no tracking source claimed them. */
  sourceName?: string | null
  chip?: string
}

const ICON: Record<Entry['kind'], LucideIcon> = { call: PhoneIncoming, text: MessageSquareText, form: ClipboardList, booking: CalendarCheck }

function EntryRow({ e, last }: { e: Entry; last: boolean }) {
  const Icon = ICON[e.kind]
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      <span className="relative flex w-7 shrink-0 justify-center">
        <span className="z-10 grid size-7 place-items-center rounded-full border border-border bg-card text-muted-foreground">
          <Icon className="size-3.5" aria-hidden />
        </span>
        {!last && <span className="absolute top-8 bottom-[-0.5rem] w-px bg-border" />}
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-sm font-medium">{e.title}</p>
          {e.channel || e.sourceLabel ? <ChannelChip channel={e.channel} label={e.sourceLabel} /> : null}
          {e.chip ? <Chip>{e.chip}</Chip> : null}
        </div>
        {e.body && <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{e.body}</p>}
        <p className="mt-1 text-xs text-muted-foreground">
          {whenFull(e.at)}
          {e.meta ? ` · ${e.meta}` : ''}
        </p>
      </div>
    </li>
  )
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-sm font-medium" title={typeof value === 'string' ? value : undefined}>{value}</p>
    </div>
  )
}

/** Everything one caller has done, in time order: tracked calls, AI-receptionist
 * calls and form leads from call tracking, texts and bookings from the contact's
 * CRM timeline — the same data the contact record renders. Opened from a call
 * row or the call sheet. */
export function CallerTimelineSheet({ row, onClose }: { row: CallRow | null; onClose: () => void }) {
  const phone = row?.caller ?? null
  const history = useCt<CallerHistory>(phone ? `callers/${encodeURIComponent(phone)}` : null, ['call', 'form'])
  const contactId = row?.contact_id ?? history.data?.contact?.id ?? history.data?.caller?.contact_id ?? null
  const crmDetail = useCrm<ContactDetail>(contactId ? `contacts/${contactId}` : null)

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = []
    for (const c of history.data?.calls ?? []) {
      out.push({
        id: `ct-call-${c.id}`, at: c.started_at, kind: 'call',
        title: c.source_label || 'Tracked call', body: c.summary,
        meta: `${STATUS_LABEL[c.status] ?? c.status}${c.duration_s ? ` · ${dur(c.duration_s)}` : ''}${c.qualified ? ' · Qualified' : ''}`,
        channel: c.channel, sourceLabel: c.source_label, sourceName: c.source_label,
      })
    }
    for (const f of history.data?.forms ?? []) {
      out.push({
        id: `ct-form-${f.id}`, at: f.created_at, kind: 'form',
        title: `Form — ${f.form_name || f.page || 'website form'}`, body: f.message,
        channel: f.channel, sourceLabel: f.source_label, sourceName: f.source_label,
      })
    }
    // AI-receptionist calls come from call tracking itself (the caller payload
    // merges the phone store). Two dedupes: a receptionist call that was a
    // tracked call forwarded to the AI line is already in the tracked list;
    // and the CRM timeline below carries the same receptionist calls when a
    // contact resolved — those copies are skipped in its loop.
    const trackedIds = new Set((history.data?.calls ?? []).map((c) => c.id))
    const rcptIds = new Set<string>()
    for (const r of history.data?.receptionist_calls ?? []) {
      rcptIds.add(r.id)
      if (r.tracked_call_id && trackedIds.has(r.tracked_call_id)) continue
      const attributed = r.source_label && r.source_label !== 'AI receptionist' ? r.source_label : null
      out.push({
        id: `rcpt-${r.id}`, at: r.started_at, kind: 'call',
        title: attributed ?? 'AI receptionist call', body: r.summary,
        meta: `${STATUS_LABEL[r.status] ?? r.status}${r.duration_s ? ` · ${dur(r.duration_s)}` : ''}${r.outcome ? ` · ${r.outcome}` : ''}${r.qualified ? ' · Qualified' : ''}`,
        channel: attributed ? r.channel : null, sourceLabel: attributed, chip: 'AI receptionist',
        sourceName: r.source_label || 'AI receptionist',
      })
    }
    for (const t of crmDetail.data?.timeline ?? []) {
      if (t.type === 'sms') {
        out.push({ id: `crm-${t.id}`, at: t.at, kind: 'text', title: t.title, body: t.body, chip: 'Text' })
      } else if (t.type === 'call') {
        if (rcptIds.has(t.id)) continue
        out.push({ id: `crm-${t.id}`, at: t.at, kind: 'call', title: t.title, body: t.body, meta: t.duration_s ? dur(t.duration_s) : null, chip: 'AI receptionist' })
      } else if (t.type === 'activity' && t.kind === 'appointment') {
        out.push({ id: `crm-${t.id}`, at: t.at, kind: 'booking', title: t.title, body: t.body, chip: 'Booking' })
      }
    }
    return out.sort((a, b) => b.at.localeCompare(a.at))
  }, [history.data, crmDetail.data])

  const attributed = useMemo(() => {
    const withSource = entries.filter((e) => e.sourceName)
    return {
      first: withSource.length ? withSource[withSource.length - 1].sourceName : null,
      latest: withSource.length ? withSource[0].sourceName : null,
    }
  }, [entries])

  const h = history.data
  // Header stats count everything the timeline shows: the callers row counts
  // tracked calls only, so the receptionist calls shown are added on top
  // (minus any already counted as their tracked call).
  const rcptCount = useMemo(() => {
    const trackedIds = new Set((h?.calls ?? []).map((c) => c.id))
    return (h?.receptionist_calls ?? []).filter((r) => !(r.tracked_call_id && trackedIds.has(r.tracked_call_id))).length
  }, [h])
  const totalCalls = (h?.caller?.calls ?? h?.calls.length ?? 0) + rcptCount
  const firstContact = [h?.caller?.first_call_at, entries.length ? entries[entries.length - 1].at : null]
    .filter((x): x is string => !!x).sort()[0] ?? null
  const name = row?.contact_name ?? h?.contact?.name ?? null

  return (
    <Sheet open={!!row} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-[560px]">
        {row && (
          <>
            <div className="px-5 pt-5 pb-4">
              <SheetTitle className="pr-8 text-lg font-semibold">{name || phoneFmt(phone)}</SheetTitle>
              <SheetDescription className="mt-1 text-sm text-muted-foreground tabular">
                {name ? `${phoneFmt(phone)} · ` : ''}Everything from this caller, in one place
              </SheetDescription>
              {contactId && (
                <Link href={`/app/agent-lab/contacts/${contactId}`} className="mt-3 inline-flex items-center gap-1.5 text-sm text-primary">
                  Open the full contact record <ExternalLink className="size-3.5" />
                </Link>
              )}
            </div>
            <div className="border-t border-border/70 px-5 py-4">
              <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                <Stat label="Total calls" value={totalCalls} />
                <Stat label="First contact" value={firstContact ? whenFull(firstContact) : '–'} />
                <Stat label="First source" value={attributed.first ?? '–'} />
                <Stat label="Latest source" value={attributed.latest ?? '–'} />
              </div>
            </div>
            <div className="border-t border-border/70 px-5 py-4">
              <ErrorLine error={history.error} />
              {history.loading && !h ? (
                <Loading rows={5} />
              ) : entries.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nothing else yet — this call is the first thing recorded for {phoneFmt(phone)}.
                </p>
              ) : (
                <ol>
                  {entries.map((e, i) => (
                    <EntryRow key={e.id} e={e} last={i === entries.length - 1} />
                  ))}
                </ol>
              )}
              {crmDetail.loading && !crmDetail.data && contactId && (
                <p className="mt-2 text-xs text-muted-foreground">Loading texts and bookings from the contact record…</p>
              )}
            </div>
            <div className="mt-auto border-t border-border/70 px-5 py-3">
              <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
