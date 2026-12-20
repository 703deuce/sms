'use client'
import { HarborPulseDot } from '../harbor-ui'
import { Button } from '@/components/ui/button'

/**
 * Cursor-style changed-files bar (Tony t2404u): the agent's edits are already applied; this bar stays above the chat input across
 * follow-ups and lets the customer Keep or Undo per hunk, per file, or all at once. Undo reverse-applies the harness's own
 * before/after diff and commits it (so History shows it and the agent is told: the hidden note joins the running turn at its next
 * step, or the next turn); Keep is metadata only. The bar lists the newest finished turn's changes, so it stays usable while the
 * agent works (M6c): a change the agent has since touched again is refused by the server ('the file changed since'), never forced.
 *
 * Item 11 (Cursor's review flow): collapsible with kept / undone / total stats; a "1 of N" stepper over the files still to review
 * with key hints (J / K move, Y keep, N undo while the bar has focus) and "Review next file"; Undo all asks for a second click;
 * Redo after any Undo (exactly what was undone comes back, refused if anything else changed since); counts refresh after each.
 */
import { Check, ChevronDown, ChevronLeft, ChevronRight, FileCode, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { pendingFiles, reviewStats, type ChangesState, type PendingFile } from '@/lib/agent-lab/builder-code'
import { codeAction } from './api'
import { DiffView } from './diff-view'
import { RedoNote, useRedo } from './redo'

const name = (f: PendingFile) => f.display.replace(/^out\//, '')
const outPath = (f: PendingFile) => (f.display.startsWith('out/') ? f.display : `out/${f.display}`)

export function ChangedFilesBar({ chat, state, running, refresh, onChanged }: { chat: string; state: ChangesState | null; running: boolean; refresh: () => Promise<void>; onChanged?: () => void }) {
  const files = pendingFiles(state)
  const stats = reviewStats(state)
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [armed, setArmed] = useState(false)   // Undo all: first click arms, second click undoes
  const redo = useRedo(chat, () => {
    onChanged?.()
    void refresh()
  })
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  const keyOf = (f: PendingFile) => `${f.seq}:${f.index}`
  const at = Math.max(0, files.findIndex((f) => keyOf(f) === expanded))
  const current = files.length ? files[Math.min(at, files.length - 1)] : null
  useEffect(() => {
    // the open file was kept / undone: move on to the file now in its place (Cursor's "review next file")
    if (open && expanded && files.length && !files.some((f) => keyOf(f) === expanded)) setExpanded(keyOf(files[Math.min(at, files.length - 1)]))
  }, [files, expanded, open, at])
  if (!files.length && !redo.offer && !redo.err) return null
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
  const undoFiles = (list: PendingFile[], label: string) =>
    run(() => redo.track(label, list.flatMap((f) => f.refs.map((r) => ({ seq: r.seq, index: r.index, hunk: null }))), async () => {
      for (const f of list) for (const r of f.refs) await codeAction(chat, 'undo', { seq: r.seq, index: r.index, hunk: null })
    }, list.map(outPath)), true)
  const keepFiles = (list: PendingFile[]) => run(async () => {
    for (const f of list) for (const r of f.refs) await codeAction(chat, 'keep', { seq: r.seq, index: r.index })
  })
  const undoAll = () => {
    if (!armed) return setArmed(true)
    setArmed(false)
    void undoFiles(files, `Undid ${files.length} file${files.length === 1 ? '' : 's'}.`)
  }
  const go = (d: number) => {
    if (!files.length) return
    setOpen(true)
    setExpanded(keyOf(files[(at + d + files.length) % files.length]))
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (busy || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input,textarea,[contenteditable="true"]')) return
    const k = e.key.toLowerCase()
    if (k === 'j') go(1)
    else if (k === 'k') go(-1)
    else if (k === 'y' && current) void keepFiles([current])
    else if (k === 'n' && current) void undoFiles([current], `Undid ${name(current)}.`)
    else return
    e.preventDefault()
  }
  return (
    <div ref={box} tabIndex={-1} onKeyDown={onKey} className="border-t border-border bg-muted/30 text-xs outline-none" data-builder="changed-files">
      {files.length ? (
        <div className="flex flex-wrap items-center gap-1 px-2 py-1.5">
          <Button variant="ghost" type="button" className="inline-flex items-center gap-1 font-medium h-auto" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            {files.length} file{files.length === 1 ? '' : 's'} to review
          </Button>
          {files[0]?.label ? <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] text-primary" data-review="hand">{files[0].label}</span> : null}
          <span className="text-muted-foreground" data-review="stats" title="Files the last change touched: kept, undone, total">
            · {stats.kept} kept{stats.undone ? ` · ${stats.undone} undone` : ''} · {stats.total} total
          </span>
          {busy ? <HarborPulseDot /> : null}
          <span className="ml-auto flex items-center gap-1">
            <span className="inline-flex items-center rounded border border-border bg-background" data-review="stepper">
              <Button variant="ghost" type="button" aria-label="Previous file (K)" className="rounded-l px-1 py-0.5 hover:bg-muted h-auto" onClick={() => go(-1)}><ChevronLeft className="size-3" /></Button>
              <span className="px-1 tabular-nums">{open && expanded ? at + 1 : 1} of {files.length}</span>
              <Button variant="ghost" type="button" aria-label="Next file (J)" className="rounded-r px-1 py-0.5 hover:bg-muted h-auto" onClick={() => go(1)}><ChevronRight className="size-3" /></Button>
            </span>
            <Button variant="ghost" type="button" disabled={busy} className="rounded px-2 py-0.5 hover:bg-background disabled:opacity-50 h-auto" onClick={() => go(open && expanded ? 1 : 0)} data-review="next-file">Review next file</Button>
            <Button variant="ghost" type="button" disabled={busy} className="rounded px-2 py-0.5 hover:bg-background disabled:opacity-50 h-auto" onClick={() => void keepFiles(files)} data-review="keep-all">Keep all</Button>
            <Button variant="destructive"
              type="button"
              disabled={busy}
              title={running ? 'The agent is told at its next step' : undefined}
              className={armed ? 'rounded bg-destructive px-2 py-0.5 text-destructive-foreground' : 'rounded px-2 py-0.5 hover:bg-background disabled:opacity-50'}
              onClick={undoAll}
              data-review="undo-all"
              data-armed={armed ? '1' : '0'}
            >
              {armed ? `Undo ${files.length} file${files.length === 1 ? '' : 's'}?` : 'Undo all'}
            </Button>
          </span>
        </div>
      ) : null}
      {err ? <p className="px-3 pb-1 text-destructive">{err}</p> : null}
      {open && files.length ? (
        <>
          <p className="px-3 pb-1 text-[11px] text-muted-foreground" data-review="keys">Keys while this bar is focused: J / K next / previous file · Y keep · N undo</p>
          <ul className="max-h-72 overflow-y-auto border-t border-border">
            {files.map((f) => {
              const k = keyOf(f)
              return (
                <li key={k} className="border-b border-border/60 last:border-0" data-review-file={k} data-current={expanded === k ? '1' : '0'}>
                  <div className="flex items-center gap-1.5 px-2 py-1">
                    <Button variant="ghost" type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left h-auto whitespace-normal" onClick={() => { setExpanded((e) => (e === k ? null : k)); box.current?.focus() }} title={f.path}>
                      <FileCode className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{name(f)}</span>
                      <span className="shrink-0 text-emerald-600">+{f.added}</span>
                      <span className="shrink-0 text-red-600">−{f.deleted}</span>
                    </Button>
                    <Button variant="ghost" type="button" disabled={busy} className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 hover:bg-background disabled:opacity-50 h-auto" onClick={() => void keepFiles([f])} data-review="keep-file">
                      <Check className="size-3" /> Keep
                    </Button>
                    <Button variant="ghost" type="button" disabled={busy} title={running ? 'The agent is told at its next step' : undefined} className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 hover:bg-background disabled:opacity-50 h-auto" onClick={() => void undoFiles([f], `Undid ${name(f)}.`)} data-review="undo-file">
                      <Undo2 className="size-3" /> Undo
                    </Button>
                  </div>
                  {expanded === k ? (
                    <div className="px-2 pb-2">
                      <DiffView
                        chat={chat}
                        seq={f.seq}
                        index={f.index}
                        state={state}
                        busy={busy}
                        onHunk={(op, hunk) =>
                          void run(
                            () => (op === 'undo'
                              ? redo.track(`Undid one change in ${name(f)}.`, [{ seq: f.seq, index: f.index, hunk }], () => codeAction(chat, op, { seq: f.seq, index: f.index, hunk }), [outPath(f)])
                              : codeAction(chat, op, { seq: f.seq, index: f.index, hunk })),
                            op === 'undo',
                          )
                        }
                      />
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </>
      ) : null}
      <RedoNote r={redo} />
    </div>
  )
}
