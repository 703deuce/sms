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

    const body = (await request.json().catch(() => ({}))) as { message?: unknown }
    const message = typeof body.message === 'string' ? body.message.trim() : ''
    if (!message) {
      return Response.json({ error: 'message is required' }, { status: 400 })
    }

    const data = await launcherWorkerJson<{ ok: boolean; job_id: string; steer_id?: string; worker?: BackgroundWorker }>(
      `/chats/${encodeURIComponent(id)}/workers/${encodeURIComponent(jobId)}/steer`,
      {
        method: 'POST',
        customer: access.customer,
        body: { customer: access.customer, message },
      },
    )
    return Response.json(data)
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
