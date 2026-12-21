import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { proxyBuilderLauncher } from '@/lib/server/builder-bff'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

/** DEF-BLD-BE-04: stock photo search alias for the Builder Design Inspector (launcher-rs GET /builder/media-search = /builder/stock-photos: Openverse -> Wikimedia, cached). */
export async function GET(req: Request) {
  try {
    const auth = await requireBuilderAccess(req)
    if (!auth.ok) return auth.response
    const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 100)
    if (!q) return Response.json({ photos: [] }, { headers: { 'Cache-Control': 'no-store' } })
    return proxyBuilderLauncher('GET', '/builder/media-search', { query: new URLSearchParams({ q }) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
