'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ReceptionistFrame, Card } from './frame'
import { Button, Status, fmtPhone } from './shared'
import { rtApi } from '@/lib/agent-lab/receptionist-api'
import { ct } from '@/lib/calltrack/client'
import type { CallDetail, CallRow } from '@/lib/calltrack/types'

/**
 * Scores live in call tracking (the scoring build stores them there and merges
 * them onto its call rows — one shared record). This page reads its calls from
 * the receptionist service, so it merges the same score fields in by call id.
 */
type ScoreBits = Pick<CallRow, 'lead_score' | 'lead_band' | 'qualified' | 'unscored_reason' | 'sentiment'> & { score_detail?: CallDetail['score_detail'] }

function ScoreBars({ d }: { d: NonNullable<CallDetail['score_detail']> }) {
  const parts: [string, number][] = [['Need', d.need], ['Fit', d.fit], ['Urgency', d.urgency], ['Interest', d.interest]]
  return (
    <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
      {parts.map(([k, v]) => (
        <div key={k}>
          <div className="flex justify-between text-[13px]"><span className="text-muted-foreground">{k}</span><span className="font-medium">{v}/25</span></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (v / 25) * 100)}%` }} /></div>
        </div>
      ))}
    </div>
  )
}

function ScoreCell({ c }: { c: any }) {
  if (c.lead_score != null) {
    const total = c.score_detail?.total ?? c.lead_score
    const band = c.score_detail?.band ?? c.lead_band
    return (
      <span className="whitespace-nowrap">
        <span className="font-medium">{total}</span>
        {band ? <span className="text-muted-foreground"> · {band}</span> : null}
        {c.qualified === true ? <span className="text-muted-foreground"> · Qualified</span> : c.qualified === false ? <span className="text-muted-foreground"> · Not a lead</span> : null}
      </span>
    )
  }
  return <span className="text-muted-foreground" title={c.unscored_reason ?? 'Not scored yet'}>UNSCORED</span>
}

export function CallsPage() {
  const [items, setItems] = useState<any[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState<any | null>(null)
  const [note, setNote] = useState('')
  const [scoring, setScoring] = useState(false)
  async function load(): Promise<any[] | null> {
    try {
      const [calls, scores] = await Promise.all([
        rtApi<{ items: any[] }>('calls?limit=80'),
        ct<{ items: (CallRow & ScoreBits)[] }>('calls?origin=receptionist&limit=500&from=2020-01-01').catch(() => ({ items: [] as (CallRow & ScoreBits)[] })),
      ])
      const byId = new Map((scores.items ?? []).map((s) => [s.id, s]))
      const merged = (calls.items ?? []).map((c) => {
        const s = byId.get(c.id)
        return s
          ? { ...c, lead_score: s.lead_score ?? null, lead_band: s.lead_band ?? null, qualified: s.qualified ?? null, unscored_reason: s.unscored_reason ?? null, score_detail: s.score_detail ?? null, sentiment: s.sentiment ?? null }
          : c
      })
      setItems(merged)
      return merged
    } catch (e) { setErr(e instanceof Error ? e.message : 'Failed to load calls'); return null }
  }
  useEffect(() => { load() }, [])
  async function scoreOpen() {
    if (!open || scoring) return
    setScoring(true)
    try {
      const r = await ct<{ unscored?: boolean; reason?: string }>(`calls/${open.id}/analyze`, { method: 'POST' })
      if (r?.unscored) toast.message(r.reason ?? 'This call stays UNSCORED')
      else toast.success('Call scored')
      const fresh = await load()
      const updated = fresh?.find((c) => c.id === open.id)
      if (updated) setOpen(updated)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not score this call')
    } finally {
      setScoring(false)
    }
  }
  return (
    <ReceptionistFrame title="Calls" subtitle="Review conversations, mark them handled, and add a note.">
      <Status err={err} />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[15px]">
            <thead className="text-sm text-muted-foreground">
              <tr>
                <th className="pb-3 pr-4 font-medium">Caller</th>
                <th className="pb-3 pr-4 font-medium">When</th>
                <th className="pb-3 pr-4 font-medium">Summary</th>
                <th className="pb-3 pr-4 font-medium">Score</th>
                <th className="pb-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(items || []).map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-muted/40" onClick={() => { setOpen(c); setNote(c.handled_note ?? c.note ?? '') }}>
                  <td className="py-3 pr-4 font-medium">{c.caller_name || fmtPhone(c.caller)}</td>
                  <td className="py-3 pr-4 text-muted-foreground whitespace-nowrap">{c.started_at || c.created_at || ''}</td>
                  <td className="max-w-xl truncate py-3 pr-4 text-muted-foreground">{c.summary || c.message || '—'}</td>
                  <td className="py-3 pr-4"><ScoreCell c={c} /></td>
                  <td className="py-3">{c.handled_at ? 'Handled' : c.status || 'Open'}{c.handled_note ? <span className="block max-w-48 truncate text-xs text-muted-foreground" title={c.handled_note}>{c.handled_note}</span> : null}</td>
                </tr>
              ))}
              {items?.length === 0 && <tr><td colSpan={5} className="py-8 text-muted-foreground">No calls yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      {open && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={() => setOpen(null)}>
          <aside className="h-full w-full max-w-lg overflow-y-auto border-l border-border bg-background p-6 sm:p-8" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-light tracking-[-0.02em]">{open.caller_name || fmtPhone(open.caller)}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{open.status} · {open.started_at || open.created_at}</p>
            <p className="mt-5 text-[15px]">{open.summary || open.message || 'No summary yet.'}</p>
            <div className="mt-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[15px] font-medium">Lead score</span>
                <Button type="button" variant="outline" disabled={scoring} onClick={() => void scoreOpen()}>{scoring ? 'Scoring…' : open.lead_score != null ? 'Re-score' : 'Score this call'}</Button>
              </div>
              {open.lead_score != null ? (
                <div className="mt-2 rounded-lg border border-border bg-muted/40 p-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm text-muted-foreground">{open.qualified === true ? 'Qualified' : open.qualified === false ? 'Not a lead' : 'Score'}</span>
                    <span className="text-lg font-semibold">{open.score_detail?.total ?? open.lead_score}{(open.score_detail?.band ?? open.lead_band) ? <span className="font-normal text-muted-foreground"> · {open.score_detail?.band ?? open.lead_band}</span> : null}</span>
                  </div>
                  {open.score_detail && <ScoreBars d={open.score_detail} />}
                  {open.sentiment && <p className="mt-2 text-sm text-muted-foreground">Sentiment: {open.sentiment}</p>}
                </div>
              ) : (
                <p className="mt-2 text-[15px] text-muted-foreground"><span className="font-medium text-foreground">UNSCORED</span> — {open.unscored_reason ?? 'Not scored yet.'}</p>
              )}
            </div>
            {open.transcript && <pre className="mt-4 whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-4 text-sm">{typeof open.transcript === 'string' ? open.transcript : JSON.stringify(open.transcript, null, 2)}</pre>}
            {/* RC-52: the note saved with Mark handled is part of the call row (handled_note); show it, prefilled, after reload. */}
            {open.handled_at && (
              <p className="mt-6 rounded-lg border border-border bg-muted/40 px-4 py-3 text-[15px]" data-testid="handled-note">
                <span className="font-medium">Handled {new Date(open.handled_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.</span>{' '}
                {open.handled_note ? <>Note: {open.handled_note}</> : <span className="text-muted-foreground">No note was added.</span>}
              </p>
            )}
            <label className="mt-6 block">
              <span className="text-[15px] font-medium">Note</span>
              <textarea className="mt-2 min-h-24 w-full rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" onClick={async () => {
                try {
                  await rtApi(`calls/${open.id}/handled`, { method: 'POST', body: { note } })
                  toast.success(open.handled_at ? 'Note updated' : 'Marked handled')
                  const fresh = await load()
                  const updated = fresh?.find((c) => c.id === open.id)
                  if (updated) setOpen(updated)
                } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') }
              }}>{open.handled_at ? 'Update note' : 'Mark handled'}</Button>
              <Button type="button" variant="outline" onClick={() => setOpen(null)}>Close</Button>
            </div>
          </aside>
        </div>
      )}
    </ReceptionistFrame>
  )
}
