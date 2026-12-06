import { ctFetch } from '@/lib/server/calltrack'

export const dynamic = 'force-dynamic'

/** Call recording audio with Range passthrough so the player can seek. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return Response.json({ error: 'not found' }, { status: 404 })
  const headers: Record<string, string> = {}
  const range = req.headers.get('range')
  if (range) headers.Range = range
  const r = await ctFetch(`/v1/calls/${id}/recording`, { headers, timeoutMs: 0, signal: req.signal })
  if (!r.ok && r.status !== 206) return Response.json({ error: 'recording not available' }, { status: r.status })
  const out = new Headers()
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const v = r.headers.get(h)
    if (v) out.set(h, v)
  }
  out.set('Cache-Control', 'private, no-store')
  return new Response(r.body, { status: r.status, headers: out })
}
