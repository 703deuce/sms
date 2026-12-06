import { smsFetch } from '@/lib/server/sms'

export const dynamic = 'force-dynamic'

/** Public double opt-in confirmation link target. */
export async function POST(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params
  const r = await smsFetch(`/v1/public/optins/confirm/${encodeURIComponent(token)}`, { method: 'POST', body: '{}' })
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' } })
}
