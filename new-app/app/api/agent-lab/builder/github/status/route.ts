import { requireBuilderAccess, resolveBuilderPrincipal } from '@/lib/server/builder-auth'
import { harnessBuilderFeature } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'
const CHAT_ID = /^[0-9a-f-]{36}$/i

/** BLD-FEAT-005 / BE-275-09: GitHub Repo Sync status & last 5 pushed commits. */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams
    const chat = (q.get('chat') ?? q.get('projectId') ?? '').trim()
    if (!CHAT_ID.test(chat)) {
      const principal = await resolveBuilderPrincipal(req)
      if (!principal) return Response.json({ error: 'Authentication required' }, { status: 401 })
      return Response.json(
        { ok: true, connected: false, repo: null, branch: null, commits: [], status: 'disconnected' },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const data = await harnessBuilderFeature('GET', chat, '/github/status')
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
