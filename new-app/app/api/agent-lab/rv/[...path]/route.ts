import { rvFetch } from '@/lib/server/reviews'

export const dynamic = 'force-dynamic'

/** /api/agent-lab/rv/<path> -> transovo-reviews /v1/<path>. Only the allowlisted roots are reachable from the browser. */
const SEGMENT = /^[A-Za-z0-9_.:@+-]{1,200}$/
const ROOTS = new Set([
  'setup', 'stats', 'leaderboard', 'settings', 'sites', 'google', 'connections', 'reviews', 'shares', 'requests',
  'campaigns', 'templates', 'feedback', 'staff', 'widgets', 'contacts', 'competitors', 'nps', 'alert-outcomes',
])

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  if (!path?.length || !ROOTS.has(path[0]) || !path.every((s) => SEGMENT.test(s))) {
    return Response.json({ error: 'not found' }, { status: 404 })
  }
  const search = new URL(req.url).search
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text()
  const r = await rvFetch(`/v1/${path.map(encodeURIComponent).join('/')}${search}`, { method: req.method, body: body || undefined, timeoutMs: 90_000 })
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' } })
}

export const GET = proxy
export const POST = proxy
export const PATCH = proxy
