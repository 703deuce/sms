import { AgentLabError, agentLabErrorResponse, agentLabJson, isConversationId, runnerJson } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    if (!isConversationId(id)) return Response.json({ error: 'Invalid conversation id' }, { status: 400 })
    // Stop the live model turn on the agent server first, then tell the run daemon the same thing.
    // The daemon call is what actually records the run as stopped and stops its children: without it the
    // runner's watch loop could resume a run the customer already stopped (2026-11-30 stop-fix).
    try {
      await agentLabJson(`/api/conversations/${encodeURIComponent(id)}/interrupt`, { method: 'POST' })
    } catch (err) {
      // A queued run has no OpenHands conversation yet, so interrupt returns 404. Still tell the runner
      // to mark the run stopped — otherwise the customer sees a raw "Agent server 404" and the queued
      // run keeps going (N1, 2026-12-01). Other interrupt failures still abort before /runs/stop.
      if (!(err instanceof AgentLabError) || err.status !== 404) throw err
    }
    const stopped = await runnerJson<{ stopped: string | null; children: number }>('/runs/stop', {
      method: 'POST',
      body: JSON.stringify({ conversation_id: id, by: 'user' }),
    })
    return Response.json({ ok: true, stopped: stopped.stopped, children: stopped.children })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
