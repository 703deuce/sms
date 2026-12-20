import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderContext, harnessBuilderFeature } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/** BLD-FEAT-001: GET/PATCH Mandatory 3-Stage Build Workflow (1=UI Preview, 2=Built-In DB & APIs, 3=Login & Auth). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    if (!CHAT_ID.test(id)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, id)
    if (!auth.ok) return auth.response
    const data = await harnessBuilderFeature('GET', id, '/stage')
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    if (!CHAT_ID.test(id)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, id)
    if (!auth.ok) return auth.response
    const b = (await req.json().catch(() => null)) as { buildStage?: number } | null
    const buildStage = b?.buildStage
    if (buildStage !== 1 && buildStage !== 2 && buildStage !== 3) {
      return Response.json({ ok: false, error: 'buildStage must be 1, 2, or 3' }, { status: 400 })
    }
    const data = await harnessBuilderFeature<{ ok?: boolean; buildStage?: number; stageLabel?: string; guidance?: string }>('PATCH', id, '/stage', { buildStage })
    // Queue stage guidance cleanly into next Builder turn context (non-blocking if host idle)
    await harnessBuilderContext(id, { buildStage, stageLabel: data.stageLabel, instructions: data.guidance }).catch(() => null)
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
