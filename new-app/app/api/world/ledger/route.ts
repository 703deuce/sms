import type { NextRequest } from 'next/server'
import { proxyWorldJson } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const limit = request.nextUrl.searchParams.get('limit')
  const qs = limit && /^\d{1,3}$/.test(limit) ? `?limit=${limit}` : ''
  return proxyWorldJson(`/world/ledger${qs}`)
}
