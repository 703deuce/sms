'use client'

/**
 * GB-199 live browser takeover. When the agent hands its browser to the customer (sign-in, 2FA, a security check), this
 * streams LIVE H.264 video of that SAME browser page (CDP Page.startScreencast -> operator-svc fMP4 -> HTML5 <video> MSE)
 * and sends the customer's clicks, typing and scrolling to it. "Done" ends the takeover: the agent keeps that signed-in
 * browser and continues. Nothing typed here is shown to the agent or kept in the chat.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, RotateCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

export type TakeoverInfo = { waiting: boolean; token?: string; reason?: string; expires_in_s?: number; streaming?: boolean }
type Ev = Record<string, unknown> & { t: string }

const VIDEO_MIME = 'video/mp4; codecs="avc1.42E01F"'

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
  const [meta, setMeta] = useState<{ url?: string; title?: string; width?: number; height?: number }>({})
  const [videoReady, setVideoReady] = useState(false)
  const [live, setLive] = useState(false)
  const [ended, setEnded] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const queue = useRef<Ev[]>([])
  const typed = useRef('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  // Live H.264 fragmented MP4 video stream via Media Source Extensions (zero still-image polling)
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const ac = new AbortController()
    const videoUrl = `/api/agent-lab/takeover?video=1&token=${encodeURIComponent(token)}`

    if (typeof window === 'undefined' || !('MediaSource' in window) || !MediaSource.isTypeSupported(VIDEO_MIME)) {
      // Native progressive fMP4 fallback for browsers without MSE H.264 support (e.g. iOS Safari)
      video.src = videoUrl
      void video.play().catch(() => {})
      return () => {
        ac.abort()
        video.removeAttribute('src')
        video.load()
      }
    }

    const ms = new MediaSource()
    const objUrl = URL.createObjectURL(ms)
    video.src = objUrl

    let cancelled = false
    const onOpen = () => {
      if (cancelled) return
      let sb: SourceBuffer
      try {
        sb = ms.addSourceBuffer(VIDEO_MIME)
        sb.mode = 'sequence'
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Live video buffer failed')
        return
      }
      const pending: Uint8Array[] = []
      const pump = () => {
        if (cancelled || sb.updating || !pending.length || ms.readyState !== 'open') return
        const chunk = pending.shift()!
        try {
          sb.appendBuffer(chunk as BufferSource)
        } catch {
          /* drop malformed chunk */
        }
      }
      sb.addEventListener('updateend', () => {
        if (cancelled) return
        // Keep playback pinned to the live edge and trim old buffered video
        try {
          if (sb.buffered.length > 0) {
            const end = sb.buffered.end(sb.buffered.length - 1)
            const start = sb.buffered.start(0)
            if (end - video.currentTime > 1.2) video.currentTime = Math.max(0, end - 0.15)
            if (end - start > 30 && !sb.updating) sb.remove(start, end - 10)
          }
        } catch { /* ignore */ }
        pump()
      })

      void (async () => {
        try {
          const res = await fetch(videoUrl, { signal: ac.signal, cache: 'no-store' })
          if (!res.ok || !res.body) {
            if (!cancelled) setErr(`Live browser video unavailable (${res.status})`)
            return
          }
          const reader = res.body.getReader()
          for (;;) {
            const { value, done } = await reader.read()
            if (done || cancelled) break
            if (value && value.byteLength > 0) {
              pending.push(value)
              pump()
            }
          }
          if (!cancelled && ms.readyState === 'open' && !sb.updating) {
            try { ms.endOfStream() } catch { /* ignore */ }
          }
        } catch (e) {
          if (!cancelled && !(e instanceof DOMException && e.name === 'AbortError')) {
            setErr(e instanceof Error ? e.message : 'Live video stream interrupted')
          }
        }
      })()
    }

    ms.addEventListener('sourceopen', onOpen, { once: true })
    return () => {
      cancelled = true
      ac.abort()
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(objUrl)
    }
  }, [token])

  // Event-driven page metadata (url, title, viewport dimensions) + ended state over SSE (no still frames rendered)
  useEffect(() => {
    const es = new EventSource(`/api/agent-lab/takeover?stream=1&token=${encodeURIComponent(token)}`)
    es.addEventListener('frame', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent<string>).data) as { meta?: typeof meta | null; live?: boolean }
        if (d.meta) setMeta(d.meta)
        setLive(!!d.live)
        setErr(null)
      } catch { /* ignore malformed event */ }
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

  // GB-210: input batches are serialized and event-driven (zero polling).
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
    const el = videoRef.current
    if (!el) return null
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) return null
    const w = meta.width || el.videoWidth || r.width
    const h = meta.height || el.videoHeight || r.height
    return { x: Math.round(((clientX - r.left) * w) / r.width), y: Math.round(((clientY - r.top) * h) / r.height) }
  }
  const push = (e: Ev) => {
    if (typed.current) { queue.current.push({ t: 'type', text: typed.current }); typed.current = '' }
    queue.current.push(e)
    triggerFlush()
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background/95 p-3 backdrop-blur-sm" data-testid="takeover-viewer">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <KeyRound className="size-4 text-amber-600" />
        <span className="text-sm font-medium">You have {agentName}&apos;s browser</span>
        {reason ? <span className="text-xs text-muted-foreground">— {reason}</span> : null}
        <span className={`ml-1 rounded px-1.5 py-0.5 text-[10px] ${live || videoReady ? 'bg-emerald-500/15 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>{live || videoReady ? 'LIVE VIDEO' : 'connecting…'}</span>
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
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          draggable={false}
          aria-label={meta.title || 'Live browser video'}
          className={`max-w-full cursor-pointer select-none ${videoReady ? 'block' : 'hidden'}`}
          onLoadedData={() => { setVideoReady(true); void videoRef.current?.play().catch(() => {}) }}
          onClick={(e) => { const p = point(e.clientX, e.clientY); if (p) push({ t: 'click', ...p }); boxRef.current?.focus() }}
          onDoubleClick={(e) => { const p = point(e.clientX, e.clientY); if (p) push({ t: 'dblclick', ...p }) }}
        />
        {!videoReady ? (
          <div className="flex h-64 items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Opening live browser video…</div>
        ) : null}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Click into the page and type as usual (paste works too). What you type goes only to this browser — it is not shown to {agentName} or saved in the chat.
        {ended ? ` This takeover has ended (${ended}).` : ''}
        {err ? <span className="text-destructive"> {err}</span> : null}
      </p>
    </div>
  )
}
