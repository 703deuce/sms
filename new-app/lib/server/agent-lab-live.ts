/**
 * Live conversation events from the OpenHands agent server (1.63.1), used exactly as documented:
 *
 *   "GET /sockets/events/{conversation_id} — WebSocket event stream. ... Authenticate by sending
 *    {"type": "auth", "session_api_key": "…"} as the first frame. Add ?resend_mode=all to replay events already
 *    produced since the conversation started"            — https://docs.openhands.dev/cookbook/react-to-state-websocket
 *   "Use resend_mode=since&after_timestamp=… if you have already fetched history over REST and only want newer events."
 *                                                          — same page, Notes
 *
 * The session key never reaches the browser: this runs inside the Next.js server, and the browser reads the result
 * as Server-Sent Events from /api/agent-lab/conversations/[id]/live (Next "Streaming in Route Handlers").
 * Node 22 ships a global WebSocket (undici), so no extra package is needed.
 */
import type { RawEvent } from '@/lib/server/agent-lab'

export type SocketClose = { code: number; reason: string }

function agentServer() {
  const url = process.env.AGENT_LAB_URL?.trim().replace(/\/+$/, '')
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!url || !token) return null
  return { ws: url.replace(/^http/i, 'ws'), token }
}

/**
 * Open the documented event socket. `after` = the newest event timestamp the caller already has (resend_mode=since,
 * "Events with timestamp >= this"); null = replay everything (resend_mode=all). Returns a close function.
 */
export function openConversationEvents(
  id: string,
  after: string | null,
  onEvent: (e: RawEvent) => void,
  onClose: (c: SocketClose) => void,
): () => void {
  const cfg = agentServer()
  if (!cfg) {
    queueMicrotask(() => onClose({ code: 4503, reason: 'Agent Lab is not configured on this server' }))
    return () => {}
  }
  const qs = new URLSearchParams(after ? { resend_mode: 'since', after_timestamp: after } : { resend_mode: 'all' })
  let closed = false
  let ws: WebSocket
  try {
    ws = new WebSocket(`${cfg.ws}/sockets/events/${encodeURIComponent(id)}?${qs}`)
  } catch {
    queueMicrotask(() => onClose({ code: 4502, reason: 'Agent server unreachable' }))
    return () => {}
  }
  ws.addEventListener('open', () => {
    // First-message auth (docs: keeps the key out of URLs and proxy logs).
    ws.send(JSON.stringify({ type: 'auth', session_api_key: cfg.token }))
  })
  ws.addEventListener('message', (m) => {
    if (closed) return
    try {
      onEvent(JSON.parse(typeof m.data === 'string' ? m.data : String(m.data)) as RawEvent)
    } catch {
      /* not an event frame */
    }
  })
  ws.addEventListener('close', (c) => {
    if (closed) return
    closed = true
    onClose({ code: c.code, reason: c.reason })
  })
  ws.addEventListener('error', () => {
    /* a 'close' always follows */
  })
  return () => {
    if (closed) return
    closed = true
    try {
      ws.close(1000, 'client gone')
    } catch {
      /* already closing */
    }
  }
}

/**
 * ConversationExecutionStatus from a ConversationStateUpdateEvent, in either documented shape:
 *   per-field  {"kind":"ConversationStateUpdateEvent","key":"execution_status","value":"finished"}
 *   full-state {"kind":"ConversationStateUpdateEvent","key":"full_state","value":{…,"execution_status":"finished"}}
 *                                                       — https://docs.openhands.dev/cookbook/watch-terminal-state
 */
export function statusFromEvent(e: RawEvent): string | null {
  if (e.kind !== 'ConversationStateUpdateEvent') return null
  const ev = e as RawEvent & { key?: string; value?: unknown }
  if (ev.key === 'execution_status' && typeof ev.value === 'string') return ev.value
  if (ev.key === 'full_state' && ev.value && typeof ev.value === 'object') {
    const s = (ev.value as { execution_status?: unknown }).execution_status
    return typeof s === 'string' ? s : null
  }
  return null
}
