import { calFetch } from '@/lib/server/calendar'

export const dynamic = 'force-dynamic'

/** /api/agent-lab/cal/<path> -> transovo-cal /v1/<path>. */
const SEGMENT = /^[A-Za-z0-9_.:@+-]{1,200}$/
const ROOTS = new Set([
  'stats', 'settings', 'hosts', 'schedules', 'overrides', 'time-off',
  'booking-types', 'slots', 'holds', 'appointments', 'meetings', 'google',
  'contacts', 'reminders', 'calendars', 'search', 'public', 'outlook', 'connections',
])

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  if (!path?.length || !ROOTS.has(path[0]) || !path.every((s) => SEGMENT.test(s))) {
    return Response.json({ error: 'not found' }, { status: 404 })
  }
  const search = new URL(req.url).search
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text()
  const r = await calFetch(`/v1/${path.map(encodeURIComponent).join('/')}${search}`, { method: req.method, body: body || undefined, timeoutMs: 30_000 })
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' } })
}

export const GET = proxy
export const POST = proxy
export const PATCH = proxy
export const DELETE = proxy
