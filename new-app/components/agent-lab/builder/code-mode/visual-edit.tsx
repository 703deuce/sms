'use client'
import { HarborPulseDot } from '../harbor-ui'

/**
 * Builder visual edits (Tony t2395u/t2396u; recipe from the edit-experience study). For static sites the preview gateway tags
 * each element with its source location and injects a small overlay only when this page's iframe asks (?al-edit=<origin>),
 * so sources stay clean and published sites never get it. LC9 (Tony's test of chat 2616d31d): an edit used to wait for a Save
 * click (Done hid it, the next agent edit or a reload lost it, and no History version was made). Now each edited element is saved
 * the moment the customer leaves it (Enter / click away): one request, written to the source (text runs only, so inline markup
 * such as <span>/<em>/<br> and entities stay), committed as a version. While the agent works the server answers 423: the edit
 * stays here and is saved as soon as the turn ends (no polling: the stream's running flag flips). No AI call.
 */
import { AlertTriangle, Crosshair, MousePointerClick, Redo2, Save, Undo2, X } from 'lucide-react'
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
type TextEdit = { key: string; seq: number; src?: string | null; id?: string | null; h?: string | null; old: string; text: string; segs?: { old: string[]; new: string[] } }
let editSeq = 0

/** Legacy direct post (protocol 1). The Builder uses the bridge's post (private port, session + epoch) when it is connected. */
export function postToPreview(frame: HTMLIFrameElement | null, base: string | null, msg: Record<string, unknown>, bridge?: PreviewBridge | null) {
  if (bridge) return bridge.post(msg)
  if (!frame?.contentWindow || !base) return
  frame.contentWindow.postMessage({ target: 'agentlab-visual', ...msg }, new URL(base).origin)
}

export function useVisualEdits({ chat, base, status, frameRef, onSaved, onAskAgent, running = false }: {
  chat: string
  base: string | null
  status: PreviewStatus | null
  frameRef: RefObject<HTMLIFrameElement | null>
  onSaved: () => void
  onAskAgent: (text: string) => void
  running?: boolean
}) {
  const [mode, setModeState] = useState<OverlayMode>('off')
  const [pending, setPending] = useState<TextEdit[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [waitAgent, setWaitAgent] = useState(false)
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
        const segs = d.segs && typeof d.segs === 'object' && Array.isArray((d.segs as { old?: unknown }).old) && Array.isArray((d.segs as { new?: unknown }).new)
          ? (d.segs as { old: string[]; new: string[] }) : undefined
        const h = typeof d.h === 'string' ? d.h : null
        setError(null)
        setWaitAgent(false)
        // static text: every edit is its own step (the overlay sends each one against the text it last saved), kept in order;
        // React text (tagger id): the newest replaces an unsaved one, keeping the first "old"
        setPending((l) => (src && segs
          ? [...l, { key, seq: ++editSeq, src, id, h, old, text, segs }]
          : [...l.filter((x) => x.key !== key), { key, seq: ++editSeq, src, id, old: l.find((x) => x.key === key)?.old ?? old, text }]))
      }
      if (d.type === 'text-edit-refused' && typeof d.reason === 'string') setError(d.reason)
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

  const [clientOrigin, setClientOrigin] = useState('')
  useEffect(() => {
    setClientOrigin(window.location.origin)
  }, [])
  const frameQuery = origin && clientOrigin ? bridgeQuery(clientOrigin, bridge.session) : ''

  const save = useCallback(async () => {
    if (!status || !pending.length) return
    // In order, one request per edit. Saved edits leave the list; 423 (the agent is working) keeps the rest and waits for the turn
    // to end; any other refusal (the page changed, a script builds that text) drops that edit with the reason shown.
    const done = new Set<number>()
    setSaving(true)
    try {
      for (const p of pending) {
        try {
          if (p.id) await codeAction(chat, 'edit', { app: status.name, id: p.id, old: p.old, new: p.text.trim() })
          else if (p.src && p.segs) await codeAction(chat, 'text-edit', { app: status.name, src: p.src, h: p.h ?? null, segs: p.segs })
          else if (p.src) {
            const m = /^(.*):(\d+):(\d+)$/.exec(p.src)
            if (m) await codeAction(chat, 'edit', { app: status.name, file: m[1], edits: [{ at: [Number(m[2]), Number(m[3])], old: p.old, new: escapeHtmlText(p.text) }], label: 'text edit' })
          }
          done.add(p.seq)
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          if (/\b423\b|agent is working/i.test(msg)) { setWaitAgent(true); break }
          done.add(p.seq)
          setError(msg)
        }
      }
    } finally {
      setSaving(false)
      if (done.size) {
        setPending((l) => l.filter((p) => !done.has(p.seq)))
        onSaved()
      }
    }
  }, [chat, status, pending, onSaved])
  // Auto-save: as soon as an edit arrives, and again when the agent's turn ends (the running flag from the live stream).
  const saveRef = useRef(save)
  saveRef.current = save
  const wasRunning = useRef(running)
  useEffect(() => {
    if (wasRunning.current && !running) setWaitAgent(false)   // the agent's turn ended: try the kept edits again
    wasRunning.current = running
  }, [running])
  useEffect(() => {
    if (!pending.length || saving || waitAgent) return
    void saveRef.current()
  }, [pending, saving, waitAgent])

  return {
    editing: mode === 'text', setEditing: (on: boolean) => setMode(on ? 'text' : 'off'),
    selecting: mode === 'select', setSelecting: (on: boolean) => setMode(on ? 'select' : 'off'),
    pending, setPending, vars, ready, supported, save, saving, error, setError, waitAgent, selected, unselect, logs, contextFor, clearContext, frameQuery, bridge,
  }
}

export function VisualEditBar({ ve, running, onDiscard, onUndo, onRedo }: { ve: ReturnType<typeof useVisualEdits>; running: boolean; onDiscard: () => void; onUndo?: () => void; onRedo?: () => void }) {
  if (!ve.editing) return null
  const n = ve.pending.length
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-primary/5 px-3 py-1.5 text-xs" data-builder="visual-edit-bar">
      <MousePointerClick className="size-3.5 text-primary" />
      {!ve.supported ? (
        <span>Click-to-edit works on websites and web apps. For this phone app, describe the change in the chat.</span>
      ) : n && (ve.waitAgent || running) ? (
        <span data-visual-waiting>{n} text change{n === 1 ? '' : 's'} kept here; saved as soon as the agent finishes</span>
      ) : n || ve.saving ? (
        <span className="inline-flex items-center gap-1" data-visual-saving><HarborPulseDot /> Saving your change…</span>
      ) : (
        <span>Click any text in the preview to change it. Press Enter or click away to save it. Other things: ask the agent.</span>
      )}
      {ve.error ? <span className="text-destructive" data-visual-error>{ve.error}</span> : null}
      <span className="ml-auto flex items-center gap-1">
        {onUndo ? (
          <Button size="sm" variant="ghost" className="h-7 px-2" disabled={running || ve.saving} onClick={onUndo} title="Undo last edit" data-visual-undo>
            <Undo2 className="size-3.5" /> <span className="max-sm:hidden">Undo</span>
          </Button>
        ) : null}
        {onRedo ? (
          <Button size="sm" variant="ghost" className="h-7 px-2" disabled={running || ve.saving} onClick={onRedo} title="Redo edit" data-visual-redo>
            <Redo2 className="size-3.5" /> <span className="max-sm:hidden">Redo</span>
          </Button>
        ) : null}
        {n && (ve.waitAgent || running) ? (
          <Button size="sm" variant="ghost" className="h-7" onClick={() => { ve.setPending([]); onDiscard() }}><X className="size-3.5" /> Discard</Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          className="h-7"
          onClick={() => {
            // Done never drops an edit: anything not saved yet is saved first (or stays queued for the end of the agent's turn)
            if (ve.pending.length && !running && !ve.waitAgent) void ve.save()
            ve.setEditing(false)
          }}
          data-visual-done
        >
          {ve.saving ? <Save className="size-3.5" /> : null} Done
        </Button>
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
        <span className="inline-flex items-center gap-1 text-muted-foreground"><Crosshair className="size-3.5 text-blue-600" /> Click an element in the preview (Shift-click to add more)</span>
      ) : null}
      {ve.selected.map((e, i) => (
        <span key={`${e.selector}-${i}`} className="inline-flex max-w-[16rem] items-center gap-1 rounded-md border border-blue-300 bg-blue-50 px-2 py-0.5 text-blue-900 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100" title={e.selector} data-selected-chip={i}>
          <span className="font-mono">{e.tag}</span>
          {e.text ? <span className="truncate">{e.text.slice(0, 40)}</span> : null}
          <Button variant="ghost" className="h-auto" type="button" aria-label={`Remove ${e.tag}`} onClick={() => ve.unselect(i)}><X className="size-3" /></Button>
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
      className="max-md:size-11"
      data-builder="select-toggle"
    >
      <Crosshair className="size-4" />
    </Button>
  )
}
