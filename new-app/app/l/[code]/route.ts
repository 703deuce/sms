import { smsFetch } from '@/lib/server/sms'

export const dynamic = 'force-dynamic'

/** Tracked short link from an SMS campaign: transovo.ai/l/<code>-<recipient>. Records the click, then redirects. */
export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params
  if (!/^[a-f0-9]{6}(-[a-f0-9]{6})?$/.test(code)) return new Response('Not found', { status: 404 })
  const r = await smsFetch(`/v1/links/${code}`, { timeoutMs: 8_000 })
  const j = (await r.json().catch(() => ({}))) as { url?: string }
  if (!r.ok || !j.url || !/^https?:\/\//.test(j.url)) return new Response('This link has expired.', { status: 404 })
  return Response.redirect(j.url, 302)
}
