import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderFeature } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'
const CHAT_ID = /^[0-9a-f-]{36}$/

/** BLD-FEAT-008: One-Click Runtime & Build Error Auto-Fix error store (redacts secrets/tokens). */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams
    const chat = q.get('chat') ?? q.get('projectId') ?? ''
    if (!CHAT_ID.test(chat)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const data = await harnessBuilderFeature('GET', chat, '/runtime-errors')
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => null)) as { chat?: string; projectId?: string; errors?: unknown[]; clear?: boolean } | null
    const chat = typeof b?.chat === 'string' ? b.chat : typeof b?.projectId === 'string' ? b.projectId : ''
    if (!CHAT_ID.test(chat)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const data = await harnessBuilderFeature('POST', chat, '/runtime-errors', {
      errors: b?.errors ?? [],
      clear: b?.clear === true,
    })
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
