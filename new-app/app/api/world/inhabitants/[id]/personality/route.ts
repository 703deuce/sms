import { NextResponse, type NextRequest } from 'next/server'
import { isValidInhabitantId, proxyWorldJsonWithFallback } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  if (!isValidInhabitantId(id)) {
    return NextResponse.json({ error: 'Invalid inhabitant id' }, { status: 400 })
  }
  const sp = new URLSearchParams()
  const limit = request.nextUrl.searchParams.get('limit')
  if (limit && /^\d{1,3}$/.test(limit)) sp.set('limit', limit)
  const qs = sp.toString()
  const base = `/world/inhabitants/${encodeURIComponent(id)}/personality`
  return proxyWorldJsonWithFallback(qs ? `${base}?${qs}` : base, { inhabitant_id: id, layer1_immutable_seed: '', layer2_traits: [], turning_points: [] })
}
