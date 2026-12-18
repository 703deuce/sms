import type { NextRequest } from 'next/server'
import { proxyWorldJsonWithFallback } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest) {
  return proxyWorldJsonWithFallback('/world/reviews', { reviews: [], metrics: { total_reviews: 0, unsealed_count: 0, dissent_rate: 0, private_vs_public_gap: 0 } })
}
