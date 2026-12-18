import { NextResponse, type NextRequest } from 'next/server'
import { checkWorldAdmin, proxyWorldDirector } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const auth = await checkWorldAdmin(request)
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  const body = await request.text()
  return proxyWorldDirector('/api/director/profile', { method: 'POST', body })
}
