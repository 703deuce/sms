import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderFeature } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'
const CHAT_ID = /^[0-9a-f-]{36}$/

/** BLD-FEAT-005: Push clean source code (secret-scanned, zero .env/node_modules) to linked GitHub repo. */
export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => null)) as { chat?: string; projectId?: string; app?: string; repo?: string; branch?: string; message?: string; autoPushOnPublish?: boolean } | null
    const chat = typeof b?.chat === 'string' ? b.chat : typeof b?.projectId === 'string' ? b.projectId : ''
    if (!CHAT_ID.test(chat)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const data = await harnessBuilderFeature('POST', chat, '/github/push', {
      app: b?.app, repo: b?.repo, branch: b?.branch, message: b?.message, autoPushOnPublish: b?.autoPushOnPublish,
    }, 120_000)
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
