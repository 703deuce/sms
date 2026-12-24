import { NextRequest, NextResponse } from 'next/server'
import { getAuthenticatedUser } from '@/lib/server/auth/session'
import { siteOrigin } from '@/components/marketing/links'
import {
  MAX_SHARE_BODY_CHARS,
  ShareInputError,
  createOrGetImageShare,
  findImageShareBySourceId,
  normalizeShareInput,
  resolveShareImage,
  shareToJson,
} from '@/lib/server/images/share-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

// ── Bounded per-visitor rate limiter (guest sharing is allowed: Images is free with zero sign-up) ──
const RATE_WINDOW_MS = 60_000
const MAX_SHARES_PER_WINDOW = 30
const MAX_TRACKED_KEYS = 5_000
const shareBuckets = new Map<string, { timestamps: number[] }>()

/**
 * Real signed-in user id, or null for guests. While the temporary auth bypass is active,
 * getAuthenticatedUser() hands every anonymous visitor the same bypass workspace-owner
 * (isBypass: true); that is a guest, not a real user, so it must not key the rate limit
 * or be recorded as the share owner.
 */
async function resolveRealUserId(req: NextRequest): Promise<string | null> {
  const user = await getAuthenticatedUser(req).catch(() => null)
  if (!user || user.isBypass) return null
  return user.id
}

function resolveClientKey(req: NextRequest, userId: string | null): string {
  if (userId) return `u:${userId}`
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const realIp = req.headers.get('x-real-ip')?.trim()
  return `ip:${fwd || realIp || 'anon'}`
}

function allowShare(key: string): boolean {
  const now = Date.now()
  if (shareBuckets.size > MAX_TRACKED_KEYS) {
    for (const [k, b] of shareBuckets) {
      if (!b.timestamps.some((t) => now - t < RATE_WINDOW_MS)) shareBuckets.delete(k)
      if (shareBuckets.size <= MAX_TRACKED_KEYS) break
    }
    while (shareBuckets.size > MAX_TRACKED_KEYS) {
      const oldest = shareBuckets.keys().next().value
      if (!oldest) break
      shareBuckets.delete(oldest)
    }
  }
  const bucket = shareBuckets.get(key) ?? { timestamps: [] }
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < RATE_WINDOW_MS)
  shareBuckets.delete(key)
  shareBuckets.set(key, bucket)
  if (bucket.timestamps.length >= MAX_SHARES_PER_WINDOW) return false
  bucket.timestamps.push(now)
  return true
}

export function __resetShareRateLimitForTests() {
  shareBuckets.clear()
}

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ error, code }, { status, headers: NO_STORE })
}

/**
 * POST /api/images/share
 * Body (from the Images lightbox "Share link" button):
 *   { id?, imageUrl, prompt?, styleId?, styleLabel?, width?, height?, aspectRatio?, transparent? }
 * imageUrl is a data: URL (creations) or a same-origin /images/... static asset (Showcase).
 * 200/201 -> { id, url, path, imageUrl, imagePath, prompt, styleId, styleLabel, width, height,
 *              aspectRatio, transparent, mime, remixPath, createdAt, created }
 */
export async function POST(req: NextRequest) {
  const declared = Number(req.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_SHARE_BODY_CHARS) {
    return fail(413, 'image_too_large', 'That image is too large to share (8 MB max).')
  }

  let body: Record<string, unknown>
  try {
    const text = await req.text()
    if (text.length > MAX_SHARE_BODY_CHARS) {
      return fail(413, 'image_too_large', 'That image is too large to share (8 MB max).')
    }
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fail(400, 'invalid_body', 'The share request was not valid. Please try again.')
    }
    body = parsed as Record<string, unknown>
  } catch {
    return fail(400, 'invalid_body', 'The share request was not valid. Please try again.')
  }

  const userId = await resolveRealUserId(req)
  if (!allowShare(resolveClientKey(req, userId))) {
    return NextResponse.json(
      { error: 'You are sharing really fast! Please pause a few seconds and try again.', code: 'rate_limited' },
      { status: 429, headers: { ...NO_STORE, 'Retry-After': '30' } },
    )
  }

  try {
    const input = normalizeShareInput(body)
    if (input.sourceId) {
      const prior = await findImageShareBySourceId(input.sourceId)
      if (prior) {
        return NextResponse.json(
          { ...shareToJson(prior, siteOrigin), created: false },
          { status: 200, headers: NO_STORE },
        )
      }
    }
    const shareStarted = Date.now()
    const image = await resolveShareImage(body.imageUrl, { width: input.width, height: input.height })
    const resolvedMs = Date.now() - shareStarted
    const { record, created } = await createOrGetImageShare({ input, image, ownerUserId: userId })
    const persistMs = Date.now() - shareStarted - resolvedMs
    console.info(
      '[images/share] timing',
      JSON.stringify({
        resolvedMs,
        persistMs,
        byteSize: image.bytes.length,
        clientWidth: input.width,
        clientHeight: input.height,
        sharpSkipped: input.width > 0 && input.height > 0 && typeof body.imageUrl === 'string' && body.imageUrl.trim().startsWith('data:'),
        created,
      }),
    )
    return NextResponse.json(
      { ...shareToJson(record, siteOrigin), created },
      { status: created ? 201 : 200, headers: NO_STORE },
    )
  } catch (err) {
    if (err instanceof ShareInputError) return fail(err.status, err.code, err.message)
    console.error('[images/share] create failed:', err instanceof Error ? err.message : err)
    return fail(503, 'share_unavailable', 'Sharing is temporarily unavailable. Please try again in a moment.')
  }
}
