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

/**
 * Like agentRead, but tells a definite "not found" (the service answered 404) apart from "no answer" (service off, down,
 * slow or erroring). Returns { value } on 200, { missing: true } on a 404 carrying {missing:true} and null otherwise, so a caller can trust a 404
 * instead of falling back to a full list scan.
 */
export async function agentReadOne<T>(path: string, timeoutMs = 8_000): Promise<{ value: T } | { missing: true } | null> {
  const base = readBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return null
  try {
    const res = await fetch(`${base}${path}`, { headers: { 'X-Session-API-Key': token }, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
    if (res.ok) return { value: (await res.json()) as T }
    // Only the service's explicit verdict counts as "no such chat"; a bare 404 (e.g. an older build without the route) is no answer.
    if (res.status === 404 && ((await res.json().catch(() => null)) as { missing?: unknown } | null)?.missing === true) return { missing: true }
    if (res.status === 404) return null
    if (Date.now() - lastWarn > 60_000) {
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

/**
 * Live feed of one chat's new session-log records (Rust read service, Server-Sent Events, pushed on file change).
 * Returns the open stream's reader, or null when the feed is off, the service is down or does not know the chat: the caller
 * then uses the chat host's live connection as before. `afterMs` = the newest event time the page already holds.
 */
export async function openLiveFeed(id: string, afterMs: number, types: readonly string[], signal: AbortSignal): Promise<ReadableStreamDefaultReader<Uint8Array> | null> {
  if (process.env.AGENT_READ_LIVE_DISABLED === '1') return null
  const base = readBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return null
  const qs = new URLSearchParams({ after: String(Math.max(0, Math.floor(afterMs))), types: types.join(','), users: 'customer', strip: 'stream', replay_type: 'plugin:agentlab/builder', replay_kinds: 'verify,plan' })
  const connect = new AbortController()
  const onAbort = () => connect.abort()
  signal.addEventListener('abort', onAbort)
  const timer = setTimeout(() => connect.abort(), 5_000)
  try {
    const res = await fetch(`${base}/v1/chats/${encodeURIComponent(id)}/live?${qs}`, { headers: { 'X-Session-API-Key': token, Accept: 'text/event-stream' }, cache: 'no-store', signal: connect.signal })
    clearTimeout(timer)
    if (!res.ok || !res.body) {
      await res.body?.cancel().catch(() => {})
      return null
    }
    // from here on only the caller's signal ends the stream
    signal.removeEventListener('abort', onAbort)
    signal.addEventListener('abort', () => connect.abort(), { once: true })
    return res.body.getReader()
  } catch {
    clearTimeout(timer)
    signal.removeEventListener('abort', onAbort)
    return null
  }
}

/** The feed's SSE frames as { event, data } (data already parsed). */
export async function* feedFrames(reader: ReadableStreamDefaultReader<Uint8Array>): AsyncGenerator<{ event: string; data: any }> {
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buf += dec.decode(value, { stream: true })
    let at: number
    while ((at = buf.indexOf('\n\n')) >= 0) {
      const raw = buf.slice(0, at)
      buf = buf.slice(at + 2)
      let event = 'message'
      let data = ''
      for (const line of raw.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data += line.slice(5).trim()
      }
      if (!data) continue
      try {
        yield { event, data: JSON.parse(data) }
      } catch {
        /* a malformed frame is skipped */
      }
    }
  }
}
