import { runnerStream } from '@/lib/server/agent-lab'
import { requireAgentPrincipal } from '@/lib/server/agent-lab-workers'
import { relaySse } from '@/lib/server/sse-relay'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Zero-polling Notifications push stream: Server-Sent Events from agent-lab-runner GET /notifications/events.
 * Frames: `event: needs_you_changed` ({ event, kind: "approval" | "decision" | "responsibility_created",
 * item_id, chat_id, summary, created_at }), `event: responsibility_created`, and periodic pings.
 * The runner token stays on this server. relaySse handles clean HTTP/2 framing, 15s pings, and clean shutdown.
 */
export async function GET(request: Request) {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return auth.response
  try {
    const upstream = await runnerStream('/notifications/events', request.signal)
    if (!upstream.ok || !upstream.body) {
      return Response.json({ error: 'Live notifications unavailable' }, { status: 502 })
    }
    return relaySse(upstream, request)
  } catch {
    return Response.json({ error: 'Live notifications unavailable' }, { status: 502 })
  }
}
