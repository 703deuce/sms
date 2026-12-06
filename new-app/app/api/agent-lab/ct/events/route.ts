import { ctFetch } from '@/lib/server/calltrack'

export const dynamic = 'force-dynamic'

/** Live call tracking updates: Server-Sent Events from transovo-calltrack /v1/events (no polling). */
export async function GET(req: Request) {
  const upstream = await ctFetch('/v1/events', { timeoutMs: 0, signal: req.signal, headers: { Accept: 'text/event-stream' } })
  if (!upstream.ok || !upstream.body) return Response.json({ error: 'Call tracking live updates unavailable' }, { status: upstream.status || 502 })
  return new Response(upstream.body, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' },
  })
}
