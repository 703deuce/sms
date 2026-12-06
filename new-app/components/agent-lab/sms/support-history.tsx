'use client'

import { useEffect, useState } from 'react'
import { LifeBuoy, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatPhone, fullTime } from './api'
import { type AskSubject } from './ask-telnyx-sheet'
import { supportApi, useSupportEvents, type SupportThread } from './support-api'

function statusTone(state?: string | null, status?: string) {
  const s = (state || status || '').toLowerCase()
  if (s === 'completed' || s === 'answered') return 'bg-success/10 text-success'
  if (s === 'failed' || s === 'rejected' || s === 'timeout' || s === 'canceled') return 'bg-destructive/10 text-destructive'
  if (s === 'working' || s === 'submitted' || s === 'waiting') return 'bg-warning/15 text-warning-foreground'
  return 'bg-muted text-muted-foreground'
}

export function SupportHistory({ onOpen }: { onOpen: (subject: AskSubject, threadId?: string) => void }) {
  const [items, setItems] = useState<SupportThread[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = () =>
    supportApi<{ items: SupportThread[] }>('threads?limit=30')
      .then((r) => { setItems(r.items); setErr(null) })
      .catch((e) => { setErr(e.message); setItems([]) })
  useEffect(() => { load() }, [])
  useSupportEvents(() => { load() })

  return (
    <section className="overflow-hidden rounded-card border border-border bg-card" aria-label="Support history">
      <div className="flex items-start gap-3 border-b border-border px-4 py-3">
        <span className="mt-0.5 inline-flex size-7 items-center justify-center rounded-md bg-accent text-primary">
          <LifeBuoy className="size-4" />
        </span>
        <div>
          <h2 className="text-sm font-semibold">Support history</h2>
          <p className="text-[12.5px] text-muted-foreground">Past questions to Telnyx’s support agent. Answers are advice only.</p>
        </div>
      </div>
      {err && <p className="px-4 py-3 text-[13px] text-destructive">{err}</p>}
      {items === null && (
        <div className="flex items-center gap-2 px-4 py-3 text-[13px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />Loading history…
        </div>
      )}
      {items?.length === 0 && !err && (
        <p className="px-4 py-3 text-[13px] text-muted-foreground">No questions yet. Use Ask Telnyx on a number or campaign to start one.</p>
      )}
      {items && items.length > 0 && (
        <div className="divide-y divide-border">
          <div className="grid grid-cols-[1.1fr_0.8fr_2fr_auto] gap-3 px-4 py-2 text-[11.5px] font-medium text-muted-foreground max-md:hidden">
            <span>Subject</span><span>Status</span><span>Latest</span><span className="text-right">When</span>
          </div>
          {items.map((t) => {
            const label = t.subject_kind === 'number' && t.subject_ref ? formatPhone(t.subject_ref) : (t.topic || t.subject_ref || t.subject_kind)
            const latest = t.latest_answer || t.latest_question || ''
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onOpen({ kind: t.subject_kind, ref: t.subject_ref, label: t.topic ?? undefined }, t.id)}
                className="grid w-full grid-cols-1 gap-1 px-4 py-3 text-left text-[13px] hover:bg-muted/50 md:grid-cols-[1.1fr_0.8fr_2fr_auto] md:items-center md:gap-3"
                data-testid="support-history-row"
              >
                <span className="min-w-0 truncate font-medium">{label}</span>
                <span>
                  <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold uppercase tracking-wide', statusTone(t.latest_state, t.status))}>
                    {(t.latest_state || t.status).replace(/_/g, ' ')}
                  </span>
                </span>
                <span className="min-w-0 truncate text-muted-foreground">{latest}</span>
                <span className="text-[12px] text-muted-foreground md:text-right">{fullTime(t.updated_at)}</span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
