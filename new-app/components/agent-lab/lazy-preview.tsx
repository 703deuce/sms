'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * Chat-open fix (Dec 15 2026): a chat with many presented files used to fire one /api/agent-lab/file request per card
 * the moment the history rendered (about 70 for the largest chat), each read through the chat host. Previews now load
 * only when their card is near the viewport, and the document fetches run at most PREVIEW_CONCURRENCY at a time.
 * NEXT_PUBLIC_AGENT_LAB_PREVIEWS_EAGER=1 restores the old behaviour (everything at once, nothing deferred).
 */
export const PREVIEWS_EAGER = process.env.NEXT_PUBLIC_AGENT_LAB_PREVIEWS_EAGER === '1'
export const PREVIEW_CONCURRENCY = 4
/** Start loading this far (px) before the card scrolls into view. */
const NEAR_PX = 400

/** Renders its children once it is near the viewport (and keeps them rendered afterwards). */
export function NearViewport({ children, minHeight = 120 }: { children: ReactNode; minHeight?: number }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [near, setNear] = useState(PREVIEWS_EAGER || typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (near) return
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true)
          io.disconnect()
        }
      },
      { rootMargin: NEAR_PX + 'px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [near])
  if (near) return <>{children}</>
  return <div ref={ref} style={{ minHeight }} className="w-full rounded bg-muted/40" data-preview-pending="1" />
}

let active = 0
const waiting: Array<() => void> = []
function release() {
  active--
  const next = waiting.shift()
  if (next) next()
}

/** fetch() for previews: at most PREVIEW_CONCURRENCY run at once; the rest wait their turn (or drop out when aborted). */
export async function previewFetch(url: string, init?: RequestInit): Promise<Response> {
  if (PREVIEWS_EAGER) return fetch(url, init)
  if (active >= PREVIEW_CONCURRENCY) {
    await new Promise<void>((resolve, reject) => {
      const go = () => {
        init?.signal?.removeEventListener('abort', onAbort)
        resolve()
      }
      const onAbort = () => {
        const i = waiting.indexOf(go)
        if (i >= 0) waiting.splice(i, 1)
        reject(new DOMException('Aborted', 'AbortError'))
      }
      init?.signal?.addEventListener('abort', onAbort)
      waiting.push(go)
    })
  }
  active++
  try {
    const res = await fetch(url, init)
    // The slot is held until the body is read by the caller or the response is dropped; release on headers to keep it simple.
    return res
  } finally {
    release()
  }
}
