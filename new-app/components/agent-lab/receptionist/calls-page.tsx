'use client'

import { useEffect, useState } from 'react'
import { ReceptionistFrame, Card } from './frame'
import { Button, Status, fmtPhone } from './shared'
import { rtApi } from '@/lib/agent-lab/receptionist-api'

export function CallsPage() {
  const [items, setItems] = useState<any[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState<any | null>(null)
  const [note, setNote] = useState('')
  async function load() {
    try { setItems((await rtApi<{ items: any[] }>('calls?limit=80')).items) } catch (e) { setErr(e instanceof Error ? e.message : 'Failed to load calls') }
  }
  useEffect(() => { load() }, [])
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
                <th className="pb-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(items || []).map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-muted/40" onClick={() => { setOpen(c); setNote(c.note || '') }}>
                  <td className="py-3 pr-4 font-medium">{c.caller_name || fmtPhone(c.caller)}</td>
                  <td className="py-3 pr-4 text-muted-foreground whitespace-nowrap">{c.started_at || c.created_at || ''}</td>
                  <td className="max-w-xl truncate py-3 pr-4 text-muted-foreground">{c.summary || c.message || '—'}</td>
                  <td className="py-3">{c.handled_at ? 'Handled' : c.status || 'Open'}</td>
                </tr>
              ))}
              {items?.length === 0 && <tr><td colSpan={4} className="py-8 text-muted-foreground">No calls yet.</td></tr>}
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
            {open.transcript && <pre className="mt-4 whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-4 text-sm">{typeof open.transcript === 'string' ? open.transcript : JSON.stringify(open.transcript, null, 2)}</pre>}
            <label className="mt-6 block">
              <span className="text-[15px] font-medium">Note</span>
              <textarea className="mt-2 min-h-24 w-full rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" onClick={async () => {
                await rtApi(`calls/${open.id}/handled`, { method: 'POST', body: { note } })
                setOpen(null)
                load()
              }}>Mark handled</Button>
              <Button type="button" variant="outline" onClick={() => setOpen(null)}>Close</Button>
            </div>
          </aside>
        </div>
      )}
    </ReceptionistFrame>
  )
}
