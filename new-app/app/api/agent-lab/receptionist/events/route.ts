import { receptionistFetch } from '@/lib/server/receptionist'
import { relaySse } from '@/lib/server/sse-relay'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Live receptionist config and call updates: SSE from transovo-receptionist /v1/events (no polling). */
export async function GET(req: Request) {
  const upstream = await receptionistFetch('/v1/events', { timeoutMs: 0, signal: req.signal, headers: { Accept: 'text/event-stream' } })
  if (!upstream.ok || !upstream.body) return Response.json({ error: 'Receptionist live updates unavailable' }, { status: upstream.status || 502 })
  return relaySse(upstream, req)
}
