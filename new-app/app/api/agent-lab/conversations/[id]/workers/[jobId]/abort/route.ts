import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import {
  isWorkerJobId,
  launcherWorkerJson,
  requireConversationWorkerAccess,
  type BackgroundWorker,
} from '@/lib/server/agent-lab-workers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ id: string; jobId: string }> }) {
  try {
    const { id, jobId } = await ctx.params
    const access = await requireConversationWorkerAccess(request, id)
    if (!access.ok) return access.response
    if (!isWorkerJobId(jobId)) {
      return Response.json({ error: 'Invalid worker job id' }, { status: 400 })
    }

    const data = await launcherWorkerJson<{ ok: boolean; job_id: string; aborted: boolean; worker?: BackgroundWorker }>(
      `/chats/${encodeURIComponent(id)}/workers/${encodeURIComponent(jobId)}/abort`,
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
