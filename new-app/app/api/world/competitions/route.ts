import { proxyWorldJsonWithFallback } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET() {
  return proxyWorldJsonWithFallback('/api/competitions', {
    active: null,
    history: [],
  })
}
