'use client'
import { HarborPulseDot } from '../harbor-ui'
import { Button } from '@/components/ui/button'

/**
 * Item 11 (Cursor's review UX): Redo after an Undo or a restore. The page takes each app's current commit right before the action
 * (`heads`); Redo puts exactly that back as a new commit (launcher builder_lc `redo`, compare-and-swap: refused when anything
 * else changed since, so it never overwrites newer work) and reopens the review entries the undo settled.
 */
import { Redo2, X } from 'lucide-react'
import { useCallback, useState } from 'react'
import type { ReviewKey } from '@/lib/agent-lab/builder-code'
import { codeAction } from './api'

export type RedoOffer = { since: Record<string, string>; keys: ReviewKey[]; label: string; files?: string[] }

export function useRedo(chat: string, onDone: () => void) {
  const [offer, setOffer] = useState<RedoOffer | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  /**
   * Run an undo / restore with Redo offered afterwards. `keys` = the review entries it settles; `files` ('out/<app>/<path>') = the
   * files an Undo is for (Redo then refuses if anything else changed with it); omitted for whole-version restores.
   */
  const track = useCallback(async <T,>(label: string, keys: ReviewKey[], fn: () => Promise<T>, files?: string[]): Promise<T> => {
    setErr(null)
    const heads = await codeAction<{ heads?: Record<string, string> }>(chat, 'heads').then((d) => d.heads ?? null).catch(() => null)
    const out = await fn()
    if (heads && Object.keys(heads).length) setOffer({ since: heads, keys, label, files })
    return out
  }, [chat])
  const redo = useCallback(async () => {
    if (!offer) return
    setBusy(true)
    setErr(null)
    try {
      await codeAction(chat, 'redo', { since: offer.since, keys: offer.keys, ...(offer.files ? { files: offer.files } : {}) })
      setOffer(null)
      onDone()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [chat, offer, onDone])
  return { offer, busy, err, track, redo, dismiss: () => { setOffer(null); setErr(null) } }
}

export function RedoNote({ r }: { r: ReturnType<typeof useRedo> }) {
  if (!r.offer && !r.err) return null
  return (
    <div className="flex items-center gap-2 border-t border-border bg-background px-2 py-1.5 text-xs" data-review="redo-note">
      {r.offer ? <span className="min-w-0 flex-1 truncate text-muted-foreground">{r.offer.label}</span> : null}
      {r.err ? <span className="min-w-0 flex-1 text-destructive">{r.err}</span> : null}
      {r.offer ? (
        <Button variant="ghost" type="button" disabled={r.busy} className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium hover:bg-muted disabled:opacity-50 h-auto" onClick={() => void r.redo()} data-review="redo">
          {r.busy ? <HarborPulseDot /> : <Redo2 className="size-3" />} Redo
        </Button>
      ) : null}
      <Button variant="ghost" type="button" aria-label="Dismiss" className="rounded p-0.5 hover:bg-muted h-auto" onClick={r.dismiss}><X className="size-3" /></Button>
    </div>
  )
}
