import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import { launcherRaw } from '@/lib/server/agent-lab-harness'

export const dynamic = 'force-dynamic'

export type StockPhotoResult = { id: string; title: string; url: string; thumbnail: string; creator: string; source: string }

/** Live stock photo search for the Builder Design Inspector (launcher-rs /builder/stock-photos: Openverse -> Wikimedia, cached). */
export async function GET(req: Request) {
  try {
    const auth = await requireBuilderAccess(req)
    if (!auth.ok) return auth.response
    const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 100)
    if (!q) return Response.json({ photos: [] }, { headers: { 'Cache-Control': 'no-store' } })
    const path = `/builder/stock-photos?${new URLSearchParams({ q }).toString()}`
    const up = await launcherRaw('GET', path, undefined, 12_000)
    return new Response(up.body, {
      status: up.status,
      headers: {
        'Content-Type': up.headers.get('content-type') ?? 'application/json',
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
