import { hasServiceToken } from '@/lib/server/sms'
import { readBalance, readCompliance, readNumbers, searchAvailable } from '@/lib/server/telnyx-read'

export const dynamic = 'force-dynamic'

/**
 * Read-only Telnyx lookups for the SMS service (numbers + texting eligibility, compliance, available-number search).
 * Only callers holding this server's AGENT_LAB_TOKEN may use it; TELNYX_API_KEY stays in this app's environment.
 */
export async function GET(req: Request, ctx: { params: Promise<{ what: string }> }) {
  if (!hasServiceToken(req)) return Response.json({ error: 'unauthorized' }, { status: 401 })
  const { what } = await ctx.params
  try {
    if (what === 'numbers') return Response.json(await readNumbers())
    if (what === 'balance') return Response.json(await readBalance())
    if (what === 'compliance') {
      const { _campaigns_raw, _assignments, ...c } = await readCompliance()
      void _campaigns_raw
      void _assignments
      return Response.json(c)
    }
    if (what === 'available') {
      const u = new URL(req.url)
      return Response.json(await searchAvailable(u.searchParams.get('area_code') ?? '', u.searchParams.get('kind') === 'toll_free' ? 'toll_free' : 'local'))
    }
    return Response.json({ error: 'not found' }, { status: 404 })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Telnyx read failed' }, { status: 502 })
  }
}
