import 'server-only'

/**
 * Agent chat + Builder page loads from the Rust read service on the agent server (transovo-agentread, :8107, Dec 6 2026).
 * It reads the stock harness's durable session logs directly, so opening a chat or the Builder no longer starts or connects
 * to a chat host or pulls the whole Session (several MB) over the host socket. Read-only. Any failure (service down, a chat
 * the registry does not list yet) returns null and the caller uses the host path exactly as before.
 * AGENT_READ_URL overrides the address (default: the AGENT_LAB_URL host, port 8107); the token stays on this server.
 */
function readBase(): string | null {
  if (process.env.AGENT_READ_DISABLED === '1') return null
  const explicit = process.env.AGENT_READ_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  try {
    return `http://${new URL(url).hostname}:8107`
  } catch {
    return null
  }
}

let lastWarn = 0
export async function agentRead<T>(path: string, timeoutMs = 8_000): Promise<T | null> {
  const base = readBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return null
  try {
    const res = await fetch(`${base}${path}`, { headers: { 'X-Session-API-Key': token }, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
    if (res.ok) return (await res.json()) as T
    if (res.status !== 404 && Date.now() - lastWarn > 60_000) {
      lastWarn = Date.now()
      console.warn(`[agent-lab read] ${path.split('?')[0]} -> ${res.status}; using the chat host instead`)
    }
  } catch (err) {
    if (Date.now() - lastWarn > 60_000) {
      lastWarn = Date.now()
      console.warn(`[agent-lab read] unreachable (${err instanceof Error ? err.name : 'error'}); using the chat host instead`)
    }
  }
  return null
}

type LogEvent = { type: string; seq: number; time: number; data: any }
export type SessionLogRead = { events: LogEvent[]; last: { seq: number; time: number; type: string } | null; open: boolean; count: number }

/**
 * One chat's durable Session events of the given types (in log order), plus the newest event of any type and whether a turn
 * is open (a turn/start with no later turn/end). `customerOnly` keeps only the user/message events the customer sent
 * (source.kind "user"); `stripStream` drops assistant/message data.stream (the raw chunk timeline; the page reads data.message).
 */
export function sessionLog(id: string, types: readonly string[], opts: { customerOnly?: boolean; stripStream?: boolean } = {}) {
  const qs = new URLSearchParams({ types: types.join(',') })
  if (opts.customerOnly) qs.set('users', 'customer')
  if (opts.stripStream) qs.set('strip', 'stream')
  return agentRead<SessionLogRead>(`/v1/chats/${encodeURIComponent(id)}/events?${qs}`, 15_000)
}
