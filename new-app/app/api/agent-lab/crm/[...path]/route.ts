import { crmFetch } from '@/lib/server/customers'

export const dynamic = 'force-dynamic'

/** /api/agent-lab/crm/<path> -> transovo-crm /v1/<path>. Same access model as the other /api/agent-lab proxies. */
const SEGMENT = /^[A-Za-z0-9_.+-]{1,120}$/
const ROOTS = new Set(['stats', 'contacts', 'companies', 'pipelines', 'deals', 'tasks', 'notes', 'fields', 'search', 'bus', 'lists', 'segments', 'audiences', 'stages', 'settings', 'activities', 'reports', 'scores', 'integrations', 'sequences', 'team'])

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  if (!path?.length || !ROOTS.has(path[0]) || !path.every((s) => SEGMENT.test(s))) {
    return Response.json({ error: 'not found' }, { status: 404 })
  }
  const search = new URL(req.url).search
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text()
  const r = await crmFetch(`/v1/${path.map(encodeURIComponent).join('/')}${search}`, { method: req.method, body: body || undefined, timeoutMs: 30_000 })
  const headers: Record<string, string> = { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' }
  const cd = r.headers.get('Content-Disposition')
  if (cd) headers['Content-Disposition'] = cd
  return new Response(r.body, { status: r.status, headers })
}

export const GET = proxy
export const POST = proxy
export const PATCH = proxy
export const DELETE = proxy
