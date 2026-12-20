import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderFeature } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/** BLD-FEAT-004: Invite a user into the project's built-in SQLite auth table. */
export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => null)) as { chat?: string; projectId?: string; email?: string; role?: string } | null
    const chat = typeof b?.chat === 'string' ? b.chat : typeof b?.projectId === 'string' ? b.projectId : ''
    if (!CHAT_ID.test(chat)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const data = await harnessBuilderFeature('POST', chat, '/auth-users/invite', { email: b?.email, role: b?.role })
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
