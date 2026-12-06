import { calFetch } from '@/lib/server/calendar'
import { relaySse } from '@/lib/server/sse-relay'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Live calendar updates: Server-Sent Events from transovo-cal /v1/events (no polling). */
export async function GET(req: Request) {
  const upstream = await calFetch('/v1/events', { timeoutMs: 0, signal: req.signal, headers: { Accept: 'text/event-stream' } })
  if (!upstream.ok || !upstream.body) return Response.json({ error: 'Calendar live updates unavailable' }, { status: upstream.status || 502 })
  return relaySse(upstream, req)
}
