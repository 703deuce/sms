import { supportFetch } from '@/lib/server/support'

export const dynamic = 'force-dynamic'

/** Live support-ask updates for the browser: Server-Sent Events relayed from transovo-support /v1/events (no polling). */
export async function GET(req: Request) {
  const upstream = await supportFetch('/v1/events', { timeoutMs: 0, signal: req.signal, headers: { Accept: 'text/event-stream' } })
  if (!upstream.ok || !upstream.body) return Response.json({ error: 'Support live updates unavailable' }, { status: upstream.status || 502 })
  return new Response(upstream.body, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' },
  })
}
