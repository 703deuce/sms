import { receptionistFetch } from '@/lib/server/receptionist'

export const dynamic = 'force-dynamic'

/** /api/agent-lab/receptionist/<path> -> transovo-receptionist /v1/<path>. */
const SEGMENT = /^[A-Za-z0-9_.+-]{1,120}$/
// Roots mirror the service's /v1 routes: config (incl. config/draft and
// config/publish), setup, booking-health, kb and call-handling were added
// with the draft → review → go-live setup flow.
const ROOTS = new Set(['config', 'voices', 'test-session', 'calls', 'numbers', 'agent', 'integrations', 'setup', 'booking-health', 'kb', 'call-handling'])

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  if (!path?.length || !ROOTS.has(path[0]) || !path.every((s) => SEGMENT.test(s))) {
    return Response.json({ error: 'not found' }, { status: 404 })
  }
  const search = new URL(req.url).search
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text()
  const r = await receptionistFetch(`/v1/${path.map(encodeURIComponent).join('/')}${search}`, {
    method: req.method,
    body: body || undefined,
    // Voice samples revalidate with their ETag (the service answers 304 when unchanged).
    headers: req.headers.get('If-None-Match') ? { 'If-None-Match': req.headers.get('If-None-Match')! } : undefined,
    timeoutMs: path[0] === 'test-session' ? 20_000 : 30_000,
  })
  const headers = new Headers()
  headers.set('Content-Type', r.headers.get('Content-Type') ?? 'application/json')
  if (r.headers.get('Cache-Control')) headers.set('Cache-Control', r.headers.get('Cache-Control')!)
  if (r.headers.get('ETag')) headers.set('ETag', r.headers.get('ETag')!)
  return new Response(r.body, { status: r.status, headers })
}

export const GET = proxy
export const POST = proxy
export const PUT = proxy
export const PATCH = proxy
export const DELETE = proxy
