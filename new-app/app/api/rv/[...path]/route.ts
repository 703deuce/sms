import { rvFetch } from '@/lib/server/reviews'

export const dynamic = 'force-dynamic'

/**
 * Public review endpoints (no login): the review landing page, the public reviews page and website widgets.
 * GET page/<code> | business/<slug> | widget/<key> | qr/<code> (SVG);  POST rate | click | feedback | review | nps.  Widgets are readable cross-origin.
 */
const SEG = /^[A-Za-z0-9_-]{1,64}$/
const GETS = new Set(['page', 'business', 'widget', 'qr'])
const POSTS = new Set(['rate', 'click', 'feedback', 'review', 'nps'])
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }

export async function GET(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  if (path.length !== 2 || !GETS.has(path[0]) || !SEG.test(path[1])) return Response.json({ error: 'not found' }, { status: 404 })
  // Forward the query string: the widget endpoint needs ?preview=1 (previews must not
  // count as real views) and ?v= (cache-busting from the Widgets tab).
  const search = new URL(req.url).search
  const r = await rvFetch(`/v1/public/${path[0]}/${path[1]}${search}`, { timeoutMs: 8_000 })
  if (path[0] === 'qr') return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.ok ? 'image/svg+xml' : 'application/json', 'Cache-Control': r.ok ? 'public, max-age=86400' : 'no-store' } })
  const cache = path[0] === 'widget' ? 'public, max-age=300' : 'no-store'
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': cache, ...(path[0] === 'widget' ? CORS : {}) } })
}

export async function POST(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  if (path.length !== 1 || !POSTS.has(path[0])) return Response.json({ error: 'not found' }, { status: 404 })
  const raw = await req.text()
  if (raw.length > 12_000) return Response.json({ error: 'too large' }, { status: 413 })
  const r = await rvFetch(`/v1/public/${path[0]}`, { method: 'POST', body: raw, timeoutMs: 8_000 })
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS })
}
