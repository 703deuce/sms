import { clientIp, rateLimit, rateLimitedResponse } from '@/lib/server/agent-lab-rate-limit'
import { computeCatalogEtag, getHomepageShowcaseManifest } from '@/lib/server/marketing/builder-showcase-catalog'

export const dynamic = 'force-dynamic'

const CACHE_CONTROL = 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600'

/**
 * GET /api/marketing/homepage-showcase (HOME-11-014)
 * Read-only manifest of verified static preview thumbnails for the conglomerate Homepage
 * Builder frame (SaaS App / Website × Desktop / Mobile) and Images 3-tile showcase.
 * Zero runtime polling, zero secrets, never touches coffee-roastery.
 */
export async function GET(request: Request) {
  const ip = clientIp(request)
  if (!rateLimit(`public:homepage-showcase:${ip}`, 120, 60_000)) {
    return rateLimitedResponse()
  }

  const payload = getHomepageShowcaseManifest()
  const etag = computeCatalogEtag(payload)
  const ifNoneMatch = request.headers.get('if-none-match')?.trim()

  const headers = {
    'Cache-Control': CACHE_CONTROL,
    ETag: etag,
    Vary: 'Accept-Encoding',
    'X-Content-Type-Options': 'nosniff',
  }

  if (ifNoneMatch && ifNoneMatch === etag) {
    return new Response(null, { status: 304, headers })
  }

  return Response.json(payload, { status: 200, headers })
}
