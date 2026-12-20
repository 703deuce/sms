import { clientIp, rateLimit, rateLimitedResponse } from '@/lib/server/agent-lab-rate-limit'
import {
  ALLOWED_SHOWCASE_CATEGORIES,
  computeCatalogEtag,
  isValidShowcaseCategory,
  queryBuilderShowcase,
} from '@/lib/server/marketing/builder-showcase-catalog'

export const dynamic = 'force-dynamic'

const CACHE_CONTROL = 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600'

/**
 * GET /api/builder/showcase (LND-BLD-010)
 * Read-only curated showcase endpoint for the /builder live gallery.
 * Cached (<5ms), per-IP rate-limited, zero secrets, never touches coffee-roastery.
 */
export async function GET(request: Request) {
  const ip = clientIp(request)
  if (!rateLimit(`public:builder-showcase:${ip}`, 120, 60_000)) {
    return rateLimitedResponse()
  }

  const url = new URL(request.url)
  const rawCategory = (url.searchParams.get('category') ?? 'all').trim().toLowerCase()
  if (!isValidShowcaseCategory(rawCategory)) {
    return Response.json(
      {
        error: 'Invalid category parameter',
        allowedCategories: ALLOWED_SHOWCASE_CATEGORIES,
      },
      { status: 400, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } },
    )
  }

  const rawLimit = url.searchParams.get('limit')
  let limit: number | undefined
  if (rawLimit !== null && rawLimit.trim() !== '') {
    const parsed = Number(rawLimit)
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 24) {
      return Response.json(
        { error: 'Invalid limit parameter (must be an integer between 1 and 24)' },
        { status: 400, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } },
      )
    }
    limit = parsed
  }

  const payload = queryBuilderShowcase({ category: rawCategory, limit })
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
