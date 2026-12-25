import { runnerStream } from '@/lib/server/agent-lab'
import { requireAgentPrincipal } from '@/lib/server/agent-lab-workers'
import { relaySse } from '@/lib/server/sse-relay'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Agent-list push stream: Server-Sent Events from agent-lab-runner GET /gb14/agents/events.
 * Frames: `event: ready` {version}, `event: agents_changed` {version, reason}, `: ping` every 25 s.
 * This static route wins over the gb14 catch-all proxy, which buffers the whole body and would never stream.
 * The runner token stays on this server. An upstream drop ends the stream cleanly (relaySse sends `retry:`),
 * so the browser's EventSource reconnects without a noisy 500.
 */
export async function GET(request: Request) {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return auth.response
  try {
    const upstream = await runnerStream('/gb14/agents/events', request.signal)
    if (!upstream.ok || !upstream.body) {
      return Response.json({ error: 'Live agent updates unavailable' }, { status: 502 })
    }
    return relaySse(upstream, request)
  } catch {
    return Response.json({ error: 'Live agent updates unavailable' }, { status: 502 })
  }
}
