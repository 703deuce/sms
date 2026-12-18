import type { NextRequest } from 'next/server'
import { proxyWorldJson } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const sp = new URLSearchParams()
  const limit = request.nextUrl.searchParams.get('limit')
  const before = request.nextUrl.searchParams.get('before')
  if (limit && /^\d{1,3}$/.test(limit)) sp.set('limit', limit)
  if (before && /^\d{1,12}$/.test(before)) sp.set('before', before)
  const qs = sp.toString()
  return proxyWorldJson(qs ? `/world/feed?${qs}` : '/world/feed')
}
