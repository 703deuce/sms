/**
 * Server-side trace helpers (route handlers, server actions, Prisma hooks). See ./core.ts for the row format.
 * currentRequestId() reads the x-request-id header the middleware put on the request; outside a request
 * (background work, scripts) it returns null. Never throws.
 */
import { emitTrace, TRACE_HEADER, validRequestId, traceOff, type EmitInput } from './core'

export async function currentRequestId(): Promise<string | null> {
  try {
    const mod = await import('next/headers')
    const h = await mod.headers()
    return validRequestId(h.get(TRACE_HEADER))
  } catch {
    return null
  }
}

/** Emit a server row tagged with the current request id (when there is one). Fire-and-forget. */
export function traceServer(i: Omit<EmitInput, 'src'> & { src?: EmitInput['src'] }): void {
  if (traceOff()) return
  const src = i.src || 'api'
  if (i.requestId !== undefined) {
    emitTrace({ ...i, src })
    return
  }
  void currentRequestId()
    .then((requestId) => emitTrace({ ...i, src, requestId }))
    .catch(() => undefined)
}
