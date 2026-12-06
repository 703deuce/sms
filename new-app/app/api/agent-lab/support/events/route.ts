import { supportFetch } from '@/lib/server/support'
import { relaySse } from '@/lib/server/sse-relay'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** SSE relay of transovo-support /v1/events for the agent (no polling). Not a customer-facing UI. */
export async function GET(req: Request) {
  const upstream = await supportFetch('/v1/events', { timeoutMs: 0, signal: req.signal, headers: { Accept: 'text/event-stream' } })
  if (!upstream.ok || !upstream.body) return Response.json({ error: 'Support live updates unavailable' }, { status: upstream.status || 502 })
  return relaySse(upstream, req)
}
