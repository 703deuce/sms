import { rvFetch } from '@/lib/server/reviews'
import { relaySse } from '@/lib/server/sse-relay'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Live reviews updates: Server-Sent Events from transovo-reviews /v1/events (no polling). */
export async function GET(req: Request) {
  const upstream = await rvFetch('/v1/events', { timeoutMs: 0, signal: req.signal, headers: { Accept: 'text/event-stream' } })
  if (!upstream.ok || !upstream.body) return Response.json({ error: 'Reviews live updates unavailable' }, { status: upstream.status || 502 })
  return relaySse(upstream, req)
}
