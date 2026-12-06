import { calFetch } from '@/lib/server/calendar'

export const dynamic = 'force-dynamic'

/** Public booking only. Never proxies owner or agent calendar routes. */
const SEGMENT = /^[A-Za-z0-9_.:@+-]{1,200}$/

function allowed(path: string[]) {
  if (path[0] !== 'public' || !path.every((s) => SEGMENT.test(s))) return false
  if (path[1] === 'manage' && path.length === 3) return true
  if (path.length === 3) return true
  if (path.length === 4 && (path[3] === 'slots' || path[3] === 'book')) return true
  return false
}

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  if (!path?.length || !allowed(path)) return Response.json({ error: 'not found' }, { status: 404 })
  if (req.method === 'POST' && !(path[3] === 'book' || path[1] === 'manage')) {
    return Response.json({ error: 'not found' }, { status: 404 })
  }
  const search = new URL(req.url).search
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text()
  const r = await calFetch(`/v1/${path.map(encodeURIComponent).join('/')}${search}`, { method: req.method, body: body || undefined, timeoutMs: 30_000 })
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' } })
}

export const GET = proxy
export const POST = proxy
