import { smsFetch } from '@/lib/server/sms'

export const dynamic = 'force-dynamic'

/** Public MMS image URL (Telnyx fetches media_urls from the public internet; the SMS service itself is firewalled). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  if (!/^med_[a-f0-9]{32}$/.test(id)) return new Response('Not found', { status: 404 })
  const r = await smsFetch(`/v1/media/${id}`, { timeoutMs: 15_000 })
  if (!r.ok) return new Response('Not found', { status: 404 })
  return new Response(r.body, {
    headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=86400' },
  })
}
