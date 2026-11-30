'use client'

/**
 * Platform trace, browser side (Platform Supervisor prerequisite A).
 * - Every same-origin fetch to /api/* gets an `x-request-id` header (b-<time>-<random>) unless it already has one,
 *   so the middleware, the route and any worker job it queues all carry the browser's id.
 * - The console shows `[trace]` lines: the id for each API call, and the status for failed ones.
 * - Uncaught errors and unhandled promise rejections are sent (scrubbed, rate-limited) to /api/trace/client.
 * Only string/URL inputs are tagged; Request objects, cross-origin calls and streaming bodies are left exactly as
 * they were. Turned off with TRACE_OFF=1 on the server (the layout then does not render this component).
 */
import { useEffect } from 'react'
import { newRequestId, scrub, TRACE_HEADER } from '@/lib/trace/core'

type TraceWindow = Window & {
  __transovoTrace?: { installed: boolean; recent: Array<{ id: string; path: string; status?: number; at: number }> }
}

const MAX_REPORTS = 20

function apiPath(input: unknown): string | null {
  try {
    let raw: string
    if (typeof input === 'string') raw = input
    else if (input instanceof URL) raw = input.href
    else return null
    const u = new URL(raw, window.location.href)
    if (u.origin !== window.location.origin) return null
    return u.pathname.startsWith('/api/') ? u.pathname : null
  } catch {
    return null
  }
}

export function TraceBridge() {
  useEffect(() => {
    const w = window as TraceWindow
    if (w.__transovoTrace?.installed) return
    const state = { installed: true, recent: [] as Array<{ id: string; path: string; status?: number; at: number }> }
    w.__transovoTrace = state
    const remember = (e: { id: string; path: string; status?: number; at: number }) => {
      state.recent.push(e)
      if (state.recent.length > 50) state.recent.shift()
    }

    const original = window.fetch.bind(window)
    const traced: typeof window.fetch = (input, init) => {
      const path = apiPath(input)
      if (!path || path.startsWith('/api/trace/')) return original(input, init)
      let id: string
      let nextInit: RequestInit | undefined
      try {
        const headers = new Headers(init?.headers)
        const existing = headers.get(TRACE_HEADER)
        id = existing || newRequestId('b')
        if (!existing) headers.set(TRACE_HEADER, id)
        nextInit = { ...(init || {}), headers }
      } catch {
        return original(input, init)
      }
      const at = Date.now()
      return original(input, nextInit).then(
        (res) => {
          try {
            remember({ id, path, status: res.status, at })
            if (!res.ok) console.warn(`[trace] ${res.status} ${path} request_id=${id}`)
            else console.debug(`[trace] ${res.status} ${path} request_id=${id} ${Date.now() - at}ms`)
          } catch {
            /* ignore */
          }
          return res
        },
        (err) => {
          try {
            remember({ id, path, at })
            if (!(err && (err as { name?: string }).name === 'AbortError')) console.warn(`[trace] network-fail ${path} request_id=${id}`)
          } catch {
            /* ignore */
          }
          throw err
        },
      )
    }
    window.fetch = traced

    let reports = 0
    const report = (kind: string, message: string, stack?: string) => {
      try {
        if (reports >= MAX_REPORTS) return
        reports += 1
        const last = state.recent[state.recent.length - 1]
        const body = JSON.stringify({
          kind,
          message: scrub(message).slice(0, 600),
          stack: scrub(stack || '').split('\n').slice(0, 6).join('\n').slice(0, 1200),
          page: window.location.pathname,
          last_request_id: last && Date.now() - last.at < 60_000 ? last.id : undefined,
        })
        const id = newRequestId('b')
        console.warn(`[trace] browser-${kind} request_id=${id}: ${scrub(message).slice(0, 200)}`)
        void original('/api/trace/client', {
          method: 'POST',
          headers: { 'content-type': 'application/json', [TRACE_HEADER]: id },
          body,
          keepalive: true,
        }).catch(() => undefined)
      } catch {
        /* ignore */
      }
    }
    const onError = (ev: ErrorEvent) => report('error', ev.message || 'error', ev.error?.stack)
    const onRejection = (ev: PromiseRejectionEvent) => {
      const r = ev.reason as { message?: string; stack?: string } | string | undefined
      report('unhandledrejection', typeof r === 'string' ? r : r?.message || 'unhandled rejection', typeof r === 'string' ? '' : r?.stack)
    }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [])
  return null
}
