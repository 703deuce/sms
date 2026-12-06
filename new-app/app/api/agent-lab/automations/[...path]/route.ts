import { automationsFetch } from '@/lib/server/automations'

export const dynamic = 'force-dynamic'

/** /api/agent-lab/automations/<path> -> transovo-automations /v1/<path>. The browser never talks to the service directly. */
const SEGMENT = /^[A-Za-z0-9_.:@+-]{1,200}$/
const ROOTS = new Set(['stats', 'catalog', 'settings', 'templates', 'suggestions', 'automations', 'runs', 'composio', 'contacts', 'agent'])

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  if (!path?.length || !ROOTS.has(path[0]) || !path.every((s) => SEGMENT.test(s))) return Response.json({ error: 'not found' }, { status: 404 })
  const search = new URL(req.url).search
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text()
  const r = await automationsFetch(`/v1/${path.map(encodeURIComponent).join('/')}${search}`, { method: req.method, body: body || undefined, timeoutMs: 90_000 })
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' } })
}

export const GET = proxy
export const POST = proxy
export const PATCH = proxy
export const DELETE = proxy
