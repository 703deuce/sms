/**
 * Next.js instrumentation. Platform trace (Platform Supervisor prerequisite A): every error thrown while serving a
 * request (route handler, server component, server action, middleware) becomes one `[trace]` row with the
 * request id the middleware assigned, so the reviewer can find it by that id. Kill switch: TRACE_OFF=1.
 * Never throws; never changes how the error is handled (Next still logs and responds as before).
 */
import { emitTrace, TRACE_HEADER } from './lib/trace/core'
import { endAllSseStreams } from './lib/server/sse-relay'

export async function register(): Promise<void> {
  // nothing to set up; rows go to stdout
  // Live desktop video: forward the noVNC websocket upgrade on this same server to the existing desktop service.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try {
      const { installDesktopVideoUpgrade } = await import('./lib/server/desktop-video-upgrade')
      installDesktopVideoUpgrade()
    } catch (err) {
      console.error('[desktop-video] upgrade hook not installed', err instanceof Error ? err.message : err)
    }
  }
  // CR3 (test pass Dec 6 2026): a container swap used to kill open SSE streams mid-chunk, and Traefik then reset
  // the HTTP/2 stream (ERR_HTTP2_PROTOCOL_ERROR). sse-relay keeps a registry so a shutting-down server can end
  // each stream cleanly first; this is the caller. The wrapper (scripts/start-production.mjs) forwards SIGTERM to
  // this process. Ending the streams is synchronous; the signal is then re-raised so the server exits as usual.
  // Never throws.
  try {
    if (typeof process !== 'undefined' && typeof process.on === 'function') {
      let shuttingDown = false
      for (const sig of ['SIGTERM', 'SIGINT'] as const) {
        process.on(sig, () => {
          if (shuttingDown) return
          shuttingDown = true
          try {
            endAllSseStreams()
          } catch {
            /* ending streams must never block shutdown */
          }
          try {
            process.removeAllListeners(sig)
            process.kill(process.pid, sig)
          } catch {
            /* fall through; the platform will kill the process */
          }
        })
      }
    }
  } catch {
    /* instrumentation must never break startup */
  }
}

type ReqInfo = { path?: string; method?: string; headers?: Record<string, string | string[] | undefined> }
type CtxInfo = { routerKind?: string; routePath?: string; routeType?: string; renderSource?: string }

export async function onRequestError(err: unknown, request: ReqInfo, context: CtxInfo): Promise<void> {
  try {
    const h = request?.headers?.[TRACE_HEADER]
    const requestId = Array.isArray(h) ? h[0] : h
    const e = err as { name?: string; message?: string; digest?: string; stack?: string; code?: string } | null
    const path = String(request?.path || '').split('?')[0]
    emitTrace({
      src: path.startsWith('/api/') ? 'api' : 'web',
      kind: 'error',
      name: `${request?.method || 'GET'} ${context?.routePath || path}`,
      status: 'error',
      requestId: requestId || null,
      detail: `${e?.name || 'Error'}: ${e?.message || String(err)}`,
      data: {
        path,
        route: context?.routePath,
        route_type: context?.routeType,
        render_source: context?.renderSource,
        digest: e?.digest,
        code: e?.code,
        stack: (e?.stack || '').split('\n').slice(0, 8).join('\n'),
      },
    })
  } catch {
    /* tracing must never break error handling */
  }
}
