'use client'

/**
 * Cursor-style changed-files bar (Tony t2404u): the agent's edits are already applied; this bar stays above the chat input across
 * follow-ups and lets the customer Keep or Undo per hunk, per file, or all at once. Undo reverse-applies the harness's own
 * before/after diff and commits it (so History shows it and the agent is told: the hidden note joins the running turn at its next
 * step, or the next turn); Keep is metadata only. The bar lists the newest finished turn's changes, so it stays usable while the
 * agent works (M6c): a change the agent has since touched again is refused by the server ('the file changed since'), never forced.
 */
import { Check, ChevronDown, ChevronRight, FileCode, Loader2, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { pendingFiles, type ChangesState } from '@/lib/agent-lab/builder-code'
import { codeAction } from './api'
import { DiffView } from './diff-view'

export function ChangedFilesBar({ chat, state, running, refresh, onChanged }: { chat: string; state: ChangesState | null; running: boolean; refresh: () => Promise<void>; onChanged?: () => void }) {
  const files = pendingFiles(state)
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (!files.length) return null
  const run = async (fn: () => Promise<unknown>, changed = false) => {
    setBusy(true)
    setErr(null)
    try {
      await fn()
      if (changed) onChanged?.()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  const undoAll = () => run(async () => {
    for (const f of files) for (const r of f.refs) await codeAction(chat, 'undo', { seq: r.seq, index: r.index, hunk: null })
  }, true)
  const keepAll = () => run(async () => {
    for (const f of files) for (const r of f.refs) await codeAction(chat, 'keep', { seq: r.seq, index: r.index })
  })
  return (
    <div className="border-t border-border bg-muted/30 text-xs" data-builder="changed-files">
      <div className="flex items-center gap-1 px-2 py-1.5">
        <button type="button" className="inline-flex items-center gap-1 font-medium" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          {files.length} file{files.length === 1 ? '' : 's'} changed
        </button>
        {busy ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" /> : null}
        <span className="ml-auto flex gap-1">
          <button type="button" disabled={busy} className="rounded px-2 py-0.5 hover:bg-background disabled:opacity-50" onClick={() => void keepAll()} data-review="keep-all">Keep all</button>
          <button type="button" disabled={busy} title={running ? 'The agent is told at its next step' : undefined} className="rounded px-2 py-0.5 hover:bg-background disabled:opacity-50" onClick={() => void undoAll()} data-review="undo-all">Undo all</button>
        </span>
      </div>
      {err ? <p className="px-3 pb-1 text-destructive">{err}</p> : null}
      {open ? (
        <ul className="max-h-72 overflow-y-auto border-t border-border">
          {files.map((f) => {
            const k = `${f.seq}:${f.index}`
            return (
              <li key={k} className="border-b border-border/60 last:border-0">
                <div className="flex items-center gap-1.5 px-2 py-1">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => setExpanded((e) => (e === k ? null : k))} title={f.path}>
                    <FileCode className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{f.display.replace(/^out\//, '')}</span>
                    <span className="shrink-0 text-emerald-600">+{f.added}</span>
                    <span className="shrink-0 text-red-600">−{f.deleted}</span>
                  </button>
                  <button type="button" disabled={busy} className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 hover:bg-background disabled:opacity-50" onClick={() => void run(async () => { for (const r of f.refs) await codeAction(chat, 'keep', { seq: r.seq, index: r.index }) })} data-review="keep-file">
                    <Check className="size-3" /> Keep
                  </button>
                  <button type="button" disabled={busy} title={running ? 'The agent is told at its next step' : undefined} className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 hover:bg-background disabled:opacity-50" onClick={() => void run(async () => { for (const r of f.refs) await codeAction(chat, 'undo', { seq: r.seq, index: r.index, hunk: null }) }, true)} data-review="undo-file">
                    <Undo2 className="size-3" /> Undo
                  </button>
                </div>
                {expanded === k ? (
                  <div className="px-2 pb-2">
                    <DiffView
                      chat={chat}
                      seq={f.seq}
                      index={f.index}
                      state={state}
                      busy={busy}
                      onHunk={(op, hunk) => void run(() => codeAction(chat, op, { seq: f.seq, index: f.index, hunk }), op === 'undo')}
                    />
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
