import { agentLabErrorResponse, runnerJson } from '@/lib/server/agent-lab'
import { requireAgentConversationAccess } from '@/lib/server/agent-lab-workers'

export const dynamic = 'force-dynamic'

/** Cancel all background jobs for a conversation. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const access = await requireAgentConversationAccess(request, id)
    if (!access.ok) return access.response
    await runnerJson('/jobs/cancel', { method: 'POST', body: JSON.stringify({ conversation_id: id }) })
    return Response.json({ ok: true })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}