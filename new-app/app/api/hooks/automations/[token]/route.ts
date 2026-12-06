import { automationsFetch } from '@/lib/server/automations'

export const dynamic = 'force-dynamic'

/**
 * Public address another app posts to in order to start an automation (trigger "webhook.received").
 * The secret token in the path is the whole credential; the service looks it up and starts the automation.
 */
const TOKEN = /^[A-Za-z0-9_-]{12,80}$/

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params
  if (!TOKEN.test(token)) return Response.json({ error: 'not found' }, { status: 404 })
  const text = await req.text()
  if (text.length > 200_000) return Response.json({ error: 'payload too large' }, { status: 413 })
  const r = await automationsFetch(`/v1/hooks/${encodeURIComponent(token)}`, { method: 'POST', body: text || '{}', headers: { 'Content-Type': req.headers.get('content-type') ?? 'application/json' }, timeoutMs: 30_000 })
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' } })
}
