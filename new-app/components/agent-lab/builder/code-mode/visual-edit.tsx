'use client'

/**
 * Builder visual edits (Tony t2395u/t2396u; recipe from the edit-experience study). For static sites the preview gateway tags
 * plain-text elements with their source location and injects a small overlay only when this page's iframe asks (?al-edit=<origin>),
 * so sources stay clean and published sites never get it. The overlay posts text edits here; they are batched and written to the
 * source on Save (no AI call), each batch committed. Text that is not plain static text is handed to the agent.
 */
import { Loader2, MousePointerClick, Save, X } from 'lucide-react'
import { useCallback, useEffect, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { escapeHtmlText } from '@/lib/agent-lab/builder-code'
import { codeAction } from './api'

export type PreviewStatus = { name: string; kind: string; version?: number }
/** One pending text edit: `src` = file:start:end (static HTML, tagged by the gateway) or `id` (React/Vite, our JSX tagger). */
type TextEdit = { key: string; src?: string | null; id?: string | null; old: string; text: string }

export function postToPreview(frame: HTMLIFrameElement | null, base: string | null, msg: Record<string, unknown>) {
  if (!frame?.contentWindow || !base) return
  frame.contentWindow.postMessage({ target: 'agentlab-visual', ...msg }, new URL(base).origin)
}

export function useVisualEdits({ chat, base, status, frameRef, onSaved, onAskAgent }: {
  chat: string
  base: string | null
  status: PreviewStatus | null
  frameRef: RefObject<HTMLIFrameElement | null>
  onSaved: () => void
  onAskAgent: (text: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [pending, setPending] = useState<TextEdit[]>([])
  const [vars, setVars] = useState<Record<string, string> | null>(null)
  const [ready, setReady] = useState(false)
  const supported = status?.kind === 'static' || status?.kind === 'server'

  useEffect(() => {
    if (!base) return
    const origin = new URL(base).origin
    const on = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frameRef.current?.contentWindow) return
      const d = e.data as { source?: string; type?: string; src?: string | null; id?: string | null; old?: string; text?: string; vars?: Record<string, string>; tag?: string }
      if (d?.source !== 'agentlab-visual') return
      if (d.type === 'ready') {
        setReady(true)
        if (d.vars) setVars(d.vars)
        postToPreview(frameRef.current, base, { type: 'mode', editing })
      }
      if (d.type === 'vars' && d.vars) setVars(d.vars)
      if (d.type === 'text-edit' && (d.src || d.id) && typeof d.old === 'string' && typeof d.text === 'string') {
        const key = d.src ? `s:${d.src}` : `i:${d.id}`
        const { old, text } = d as { old: string; text: string }
        setPending((l) => [...l.filter((x) => x.key !== key), { key, src: d.src, id: d.id, old: l.find((x) => x.key === key)?.old ?? old, text }])
      }
      if (d.type === 'pick-dynamic') onAskAgent(`Change this ${d.tag ?? 'element'} on the page${d.text ? ` ("${d.text.slice(0, 80)}")` : ''}: `)
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [base, frameRef, editing, onAskAgent])

  useEffect(() => {
    postToPreview(frameRef.current, base, { type: 'mode', editing })
  }, [editing, base, frameRef])

  const save = useCallback(async () => {
    if (!status || !pending.length) return
    const byFile = new Map<string, { at: [number, number]; old: string; new: string }[]>()
    for (const p of pending) {
      if (p.id) {
        await codeAction(chat, 'edit', { app: status.name, id: p.id, old: p.old, new: p.text.trim() })
        continue
      }
      const m = /^(.*):(\d+):(\d+)$/.exec(p.src ?? '')
      if (!m) continue
      const list = byFile.get(m[1]) ?? []
      list.push({ at: [Number(m[2]), Number(m[3])], old: p.old, new: escapeHtmlText(p.text) })
      byFile.set(m[1], list)
    }
    for (const [file, edits] of byFile) await codeAction(chat, 'edit', { app: status.name, file, edits, label: `${edits.length} text edit${edits.length === 1 ? '' : 's'}` })
    setPending([])
    onSaved()
  }, [chat, status, pending, onSaved])

  return { editing, setEditing, pending, setPending, vars, ready, supported, save, editParam: supported && editing ? `?al-edit=${encodeURIComponent(typeof window === 'undefined' ? '' : window.location.origin)}` : '' }
}

export function VisualEditBar({ ve, running, onDiscard }: { ve: ReturnType<typeof useVisualEdits>; running: boolean; onDiscard: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (!ve.editing) return null
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-primary/5 px-3 py-1.5 text-xs" data-builder="visual-edit-bar">
      <MousePointerClick className="size-3.5 text-primary" />
      {!ve.supported ? (
        <span>Click-to-edit works on websites and web apps. For this phone app, describe the change in the chat.</span>
      ) : ve.pending.length ? (
        <span>{ve.pending.length} text change{ve.pending.length === 1 ? '' : 's'} not saved yet</span>
      ) : (
        <span>Click any text in the preview to change it. Press Enter when done. Other things: ask the agent.</span>
      )}
      {err ? <span className="text-destructive">{err}</span> : null}
      <span className="ml-auto flex gap-1">
        {ve.pending.length ? (
          <>
            <Button size="sm" variant="ghost" className="h-7" onClick={() => { ve.setPending([]); onDiscard() }}><X className="size-3.5" /> Discard</Button>
            <Button
              size="sm"
              className="h-7"
              disabled={busy || running}
              title={running ? 'Wait for the agent to finish' : undefined}
              onClick={async () => {
                setBusy(true)
                setErr(null)
                try {
                  await ve.save()
                } catch (e) {
                  setErr(e instanceof Error ? e.message : String(e))
                } finally {
                  setBusy(false)
                }
              }}
              data-visual-save
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Save
            </Button>
          </>
        ) : null}
        <Button size="sm" variant="ghost" className="h-7" onClick={() => ve.setEditing(false)}>Done</Button>
      </span>
    </div>
  )
}
