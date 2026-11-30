/**
 * Next.js instrumentation. Platform trace (Platform Supervisor prerequisite A): every error thrown while serving a
 * request (route handler, server component, server action, middleware) becomes one `[trace]` row with the
 * request id the middleware assigned, so the reviewer can find it by that id. Kill switch: TRACE_OFF=1.
 * Never throws; never changes how the error is handled (Next still logs and responds as before).
 */
import { emitTrace, TRACE_HEADER } from './lib/trace/core'

export function register(): void {
  // nothing to set up; rows go to stdout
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
