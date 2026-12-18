import { after } from 'next/server'
import { agentLabErrorResponse, runnerFetch } from '@/lib/server/agent-lab'
import { harnessPrompt } from '@/lib/server/agent-lab-harness'
import { buildIsolatedAgentPrefix } from '@/lib/server/agent-lab-agents'

export const dynamic = 'force-dynamic'

const AGENT_ID_RE = /^[A-Za-z0-9_.-]{1,120}$/

/**
 * GET /api/agent-lab/agents/message?agentId=<id>&limit=30
 * Returns an agent's inter-agent message inbox (sent + received handoffs).
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const agentId = (url.searchParams.get('agentId') || '').trim()
    const limit = Math.max(1, Math.min(Number(url.searchParams.get('limit') || '30') || 30, 100))
    if (!agentId || !AGENT_ID_RE.test(agentId)) {
      return Response.json({ error: 'Valid agentId query param is required' }, { status: 400 })
    }
    const res = await runnerFetch(`/gb14/agents/${encodeURIComponent(agentId)}/inbox?limit=${limit}`, { timeoutMs: 10_000 })
    const data = await res.json().catch(() => ({ error: 'Runner error' }))
    return Response.json(data, { status: res.status })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

type SendBody = {
  from_agent_id?: string
  to_agent_id?: string
  subject?: string
  message?: string
  hop?: number
  priority?: boolean
  wake?: boolean
}

/**
 * POST /api/agent-lab/agents/message (send_to_agent)
 * Loop-safe agent-to-agent messaging bus:
 * - Validates both agents belong to this workspace
 * - Enforces max 3 hops & per-agent rate limit on the runner
 * - Logs delivery in both agents' isolated inboxes
 * - Optionally wakes the target agent asynchronously with its own isolated SOUL.md / MEMORY.md
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as SendBody
    const fromId = String(body.from_agent_id || '').trim()
    const toId = String(body.to_agent_id || '').trim()
    const message = String(body.message || '').trim()
    if (!fromId || !toId || !AGENT_ID_RE.test(fromId) || !AGENT_ID_RE.test(toId)) {
      return Response.json({ error: 'Valid from_agent_id and to_agent_id are required' }, { status: 400 })
    }
    if (!message) {
      return Response.json({ error: 'message is required' }, { status: 400 })
    }

    const res = await runnerFetch('/gb14/agents/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from_agent_id: fromId,
        to_agent_id: toId,
        subject: body.subject ? String(body.subject).slice(0, 160) : '',
        message: message.slice(0, 8000),
        hop: typeof body.hop === 'number' ? body.hop : 1,
        priority: Boolean(body.priority),
      }),
      timeoutMs: 12_000,
    })

    const data = (await res.json().catch(() => ({ error: 'Runner error' }))) as {
      ok?: boolean
      error?: string
      delivery?: {
        id: string
        from_agent_id: string
        from_name: string
        to_agent_id: string
        to_name: string
        subject: string
        message: string
        hop: number
        max_hops: number
        priority: boolean
        at: string
      }
      target_conversation_id?: string | null
    }

    if (!res.ok || !data.ok) {
      return Response.json(data, { status: res.status })
    }

    const shouldWake = body.wake === true && Boolean(data.target_conversation_id)
    if (shouldWake && data.target_conversation_id && data.delivery) {
      const targetCid = data.target_conversation_id
      const del = data.delivery
      after(async () => {
        try {
          const prefix = await buildIsolatedAgentPrefix(targetCid, del.to_agent_id)
          const note = [
            prefix,
            `[Teammate message from ${del.from_name} (${del.from_agent_id}) · hop ${del.hop}/${del.max_hops}${del.priority ? ' · PRIORITY' : ''}]`,
            del.subject ? `Subject: ${del.subject}` : '',
            del.message,
          ]
            .filter(Boolean)
            .join('\n')
          await harnessPrompt(targetCid, note, { agentId: del.to_agent_id, main: true, requestId: del.id })
        } catch (err) {
          console.warn('[agent-lab agents/message] async wake failed:', err instanceof Error ? err.message : String(err))
        }
      })
    }

    return Response.json({ ...data, woke_target: shouldWake })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
