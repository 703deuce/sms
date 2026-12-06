import { crmFetch } from '@/lib/server/customers'
import { relaySse } from '@/lib/server/sse-relay'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Live CRM updates for the browser: Server-Sent Events relayed from transovo-crm /v1/events (no polling). */
export async function GET(req: Request) {
  const upstream = await crmFetch('/v1/events', { timeoutMs: 0, signal: req.signal, headers: { Accept: 'text/event-stream' } })
  if (!upstream.ok || !upstream.body) return Response.json({ error: 'CRM live updates unavailable' }, { status: upstream.status || 502 })
  return relaySse(upstream, req)
}
