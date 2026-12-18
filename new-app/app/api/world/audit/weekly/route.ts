import type { NextRequest } from 'next/server'
import { proxyWorldJsonWithFallback } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest) {
  return proxyWorldJsonWithFallback('/world/audit/weekly', { latest: null, audits: [] })
}
