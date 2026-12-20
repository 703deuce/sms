import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { getImageShareBytes, isValidShareId } from '@/lib/server/images/share-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

async function serve(req: NextRequest, ctx: Ctx, headOnly: boolean) {
  const { id } = await ctx.params
  if (!isValidShareId(id)) return new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  let img: Awaited<ReturnType<typeof getImageShareBytes>>
  try {
    img = await getImageShareBytes(id)
  } catch (err) {
    console.error('[images/share] image read failed:', err instanceof Error ? err.message : err)
    return new NextResponse(null, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
  if (!img) return new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })

  // Share bytes never change for an id, so the image is safely immutable (helps OG crawlers).
  const etag = `"${createHash('sha1').update(img.bytes).digest('hex')}"`
  const headers = new Headers({
    'Content-Type': img.mime,
    'Content-Length': String(img.bytes.length),
    'Cache-Control': 'public, max-age=31536000, immutable',
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  })
  if (req.headers.get('if-none-match') === etag) {
    return new NextResponse(null, { status: 304, headers })
  }
  if (headOnly) return new NextResponse(null, { status: 200, headers })
  return new NextResponse(new Uint8Array(img.bytes), { status: 200, headers })
}

export async function GET(req: NextRequest, ctx: Ctx) {
  return serve(req, ctx, false)
}

export async function HEAD(req: NextRequest, ctx: Ctx) {
  return serve(req, ctx, true)
}
