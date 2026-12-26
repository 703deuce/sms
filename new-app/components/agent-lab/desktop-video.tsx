'use client'

/**
 * Live video of the agent's computer. This is the existing noVNC desktop view (x11vnc -> desktop service websockify),
 * served through transovo.ai by /api/agent-lab/desktop/view. The picture updates when the screen changes, like a video.
 * It is not a still picture and nothing here reloads it on a timer. Mouse and keyboard go straight to the desktop.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Monitor } from 'lucide-react'
import { cn } from '@/lib/utils'

export const DESKTOP_VIDEO_SRC =
  '/api/agent-lab/desktop/view/novnc/vnc.html?autoconnect=1&resize=scale&reconnect=1&path=/api/agent-lab/desktop/view/websockify'

/** True when the captured desktop has no visible content (for example, the display has not started). */
export function isBlankDesktop(data: ArrayLike<number>): boolean {
  for (let i = 0; i + 2 < data.length; i += 4) {
    if (data[i] > 12 || data[i + 1] > 12 || data[i + 2] > 12) return false
  }
  return true
}

export function DesktopVideo({ className }: { className?: string }) {
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const [state, setState] = useState<'starting' | 'idle' | 'live'>('starting')
  const cleanupRef = useRef<(() => void) | null>(null)

  const inspect = useCallback(() => {
    cleanupRef.current?.()
    cleanupRef.current = null
    let doc: Document | null = null
    try {
      doc = frameRef.current?.contentDocument ?? null
    } catch {
      doc = null
    }
    if (!doc) {
      setState('live')
      return
    }
    const d = doc
    // noVNC prints the upstream host in its status line and page title. Never show those to customers.
    if (!d.getElementById('transovo-desktop-privacy')) {
      const style = d.createElement('style')
      style.id = 'transovo-desktop-privacy'
      style.textContent = '#noVNC_status,#noVNC_transition_text,#noVNC_control_bar_hint{display:none!important}html,body{background:#f5f8ff!important}'
      ;(d.head || d.documentElement).appendChild(style)
    }
    const scrub = () => {
      if (d.title !== 'Agent computer') d.title = 'Agent computer'
      for (const id of ['noVNC_status', 'noVNC_transition_text']) {
        const el = d.getElementById(id)
        if (el && el.textContent) el.textContent = ''
      }
    }
    scrub()
    const observer = new MutationObserver(scrub)
    observer.observe(d.documentElement, { childList: true, subtree: true, characterData: true })

    const startedAt = Date.now()
    const sample = document.createElement('canvas')
    sample.width = 32
    sample.height = 18
    const check = () => {
      const canvas = d.querySelector('canvas')
      if (!canvas || !canvas.width || !canvas.height) {
        setState((s) => (s === 'starting' && Date.now() - startedAt < 3000 ? 'starting' : 'idle'))
        return
      }
      try {
        const ctx = sample.getContext('2d', { willReadFrequently: true })
        if (!ctx) {
          setState('live')
          return
        }
        ctx.clearRect(0, 0, 32, 18)
        ctx.drawImage(canvas, 0, 0, 32, 18)
        setState(isBlankDesktop(ctx.getImageData(0, 0, 32, 18).data) ? 'idle' : 'live')
      } catch {
        setState('live')
      }
    }
    // Local canvas inspection only; this makes no network requests.
    const first = window.setTimeout(check, 800)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') check()
    }, 1500)
    cleanupRef.current = () => {
      observer.disconnect()
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    // If the frame never finishes loading, stop showing the opening message.
    const fallback = window.setTimeout(() => {
      if (!cleanupRef.current) {
        let ready = false
        try {
          const d = frameRef.current?.contentDocument
          ready = Boolean(d && d.URL !== 'about:blank' && d.body)
        } catch { /* cross-origin frame */ }
        if (ready) inspect()
        else setState((s) => (s === 'starting' ? 'idle' : s))
      }
    }, 4000)
    return () => {
      window.clearTimeout(fallback)
      cleanupRef.current?.()
    }
  }, [inspect])

  return (
    <div className={cn('relative aspect-video w-full overflow-hidden rounded-lg border border-border bg-[#f5f8ff] dark:bg-muted', className)} data-testid="desktop-video" data-state={state}>
      <iframe
        ref={frameRef}
        src={DESKTOP_VIDEO_SRC}
        onLoad={inspect}
        onError={() => setState('idle')}
        title="Live video of your agent's computer"
        className={cn('absolute inset-0 h-full w-full border-0 bg-[#f5f8ff] transition-opacity', state === 'live' ? 'opacity-100' : 'opacity-0')}
        allow="clipboard-read; clipboard-write; fullscreen"
      />
      {state !== 'live' ? (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-blue-50/80 via-white to-slate-50 p-4 text-center dark:from-card dark:via-card dark:to-muted" data-testid="desktop-idle-state" role="status">
          <div className="max-w-xs">
            <span className="mx-auto flex size-10 items-center justify-center rounded-xl bg-white text-blue-600 shadow-2xs ring-1 ring-blue-100 dark:bg-card dark:ring-border">
              <Monitor className="size-5" />
            </span>
            <p className="mt-2.5 text-sm font-semibold text-foreground">
              {state === 'starting' ? 'Opening your agent’s computer…' : 'Your agent’s computer is idle'}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {state === 'starting'
                ? 'The live screen will appear here in a moment.'
                : 'The live screen will appear here automatically when your agent starts using its browser or desktop.'}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  )
}
