import { harnessCancel, isHarnessChat } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse, agentLabJson, isConversationId, runnerJson } from '@/lib/server/agent-lab'
import { requireSiteAccess } from '@/lib/site-access'

export const dynamic = 'force-dynamic'

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireSiteAccess(_request)
  if (denied) return denied
  try {
    const { id } = await ctx.params
    if (!isConversationId(id)) return Response.json({ error: 'Invalid conversation id' }, { status: 400 })
    if (await isHarnessChat(id).catch(() => false)) {
      await harnessCancel(id)
      return Response.json({ ok: true, stopped: id, children: 0 })
    }
    // Stop the live model turn on the agent server first, then tell the run daemon the same thing.
    // The daemon call is what actually records the run as stopped and stops its children: without it the
    // runner's watch loop could resume a run the customer already stopped (2026-11-30 stop-fix).
    await agentLabJson(`/api/conversations/${encodeURIComponent(id)}/interrupt`, { method: 'POST' })
    const stopped = await runnerJson<{ stopped: string | null; children: number }>('/runs/stop', {
      method: 'POST',
      body: JSON.stringify({ conversation_id: id, by: 'user' }),
    })
    return Response.json({ ok: true, stopped: stopped.stopped, children: stopped.children })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
