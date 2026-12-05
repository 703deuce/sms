'use client'

/**
 * Builder visual edits (Tony t2395u/t2396u; recipe from the edit-experience study). For static sites the preview gateway tags
 * plain-text elements with their source location and injects a small overlay only when this page's iframe asks (?al-edit=<origin>),
 * so sources stay clean and published sites never get it. The overlay posts text edits here; they are batched and written to the
 * source on Save (no AI call), each batch committed. Text that is not plain static text is handed to the agent.
 */
import { AlertTriangle, Crosshair, Loader2, MousePointerClick, Save, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { escapeHtmlText } from '@/lib/agent-lab/builder-code'
import {
  PreviewBridge, addLog, bridgeQuery, buildContext, describeView, newBridgeSession,
  type BuilderContext, type OverlayMessage, type OverlayMode, type PreviewLog, type SelectedElement,
} from '@/lib/agent-lab/preview-bridge'
import { codeAction } from './api'

export type PreviewStatus = { name: string; kind: string; version?: number }
/** One pending text edit: `src` = file:start:end (static HTML, tagged by the gateway) or `id` (React/Vite, our JSX tagger). */
type TextEdit = { key: string; src?: string | null; id?: string | null; old: string; text: string }

/** Legacy direct post (protocol 1). The Builder uses the bridge's post (private port, session + epoch) when it is connected. */
export function postToPreview(frame: HTMLIFrameElement | null, base: string | null, msg: Record<string, unknown>, bridge?: PreviewBridge | null) {
  if (bridge) return bridge.post(msg)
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
  const [mode, setModeState] = useState<OverlayMode>('off')
  const [pending, setPending] = useState<TextEdit[]>([])
  const [vars, setVars] = useState<Record<string, string> | null>(null)
  const [ready, setReady] = useState(false)
  // Select-and-ask (Lovable item 1): elements the customer picked, the preview's problems since the last message, and where they are.
  const [selected, setSelected] = useState<SelectedElement[]>([])
  const [logs, setLogs] = useState<PreviewLog[]>([])
  const [page, setPage] = useState<{ path: string | null; title: string | null }>({ path: null, title: null })
  const supported = status?.kind === 'static' || status?.kind === 'server'
  const origin = useMemo(() => (base ? new URL(base).origin : null), [base])
  const onAskRef = useRef(onAskAgent)
  onAskRef.current = onAskAgent
  const [bridge] = useState(() => new PreviewBridge(newBridgeSession(), () => undefined, () => null, null))

  useEffect(() => {
    bridge.setTarget(origin)
    setReady(false)
    setSelected([])
    setLogs([])
  }, [bridge, origin])

  useEffect(() => {
    const onMessage = (d: OverlayMessage) => {
      if (d.type === 'ready') {
        setReady(true)
        if (d.vars) setVars(d.vars as Record<string, string>)
        setPage({ path: typeof d.path === 'string' ? d.path : null, title: typeof d.title === 'string' ? d.title : null })
        setSelected([])
      }
      if (d.type === 'nav') setPage({ path: typeof d.path === 'string' ? d.path : null, title: typeof d.title === 'string' ? d.title : null })
      if (d.type === 'vars' && d.vars) setVars(d.vars as Record<string, string>)
      if (d.type === 'log' && d.entry && typeof d.entry === 'object') setLogs((l) => addLog(l, d.entry as PreviewLog))
      if (d.type === 'selected' && Array.isArray(d.elements)) setSelected((d.elements as SelectedElement[]).slice(0, 5))
      if (d.type === 'text-edit' && (d.src || d.id) && typeof d.old === 'string' && typeof d.text === 'string') {
        const src = (d.src as string | null) ?? null
        const id = (d.id as string | null) ?? null
        const key = src ? `s:${src}` : `i:${id}`
        const { old, text } = d as unknown as { old: string; text: string }
        setPending((l) => [...l.filter((x) => x.key !== key), { key, src, id, old: l.find((x) => x.key === key)?.old ?? old, text }])
      }
      if (d.type === 'pick-dynamic') {
        // Not plain static text: hand it to the agent WITH the element (select-and-ask), not just its words.
        if (d.element && typeof d.element === 'object') setSelected([d.element as SelectedElement])
        onAskRef.current(`Change this ${String(d.tag ?? 'element')} on the page${d.text ? ` ("${String(d.text).slice(0, 80)}")` : ''}: `)
      }
    }
    bridge.onMessage = onMessage
    bridge.frame = () => frameRef.current?.contentWindow
    const on = (e: MessageEvent) => {
      bridge.handleWindowMessage(e)
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [bridge, frameRef])

  const setMode = useCallback((m: OverlayMode) => {
    setModeState(m)
    bridge.setMode(m)
  }, [bridge])
  // A reloaded frame says hello again; the bridge hands it the current mode with the port.
  useEffect(() => {
    if (ready) bridge.setMode(mode)
  }, [ready, mode, bridge])

  const unselect = useCallback((i: number) => {
    setSelected((l) => l.filter((_, j) => j !== i))
    bridge.post({ type: 'unselect', index: i })
  }, [bridge])

  /** The context that rides with the next message. */
  const contextFor = useCallback((view: { pane: string; device: string; codeFile?: string | null; mobileTab?: string }): BuilderContext | null => {
    return buildContext({
      view: view.pane,
      viewDescription: describeView({ ...view, path: page.path, title: page.title, app: status?.name ?? null }),
      app: status?.name ?? null,
      path: page.path,
      selected,
      logs,
    })
  }, [page, status?.name, selected, logs])
  /** After the message was accepted: selection and problems start over (problems = "since the last message"). */
  const clearContext = useCallback(() => {
    setSelected([])
    setLogs([])
    bridge.post({ type: 'clear-selection' })
  }, [bridge])

  const frameQuery = origin && typeof window !== 'undefined' ? bridgeQuery(window.location.origin, bridge.session) : ''

  const save = useCallback(async () => {
    if (!status || !pending.length) return
    // Saved parts leave the pending list one by one: when a save is refused (the agent is working, or the file changed), the
    // edits not saved yet stay pending (never lost) and the error reaches the bar.
    const saved = new Set<(typeof pending)[number]>()
    const byFile = new Map<string, { items: (typeof pending)[number][]; edits: { at: [number, number]; old: string; new: string }[] }>()
    try {
      for (const p of pending) {
        if (p.id) {
          await codeAction(chat, 'edit', { app: status.name, id: p.id, old: p.old, new: p.text.trim() })
          saved.add(p)
          continue
        }
        const m = /^(.*):(\d+):(\d+)$/.exec(p.src ?? '')
        if (!m) {
          saved.add(p)   // not linked to a source location: nothing can be written (as before, it leaves the list)
          continue
        }
        const g = byFile.get(m[1]) ?? { items: [], edits: [] }
        g.items.push(p)
        g.edits.push({ at: [Number(m[2]), Number(m[3])], old: p.old, new: escapeHtmlText(p.text) })
        byFile.set(m[1], g)
      }
      for (const [file, g] of byFile) {
        await codeAction(chat, 'edit', { app: status.name, file, edits: g.edits, label: `${g.edits.length} text edit${g.edits.length === 1 ? '' : 's'}` })
        g.items.forEach((p) => saved.add(p))
      }
    } finally {
      if (saved.size) {
        setPending((l) => l.filter((p) => !saved.has(p)))
        onSaved()
      }
    }
  }, [chat, status, pending, onSaved])

  return {
    editing: mode === 'text', setEditing: (on: boolean) => setMode(on ? 'text' : 'off'),
    selecting: mode === 'select', setSelecting: (on: boolean) => setMode(on ? 'select' : 'off'),
    pending, setPending, vars, ready, supported, save, selected, unselect, logs, contextFor, clearContext, frameQuery, bridge,
  }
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

/** Composer strip: the elements picked in the preview (select-and-ask) and the preview problems that go with the next message. */
export function SelectedChips({ ve }: { ve: ReturnType<typeof useVisualEdits> }) {
  const errors = ve.logs.length
  if (!ve.selected.length && !errors && !ve.selecting) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5 pb-2 text-xs" data-builder="selected-chips">
      {ve.selecting && !ve.selected.length ? (
        <span className="inline-flex items-center gap-1 text-muted-foreground"><Crosshair className="size-3.5 text-violet-600" /> Click an element in the preview (Shift-click to add more)</span>
      ) : null}
      {ve.selected.map((e, i) => (
        <span key={`${e.selector}-${i}`} className="inline-flex max-w-[16rem] items-center gap-1 rounded-md border border-violet-300 bg-violet-50 px-2 py-0.5 text-violet-900 dark:border-violet-800 dark:bg-violet-950 dark:text-violet-100" title={e.selector} data-selected-chip={i}>
          <span className="font-mono">{e.tag}</span>
          {e.text ? <span className="truncate">{e.text.slice(0, 40)}</span> : null}
          <button type="button" aria-label={`Remove ${e.tag}`} onClick={() => ve.unselect(i)}><X className="size-3" /></button>
        </span>
      ))}
      {errors ? (
        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400" title={ve.logs.map((l) => l.text ?? `${l.method ?? ''} ${l.url ?? ''} ${l.status ?? ''}`).slice(-5).join('\n')} data-builder="preview-errors">
          <AlertTriangle className="size-3.5" /> {errors} preview problem{errors === 1 ? '' : 's'} will be sent with your message
        </span>
      ) : null}
    </div>
  )
}

export function SelectToggle({ ve, disabled }: { ve: ReturnType<typeof useVisualEdits>; disabled?: boolean }) {
  return (
    <Button
      type="button"
      variant={ve.selecting ? 'secondary' : 'ghost'}
      size="icon"
      aria-label="Select an element in the preview"
      aria-pressed={ve.selecting}
      title="Select an element in the preview and ask about it"
      onClick={() => ve.setSelecting(!ve.selecting)}
      disabled={disabled || !ve.supported}
      data-builder="select-toggle"
    >
      <Crosshair className="size-4" />
    </Button>
  )
}
