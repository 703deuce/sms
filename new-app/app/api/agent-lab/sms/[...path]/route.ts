import { smsFetch } from '@/lib/server/sms'

export const dynamic = 'force-dynamic'

/** /api/agent-lab/sms/<path> -> transovo-sms /v1/<path>. Same access model as the other /api/agent-lab proxies. */
const SEGMENT = /^[A-Za-z0-9_.+-]{1,120}$/
const ROOTS = new Set([
  'config', 'stats', 'conversations', 'messages', 'contacts', 'campaigns', 'keywords', 'templates', 'automations', 'triggers',
  'settings', 'numbers', 'compliance', 'agent', 'lists', 'segments', 'audience', 'media', 'links', 'balance',
  'optins', 'registrations', 'integrations', 'public', 'call-handling', 'webhooks',
])

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  if (!path?.length || !ROOTS.has(path[0]) || !path.every((s) => SEGMENT.test(s))) {
    return Response.json({ error: 'not found' }, { status: 404 })
  }
  const search = new URL(req.url).search
  // MMS image upload is raw bytes with the image's content type; everything else is JSON.
  const raw = path[0] === 'media' && req.method === 'POST'
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : raw ? await req.arrayBuffer() : await req.text()
  const headers = raw ? { 'Content-Type': req.headers.get('content-type') ?? 'application/octet-stream' } : undefined
  const r = await smsFetch(`/v1/${path.map(encodeURIComponent).join('/')}${search}`, { method: req.method, body: body || undefined, headers, timeoutMs: 60_000 })
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' } })
}

export const GET = proxy
export const POST = proxy
export const PATCH = proxy
export const PUT = proxy
export const DELETE = proxy
