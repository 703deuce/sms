import { harnessQueueUpdate, isHarnessChat } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import { requireAgentConversationAccess } from '@/lib/server/agent-lab-workers'

export const dynamic = 'force-dynamic'

/**
 * Builder item 8: POST {requestId, action: 'edit' | 'remove' | 'steer', text?} changes one of the customer's messages that is
 * still waiting in the agent's inbox (stock session/updateQueue). 409 when it already reached the agent.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const access = await requireAgentConversationAccess(request, id)
    if (!access.ok) return access.response
    if (!(await isHarnessChat(id).catch(() => false))) return Response.json({ error: 'Unknown conversation' }, { status: 404 })
    const body = (await request.json().catch(() => null)) as { requestId?: unknown; action?: unknown; text?: unknown } | null
    const requestId = typeof body?.requestId === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(body.requestId) ? body.requestId : null
    if (!requestId) return Response.json({ error: 'Unknown message' }, { status: 400 })
    const text = typeof body?.text === 'string' ? body.text.trim() : ''
    if (body?.action === 'edit') {
      if (!text || text.length > 20_000) return Response.json({ error: 'The message cannot be empty' }, { status: 400 })
      await harnessQueueUpdate(id, requestId, { kind: 'edit', text })
    } else if (body?.action === 'remove' || body?.action === 'steer') {
      await harnessQueueUpdate(id, requestId, { kind: body.action })
    } else return Response.json({ error: 'Unknown action' }, { status: 400 })
    return Response.json({ ok: true })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
