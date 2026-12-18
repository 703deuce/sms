import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import { launcherWorkerJson, requireConversationWorkerAccess } from '@/lib/server/agent-lab-workers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const access = await requireConversationWorkerAccess(request, id)
    if (!access.ok) return access.response

    const data = await launcherWorkerJson<{ ok: boolean; aborted: string[] }>(
      `/chats/${encodeURIComponent(id)}/workers/abort`,
      {
        method: 'POST',
        customer: access.customer,
        body: { customer: access.customer },
      },
    )
    return Response.json(data)
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
