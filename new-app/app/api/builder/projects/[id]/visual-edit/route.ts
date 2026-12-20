import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderFeature } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/
const ACTIONS = new Set(['reorder', 'spacing', 'nudge', 'align', 'reset', 'undo', 'redo'])

/**
 * BLD-FEAT-019: Responsive Drag-to-Reorder & Mobile-Safe Visual Nudge / Spacing Handles.
 * Thin BFF delegating 100% of deterministic oxc_parser AST write-back to launcher-rs.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    if (!CHAT_ID.test(id)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, id)
    if (!auth.ok) return auth.response
    const data = await harnessBuilderFeature('GET', id, '/visual-edit/history')
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    if (!CHAT_ID.test(id)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, id)
    if (!auth.ok) return auth.response
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
    const action = typeof body?.action === 'string' ? body.action : ''
    if (!ACTIONS.has(action)) {
      return Response.json(
        { ok: false, error: 'action must be one of reorder, spacing, nudge, align, reset, undo, redo' },
        { status: 400 }
      )
    }
    const data = await harnessBuilderFeature('POST', id, '/visual-edit', body ?? {})
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
