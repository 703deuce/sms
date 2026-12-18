import { NextResponse, type NextRequest } from 'next/server'
import { checkWorldAdmin, proxyWorldDirector } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const isProbe = request.nextUrl.searchParams.get('probe') === '1'
  const auth = await checkWorldAdmin(request)
  if (!auth.ok) {
    if (isProbe) {
      return NextResponse.json(
        { authorized: false },
        { status: 200, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const upstream = await proxyWorldDirector('/api/director', { method: 'GET' })
  if (!isProbe) return upstream

  if (!upstream.ok) {
    return NextResponse.json(
      { authorized: true, error: 'Director backend unavailable' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  try {
    const data = await upstream.json()
    return NextResponse.json(
      { authorized: true, ...data },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch {
    return NextResponse.json(
      { authorized: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
