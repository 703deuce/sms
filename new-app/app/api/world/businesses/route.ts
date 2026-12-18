import { proxyWorldJsonWithFallback } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET() {
  return proxyWorldJsonWithFallback('/api/businesses', {
    businesses: [],
    recent_sales: [],
    customer_reactions: [],
    reaction_counts: {},
    wealth_leaderboard: [],
    daily_upkeep_credits: 15,
    deals: [],
    active_deals: [],
  })
}
