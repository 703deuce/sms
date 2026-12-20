import { NextRequest, NextResponse } from 'next/server'
import { siteOrigin } from '@/components/marketing/links'
import { getImageShare, isValidShareId, shareToJson } from '@/lib/server/images/share-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

const NOT_FOUND = { error: 'This shared image could not be found.', code: 'not_found' }

async function load(ctx: Ctx) {
  const { id } = await ctx.params
  if (!isValidShareId(id)) return { status: 404 as const, record: null }
  try {
    const record = await getImageShare(id)
    return record ? { status: 200 as const, record } : { status: 404 as const, record: null }
  } catch (err) {
    console.error('[images/share] read failed:', err instanceof Error ? err.message : err)
    return { status: 503 as const, record: null }
  }
}

/** GET /api/images/share/<id> -> public share metadata (never the owner id). */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { status, record } = await load(ctx)
  if (status === 503) {
    return NextResponse.json(
      { error: 'Sharing is temporarily unavailable. Please try again in a moment.', code: 'share_unavailable' },
      { status, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  if (!record) return NextResponse.json(NOT_FOUND, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  const { ...json } = shareToJson(record, siteOrigin)
  return NextResponse.json(json, {
    status: 200,
    headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' },
  })
}

export async function HEAD(req: NextRequest, ctx: Ctx) {
  const res = await GET(req, ctx)
  return new NextResponse(null, { status: res.status, headers: res.headers })
}
