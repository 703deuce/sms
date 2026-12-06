import { smsFetch } from '@/lib/server/sms'

export const dynamic = 'force-dynamic'

/** Public (no login) opt-in form read + signup. Proxies to transovo-sms /v1/public/optins/*. */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params
  const r = await smsFetch(`/v1/public/optins/${encodeURIComponent(slug)}`)
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' } })
}

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params
  const body = await req.text()
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const fwd = req.headers.get('x-forwarded-for')
  if (fwd) headers['X-Forwarded-For'] = fwd
  const ua = req.headers.get('user-agent')
  if (ua) headers['User-Agent'] = ua
  const r = await smsFetch(`/v1/public/optins/${encodeURIComponent(slug)}/signup`, { method: 'POST', body, headers })
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' } })
}
