'use client'
import { HarborPulseDot } from '../harbor-ui'

import { Check, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { hunkSettled, type ChangesState, type FileDiff } from '@/lib/agent-lab/builder-code'
import { commitDiff, fileDiff } from './api'
import { Button } from '@/components/ui/button'

/** One file's change (from the harness's real before/after snapshots), with Keep/Undo per hunk when `onHunk` is given. */
export function DiffView({
  chat, seq = 0, index = 0, commit, state, busy, onHunk,
}: {
  chat: string
  seq?: number
  index?: number
  /** A saved version's file instead of a harness turn's. */
  commit?: { app: string; commit: string; path: string }
  state?: Pick<ChangesState, 'kept' | 'undone'> | null
  busy?: boolean
  onHunk?: (op: 'keep' | 'undo', hunk: number) => void
}) {
  const [diff, setDiff] = useState<FileDiff | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setDiff(null)
    setErr(null)
    ;(commit ? commitDiff(chat, commit.app, commit.commit, commit.path) : fileDiff(chat, seq, index)).then((d) => live && setDiff(d)).catch((e) => live && setErr(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [chat, seq, index, commit?.app, commit?.commit, commit?.path])
  if (err) return <p className="px-3 py-2 text-xs text-muted-foreground">{err}</p>
  if (!diff) return <p className="px-3 py-2 text-xs text-muted-foreground"><HarborPulseDot />Loading the change…</p>
  if (diff.kind !== 'text' || !diff.hunks?.length) return <p className="px-3 py-2 text-xs text-muted-foreground">No line-by-line view for this file (binary or very large).</p>
  return (
    <div className="space-y-2 py-1" data-builder="diff">
      {diff.hunks.map((h, i) => {
        const settled = state ? hunkSettled(state, seq, index, i) : null
        return (
          <div key={i} className={cn('overflow-hidden rounded-md border border-border', settled && 'opacity-60')} data-hunk={i}>
            <div className="flex items-center gap-2 bg-muted/60 px-2 py-1 text-[11px] text-muted-foreground">
              <span className="font-mono">@@ {h.oldStart},{h.oldLines} → {h.newStart},{h.newLines}</span>
              {settled ? <span className="ml-auto">{settled === 'kept' ? 'Kept' : 'Undone'}</span> : null}
              {onHunk && !settled ? (
                <span className="ml-auto flex gap-1">
                  <Button variant="ghost" type="button" disabled={busy} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-background disabled:opacity-50 h-auto" onClick={() => onHunk('keep', i)} data-hunk-keep={i}>
                    <Check className="size-3" /> Keep
                  </Button>
                  <Button variant="ghost" type="button" disabled={busy} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-background disabled:opacity-50 h-auto" onClick={() => onHunk('undo', i)} data-hunk-undo={i}>
                    <Undo2 className="size-3" /> Undo
                  </Button>
                </span>
              ) : null}
            </div>
            <pre className="overflow-x-auto font-mono text-[11px] leading-5">
              {h.lines.map((l, j) => (
                <div key={j} className={cn('whitespace-pre px-2', l.startsWith('+') && 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300', l.startsWith('-') && 'bg-red-500/10 text-red-800 dark:text-red-300')}>
                  {l || ' '}
                </div>
              ))}
            </pre>
          </div>
        )
      })}
    </div>
  )
}
