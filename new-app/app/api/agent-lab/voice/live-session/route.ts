import { requireAgentPrincipal } from '@/lib/server/agent-lab-workers'
import { receptionistFetch } from '@/lib/server/receptionist'

export const dynamic = 'force-dynamic'

/**
 * Starts a live browser voice session for an AgentLab chat.
 * Follows the receptionist LiveKit approach when available (without touching receptionist config or phone numbers),
 * and also supports direct Rust voice-service (Whisper STT + Kokoro TTS on :6090) turn-by-turn live voice
 * bound directly to the active conversation so spoken requests continue the chat as real messages.
 */
export async function POST(request: Request) {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    conversationId?: string
    agentId?: string
    agentName?: string
    recentContext?: Array<{ role: string; text: string }>
  }

  const sessionId = crypto.randomUUID()
  const contextSummary = Array.isArray(body.recentContext)
    ? body.recentContext
        .slice(-8)
        .map((m) => `${m.role === 'user' ? 'User' : body.agentName || 'Agent'}: ${String(m.text || '').slice(0, 300)}`)
        .join('\n')
    : ''

  // Check if LiveKit test-session is available on the Rust receptionist bridge (read-only check, no phone numbers touched)
  let livekit: { id: string; room: string; url: string; token: string } | null = null
  try {
    const lkRes = await receptionistFetch('/v1/test-session', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'agent-chat',
        conversation_id: body.conversationId || null,
        agent_name: body.agentName || 'Agent',
        context: contextSummary,
      }),
      timeoutMs: 8_000,
    })
    if (lkRes.ok) {
      const data = (await lkRes.json().catch(() => null)) as { id?: string; room?: string; url?: string; token?: string } | null
      if (data?.url && data?.token && data?.room) {
        livekit = { id: String(data.id || sessionId), room: data.room, url: data.url, token: data.token }
      }
    }
  } catch {
    /* fall through to direct chat-bound voice mode */
  }

  return Response.json(
    {
      ok: true,
      sessionId,
      mode: livekit ? 'livekit' : 'chat-voice',
      livekit,
      conversationId: body.conversationId || null,
      agentName: body.agentName || 'Agent',
      contextLoaded: contextSummary.length > 0,
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
