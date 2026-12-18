import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import {
  launcherWorkerJson,
  requireConversationWorkerAccess,
  type BackgroundWorker,
  type WorkersListResponse,
} from '@/lib/server/agent-lab-workers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const access = await requireConversationWorkerAccess(request, id)
    if (!access.ok) return access.response

    const url = new URL(request.url)
    const qs = new URLSearchParams({ customer: access.customer })
    const agentId = url.searchParams.get('agent_id') || url.searchParams.get('agentId')
    if (agentId) qs.set('agent_id', agentId)

    const data = await launcherWorkerJson<WorkersListResponse>(
      `/chats/${encodeURIComponent(id)}/workers?${qs.toString()}`,
      { method: 'GET', customer: access.customer },
    )
    return Response.json(data)
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const access = await requireConversationWorkerAccess(request, id)
    if (!access.ok) return access.response

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const data = await launcherWorkerJson<{ ok: boolean; worker: BackgroundWorker }>(
      `/chats/${encodeURIComponent(id)}/workers`,
      {
        method: 'POST',
        customer: access.customer,
        body: { ...body, customer: access.customer },
      },
    )
    return Response.json(data, { status: 202 })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
