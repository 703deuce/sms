import { NextResponse, type NextRequest } from 'next/server'
import { proxyWorldJson } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  if (!id || !/^[a-z0-9_-]{1,40}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid inhabitant id' }, { status: 400 })
  }
  return proxyWorldJson(`/world/inhabitants/${encodeURIComponent(id)}`)
}
