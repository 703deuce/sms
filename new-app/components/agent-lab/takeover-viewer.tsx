'use client'

/**
 * GB-199 live browser takeover. When the agent hands its browser to the customer (sign-in, 2FA, a security check), this
 * shows the SAME live page the agent was on and sends the customer's clicks, typing and scrolling to it. "Done" ends the
 * takeover: the agent keeps that signed-in browser and continues. Frames and input go through /api/agent-lab/takeover with
 * the takeover's one-time token; nothing typed here is shown to the agent or kept in the chat.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, RotateCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

export type TakeoverInfo = { waiting: boolean; token?: string; reason?: string; expires_in_s?: number; streaming?: boolean }
type Ev = Record<string, unknown> & { t: string }

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch('/api/agent-lab/takeover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' })
  const d = (await r.json().catch(() => ({}))) as T & { error?: string }
  if (!r.ok) throw new Error(d?.error ?? `Request failed (${r.status})`)
  return d
}

/** The chat's takeover state: read once per chat, then re-read on focus and on live-stream events (never polled). */
export function useTakeover(conversationId: string | null): { info: TakeoverInfo | null; reload: () => Promise<void> } {
  const [info, setInfo] = useState<TakeoverInfo | null>(null)
  const reload = useCallback(async () => {
    if (!conversationId) return setInfo(null)
    try {
      const r = await fetch(`/api/agent-lab/takeover?conversation=${encodeURIComponent(conversationId)}`, { cache: 'no-store' })
      const d = (await r.json().catch(() => null)) as TakeoverInfo | null
      setInfo(r.ok && d ? d : null)
    } catch {
      /* keep the last state */
    }
  }, [conversationId])
  useEffect(() => {
    setInfo(null)
    if (!conversationId) return
    void reload()
    // COS-156 follow-up (no polling): re-read once when the customer comes back to the tab. Live changes arrive through
    // the chat's SSE events (status / items), which call reload(); opening the Live screen re-reads it too.
    const onBack = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    window.addEventListener('focus', onBack)
    document.addEventListener('visibilitychange', onBack)
    return () => {
      window.removeEventListener('focus', onBack)
      document.removeEventListener('visibilitychange', onBack)
    }
  }, [conversationId, reload])
  return { info, reload }
}

const SPECIAL = new Set(['Enter', 'Backspace', 'Tab', 'Escape', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'])

export function TakeoverViewer({ token, reason, agentName, onClose, onDone }: { token: string; reason?: string; agentName: string; onClose: () => void; onDone: () => Promise<void> }) {
  const [frame, setFrame] = useState<string | null>(null)
  const [meta, setMeta] = useState<{ url?: string; title?: string; width?: number; height?: number }>({})
  const [live, setLive] = useState(false)
  const [ended, setEnded] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const seq = useRef(0)
  const queue = useRef<Ev[]>([])
  const typed = useRef('')
  const imgRef = useRef<HTMLImageElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  // Event-driven live frames over SSE (zero client polling)
  useEffect(() => {
    const es = new EventSource(`/api/agent-lab/takeover?stream=1&token=${encodeURIComponent(token)}`)
    es.addEventListener('frame', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent<string>).data) as { seq?: number; frame?: string; meta?: typeof meta | null; live?: boolean }
        if (d.frame) {
          if (typeof d.seq === 'number') seq.current = d.seq
          setFrame(`data:image/jpeg;base64,${d.frame}`)
          if (d.meta) setMeta(d.meta)
        }
        setLive(!!d.live)
        setErr(null)
      } catch { /* ignore malformed frame */ }
    })
    es.addEventListener('state', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent<string>).data) as { live?: boolean }
        setLive(!!d.live)
        setErr(null)
      } catch { /* ignore */ }
    })
    es.addEventListener('ended', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent<string>).data) as { state?: string }
        setEnded(d.state || 'ended')
      } catch {
        setEnded('ended')
      }
      es.close()
    })
    es.addEventListener('err', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent<string>).data) as { error?: string }
        if (d.error) setErr(d.error)
      } catch { /* ignore */ }
    })
    return () => {
      es.close()
    }
  }, [token])

  // GB-210: input batches are serialized. The old 120 ms interval fired a new POST while the previous one was still in
  // flight, so under load batches landed out of order ("standard_user" arrived as "stanrdad_user"). Now one chain sends
  // batches strictly one after another; keys typed meanwhile wait in the buffer and go in the next batch as soon as the
  // previous POST has answered. flush() resolves once everything queued before it has been sent.
  const chain = useRef<Promise<void>>(Promise.resolve())
  const sending = useRef(false)
  const flush = useCallback((): Promise<void> => {
    const run = async () => {
      for (;;) {
        if (typed.current) { queue.current.push({ t: 'type', text: typed.current }); typed.current = '' }
        if (!queue.current.length) return
        const events = queue.current.splice(0, 50)
        try { await post({ action: 'input', token, events }) } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
      }
    }
    chain.current = chain.current.then(run, run)
    return chain.current
  }, [token])
  const triggerFlush = useCallback(() => {
    if (sending.current || (!typed.current && !queue.current.length)) return
    sending.current = true
    void flush().finally(() => {
      sending.current = false
      if (typed.current || queue.current.length) triggerFlush()
    })
  }, [flush])
  useEffect(() => { boxRef.current?.focus() }, [])

  const point = (clientX: number, clientY: number) => {
    const img = imgRef.current
    if (!img) return null
    const r = img.getBoundingClientRect()
    const w = meta.width || img.naturalWidth || r.width
    const h = meta.height || img.naturalHeight || r.height
    return { x: Math.round(((clientX - r.left) * w) / r.width), y: Math.round(((clientY - r.top) * h) / r.height) }
  }
  const push = (e: Ev) => {
    if (typed.current) { queue.current.push({ t: 'type', text: typed.current }); typed.current = '' }
    queue.current.push(e)
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background/95 p-3 backdrop-blur-sm" data-testid="takeover-viewer">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <KeyRound className="size-4 text-amber-600" />
        <span className="text-sm font-medium">You have {agentName}&apos;s browser</span>
        {reason ? <span className="text-xs text-muted-foreground">— {reason}</span> : null}
        <span className={`ml-1 rounded px-1.5 py-0.5 text-[10px] ${live ? 'bg-emerald-500/15 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>{live ? 'LIVE' : 'connecting…'}</span>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" onClick={() => push({ t: 'back' })} title="Back"><ArrowLeft /></Button>
          <Button size="sm" variant="outline" onClick={() => push({ t: 'reload' })} title="Reload"><RotateCw /></Button>
          <Button
            size="sm"
            disabled={busy}
            data-testid="takeover-done"
            onClick={async () => {
              setBusy(true)
              try { await flush(); await onDone() } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
            }}
          >
            {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Done — return to {agentName}
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose} title="Hide (the agent keeps waiting)"><X /></Button>
        </div>
      </div>
      <div className="mb-1 truncate text-xs text-muted-foreground">{meta.url ?? ''}</div>
      <div
        ref={boxRef}
        tabIndex={0}
        className="relative flex min-h-0 flex-1 items-start justify-center overflow-auto rounded-lg border border-border bg-muted/30 outline-none focus:ring-2 focus:ring-amber-500/40"
        onKeyDown={(e) => {
          if (e.metaKey || (e.ctrlKey && e.key.toLowerCase() === 'v')) return // let paste through (onPaste)
          if (e.key.length === 1 && !e.ctrlKey && !e.altKey) { typed.current += e.key; triggerFlush(); e.preventDefault(); return }
          if (SPECIAL.has(e.key) || (e.ctrlKey && e.key.length === 1)) { push({ t: 'key', key: (e.ctrlKey ? 'Control+' : '') + (e.shiftKey && e.key === 'Tab' ? 'Shift+Tab' : e.key) }); e.preventDefault() }
        }}
        onPaste={(e) => { const t = e.clipboardData.getData('text'); if (t) { typed.current += t; triggerFlush(); e.preventDefault() } }}
        onWheel={(e) => push({ t: 'wheel', dx: Math.round(e.deltaX), dy: Math.round(e.deltaY) })}
      >
        {frame ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imgRef}
            src={frame}
            alt={meta.title || 'Live browser'}
            draggable={false}
            className="max-w-full cursor-pointer select-none"
            onClick={(e) => { const p = point(e.clientX, e.clientY); if (p) push({ t: 'click', ...p }); boxRef.current?.focus() }}
            onDoubleClick={(e) => { const p = point(e.clientX, e.clientY); if (p) push({ t: 'dblclick', ...p }) }}
          />
        ) : (
          <div className="flex h-64 items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Opening the live browser…</div>
        )}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Click into the page and type as usual (paste works too). What you type goes only to this browser — it is not shown to {agentName} or saved in the chat.
        {ended ? ` This takeover has ended (${ended}).` : ''}
        {err ? <span className="text-destructive"> {err}</span> : null}
      </p>
    </div>
  )
}
