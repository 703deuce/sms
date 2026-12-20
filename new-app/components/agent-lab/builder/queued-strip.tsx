'use client'
import { HarborPulseDot } from './harbor-ui'
import { Textarea } from '@/components/ui/textarea'

/**
 * Builder item 8 (Lovable's message queue on the stock harness queue): messages the customer queued "after this run" wait in the
 * agent's inbox as stock next-turn items. Until the agent takes one, it can be edited, removed or sent now (joins the running
 * turn as a steer). The server applies it with session/updateQueue and answers 409 once the agent already has it.
 */
import { Check, Pencil, SendHorizontal, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'

export type QueuedMessage = { id: string; text: string; at: number }

/** Queued messages the server history now shows as sent (same text, sent after it was queued) are done (pure, tested). */
export function settleQueued(queued: QueuedMessage[], sent: { text: string; ts: string }[]): QueuedMessage[] {
  return queued.filter((q) => !sent.some((m) => m.text.trim() === q.text.trim() && Date.parse(m.ts) >= q.at - 1000))
}

export function QueuedStrip({ queued, running, act }: { queued: QueuedMessage[]; running: boolean; act: (id: string, action: 'edit' | 'remove' | 'steer', text?: string) => Promise<void> }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  if (!queued.length) return null
  const run = async (id: string, action: 'edit' | 'remove' | 'steer', text?: string) => {
    setBusy(id)
    setErr(null)
    try {
      await act(id, action, text)
      setEditing(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="flex flex-col gap-1 pb-2 text-xs" data-builder="queued">
      <span className="text-muted-foreground">Waiting for the agent to finish this run:</span>
      {queued.map((q) => (
        <div key={q.id} className="flex items-start gap-1.5 rounded-md border border-dashed border-border bg-muted/40 px-2 py-1" data-queued={q.id}>
          {editing === q.id ? (
            <>
              <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-[2.5rem] flex-1 resize-y rounded border border-border bg-background p-1 text-xs" data-queued-editor />
              <Button type="button" size="icon" variant="ghost" className="size-6" aria-label="Save" disabled={!draft.trim() || busy === q.id} onClick={() => void run(q.id, 'edit', draft)}><Check className="size-3.5" /></Button>
              <Button type="button" size="icon" variant="ghost" className="size-6" aria-label="Cancel" onClick={() => setEditing(null)}><X className="size-3.5" /></Button>
            </>
          ) : (
            <>
              <span className="line-clamp-3 flex-1 whitespace-pre-wrap">{q.text}</span>
              {busy === q.id ? <HarborPulseDot /> : null}
              <Button type="button" size="icon" variant="ghost" className="size-6" aria-label="Edit" title="Edit" disabled={!!busy} onClick={() => { setEditing(q.id); setDraft(q.text) }} data-queued-edit><Pencil className="size-3.5" /></Button>
              {running ? <Button type="button" size="icon" variant="ghost" className="size-6" aria-label="Send now" title="Send now (the agent reads it at its next step)" disabled={!!busy} onClick={() => void run(q.id, 'steer')} data-queued-steer><SendHorizontal className="size-3.5" /></Button> : null}
              <Button type="button" size="icon" variant="ghost" className="size-6" aria-label="Remove" title="Remove" disabled={!!busy} onClick={() => void run(q.id, 'remove')} data-queued-remove><Trash2 className="size-3.5" /></Button>
            </>
          )}
        </div>
      ))}
      {err ? <span className="text-destructive">{err}</span> : null}
    </div>
  )
}
