'use client'
import { HarborPulseDot } from '../harbor-ui'

/**
 * Quick edit (Lovable item 2): a small change to ONE selected element without a full agent turn. The launcher asks Ember once for
 * exact replacements in that element's source file, applies them only when they match and the file did not change meanwhile,
 * commits, tells the agent (hidden note) and refreshes the preview. When the model says the request needs the agent, or the
 * agent is working, the same text goes to the agent as a normal message with its context. Undo is per file and compare-and-swap:
 * it only happens while the file is still exactly what the quick edit wrote.
 */
import { Undo2, Zap } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { SelectedElement } from '@/lib/agent-lab/preview-bridge'

export type QuickEditAnswer = { ok?: boolean; id?: string; file?: string; app?: string; summary?: string; fallback?: string; busy?: boolean; error?: string }
type Done = { id: string; summary: string; file: string; undone?: boolean }

async function quickCall(chat: string, op: 'quick-edit' | 'quick-restore', body: Record<string, unknown>): Promise<{ status: number; body: QuickEditAnswer }> {
  const r = await fetch('/api/agent-lab/builder/changes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat, op, ...body }) })
  const d = (await r.json().catch(() => ({}))) as QuickEditAnswer
  return { status: r.status, body: d }
}

/** What to do with one quick-edit answer (pure, tested): applied | to-agent (with the reason) | error. */
export function quickOutcome(status: number, d: QuickEditAnswer): { kind: 'applied' } | { kind: 'agent'; reason: string } | { kind: 'error'; message: string } {
  if (status === 200 && d.ok && d.id) return { kind: 'applied' }
  if (status === 200 && d.fallback) return { kind: 'agent', reason: d.fallback }
  if (status === 423 || d.busy) return { kind: 'agent', reason: 'the agent is working' }
  return { kind: 'error', message: d.error || `Quick edit failed (${status})` }
}

export function useQuickEdit({ chat, app, onApplied, toAgent }: { chat: string; app: string | null; onApplied: () => void; toAgent: (text: string) => Promise<boolean> }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const run = useCallback(
    async (instruction: string, element: SelectedElement): Promise<boolean> => {
      if (!app) return false
      setBusy(true)
      setNote(null)
      try {
        const r = await quickCall(chat, 'quick-edit', { app, element, instruction })
        const o = quickOutcome(r.status, r.body)
        if (o.kind === 'applied') {
          setDone({ id: r.body.id as string, summary: r.body.summary || 'Changed', file: r.body.file || '' })
          onApplied()
          return true
        }
        if (o.kind === 'agent') {
          setNote(`Sent to the agent: ${o.reason}`)
          return toAgent(instruction)
        }
        setNote(o.message)
        return false
      } catch (e) {
        setNote(e instanceof Error ? e.message : String(e))
        return false
      } finally {
        setBusy(false)
      }
    },
    [chat, app, onApplied, toAgent],
  )
  const undo = useCallback(async () => {
    if (!done || done.undone) return
    setBusy(true)
    try {
      const r = await quickCall(chat, 'quick-restore', { id: done.id })
      if (r.status === 200 && r.body.ok) {
        setDone({ ...done, undone: true })
        onApplied()
      } else setNote(r.body.error || `Undo failed (${r.status})`)
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [chat, done, onApplied])
  return { busy, done, note, run, undo, dismiss: () => { setDone(null); setNote(null) } }
}

export function QuickEditButton({ qe, disabled, onClick }: { qe: ReturnType<typeof useQuickEdit>; disabled: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="icon" aria-label="Quick edit the selected element" title="Quick edit: change just this element now, without a full agent turn" onClick={onClick} disabled={disabled || qe.busy} data-builder="quick-edit">
      {qe.busy ? <HarborPulseDot /> : <Zap className="size-4" />}
    </Button>
  )
}

export function QuickEditResult({ qe }: { qe: ReturnType<typeof useQuickEdit> }) {
  if (!qe.done && !qe.note) return null
  return (
    <div className="flex flex-wrap items-center gap-2 pb-2 text-xs" data-builder="quick-edit-result">
      {qe.done ? (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          <Zap className="size-3" />
          {qe.done.undone ? `Undone: ${qe.done.summary}` : qe.done.summary}
          {qe.done.file ? <span className="font-mono opacity-70">{qe.done.file}</span> : null}
          {!qe.done.undone ? (
            <Button variant="ghost" type="button" className="inline-flex items-center gap-0.5 underline disabled:opacity-50 h-auto" disabled={qe.busy} onClick={() => void qe.undo()} data-builder="quick-edit-undo">
              <Undo2 className="size-3" /> Undo
            </Button>
          ) : null}
        </span>
      ) : null}
      {qe.note ? <span className="text-muted-foreground" data-builder="quick-edit-note">{qe.note}</span> : null}
      <Button variant="ghost" type="button" className="text-muted-foreground underline h-auto" onClick={qe.dismiss}>Dismiss</Button>
    </div>
  )
}
