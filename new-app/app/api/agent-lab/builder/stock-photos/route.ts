import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { proxyBuilderLauncher } from '@/lib/server/builder-bff'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

export type StockPhotoResult = { id: string; title: string; url: string; thumbnail: string; creator: string; source: string }

/** Live stock photo search for the Builder Design Inspector (launcher-rs /builder/stock-photos: Openverse -> Wikimedia, cached). */
export async function GET(req: Request) {
  try {
    const auth = await requireBuilderAccess(req)
    if (!auth.ok) return auth.response
    const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 100)
    if (!q) return Response.json({ photos: [] }, { headers: { 'Cache-Control': 'no-store' } })
    return proxyBuilderLauncher('GET', '/builder/stock-photos', { query: new URLSearchParams({ q }) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
