import { proxyWorldJsonWithFallback } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET() {
  return proxyWorldJsonWithFallback('/api/life', {
    inhabitants: [],
    leisure_menu: {},
    active_curveball: null,
    active_competition: null,
    recent_transactions: [],
    pending_invitations: [],
    recent_invitations: [],
  })
}
