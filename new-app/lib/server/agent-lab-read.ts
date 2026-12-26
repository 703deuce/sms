import 'server-only'

/**
 * Agent chat + Builder page loads from the Rust read service on the agent server (transovo-agentread, :8107, Dec 6 2026).
 * It reads the stock harness's durable session logs directly, so opening a chat or the Builder no longer starts or connects
 * to a chat host or pulls the whole Session over the host socket. Read-only. Any failure (service down, a chat the registry
 * does not list yet) returns null; GB-210: callers answer 503 (retry), never a whole-Session read through the host.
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
/** GB-210: hard ceiling on one read answer (the slim history of the largest chat is ~0.9 MB). */
const MAX_READ_BYTES = 16 * 2 ** 20
/** GB-210: one SSE frame never grows past this (the service caps its init frame at 2 MB). */
const MAX_FRAME_CHARS = 8 * 2 ** 20
export async function agentRead<T>(path: string, timeoutMs = 8_000): Promise<T | null> {
  const base = readBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return null
  try {
    const res = await fetch(`${base}${path}`, { headers: { 'X-Session-API-Key': token }, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
    if (res.ok) {
      // GB-210: the service's answers are bounded (slim events, capped windows); anything past this is refused, not parsed.
      const len = Number(res.headers.get('content-length') ?? '0')
      if (len > MAX_READ_BYTES) {
        await res.body?.cancel().catch(() => {})
        console.warn(`[agent-lab read] ${path.split('?')[0]} answer too large (${len} bytes); refused`)
        return null
      }
      return (await res.json()) as T
    }
    if (res.status !== 404 && Date.now() - lastWarn > 60_000) {
      lastWarn = Date.now()
      console.warn(`[agent-lab read] ${path.split('?')[0]} -> ${res.status}`)
    }
  } catch (err) {
    if (Date.now() - lastWarn > 60_000) {
      lastWarn = Date.now()
      console.warn(`[agent-lab read] unreachable (${err instanceof Error ? err.name : 'error'})`)
    }
  }
  return null
}

type LogEvent = { type: string; seq: number; time: number; data: any }
export type SessionLogRead = {
  events: LogEvent[]
  last: { seq: number; time: number; type: string } | null
  open: boolean
  count: number
  hasMore?: boolean
  firstSeq?: number | null
}

/**
 * One chat's durable Session events of the given types (in log order), plus the newest event of any type and whether a turn
 * is open (a turn/start with no later turn/end). `customerOnly` keeps only the user/message events the customer sent
 * (source.kind "user"); `stripStream` drops assistant/message data.stream (the raw chunk timeline; the page reads data.message).
 * Optional `limit` / `beforeSeq` / `maxBytes` paginate backwards from the newest window.
 */

async function agentReadSessionLog(path: string, timeoutMs = 15_000): Promise<SessionLogRead | null> {
  const base = readBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return null
  try {
    const res = await fetch(`${base}${path}`, { headers: { 'X-Session-API-Key': token }, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
    if (res.ok) {
      const len = Number(res.headers.get('content-length') ?? '0')
      if (len > MAX_READ_BYTES) {
        await res.body?.cancel().catch(() => {})
        console.warn(`[agent-lab read] ${path.split('?')[0]} answer too large (${len} bytes); refused`)
        return null
      }
      return (await res.json()) as SessionLogRead
    }
    // BE-275-03: A newly-created "New conversation" has no session log file on disk yet (404),
    // which is a normal empty chat state — NOT a 503 outage.
    if (res.status === 404) {
      return { events: [], last: null, open: false, count: 0, hasMore: false, firstSeq: null }
    }
    if (Date.now() - lastWarn > 60_000) {
      lastWarn = Date.now()
      console.warn(`[agent-lab read] ${path.split('?')[0]} -> ${res.status}`)
    }
  } catch (err) {
    if (Date.now() - lastWarn > 60_000) {
      lastWarn = Date.now()
      console.warn(`[agent-lab read] unreachable (${err instanceof Error ? err.name : 'error'})`)
    }
  }
  return null
}

export function sessionLog(
  id: string,
  types: readonly string[],
  opts: { customerOnly?: boolean; stripStream?: boolean; limit?: number; beforeSeq?: number; maxBytes?: number } = {},
) {
  const qs = new URLSearchParams({ types: types.join(',') })
  if (opts.customerOnly) qs.set('users', 'customer')
  if (opts.stripStream) qs.set('strip', 'stream')
  if (typeof opts.limit === 'number' && opts.limit > 0) qs.set('limit', String(Math.floor(opts.limit)))
  if (typeof opts.beforeSeq === 'number' && opts.beforeSeq > 0) qs.set('beforeSeq', String(Math.floor(opts.beforeSeq)))
  if (typeof opts.maxBytes === 'number' && opts.maxBytes > 0) qs.set('maxBytes', String(Math.floor(opts.maxBytes)))
  return agentReadSessionLog(`/v1/chats/${encodeURIComponent(id)}/events?${qs}`, 15_000)
}

/**
 * Live feed of one chat's new session-log records (Rust read service, Server-Sent Events, pushed on file change).
 * Returns the open stream's reader, or null when the feed is off, the service is down or does not know the chat: the caller
 * then uses the chat host's live connection as before. `afterMs` = the newest event time the page already holds.
 */
export async function openLiveFeed(id: string, afterMs: number, types: readonly string[], signal: AbortSignal, afterSeq = 0): Promise<ReadableStreamDefaultReader<Uint8Array> | null> {
  if (process.env.AGENT_READ_LIVE_DISABLED === '1') return null
  const base = readBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return null
  const qs = new URLSearchParams({ after: String(Math.max(0, Math.floor(afterMs))), types: types.join(','), users: 'customer', strip: 'stream', replay_type: 'plugin:agentlab/builder', replay_kinds: 'verify,plan' })
  if (afterSeq > 0) qs.set('afterSeq', String(Math.floor(afterSeq)))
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
    // GB-210: a frame that never ends is an upstream fault: stop instead of growing this string without bound.
    if (buf.length > MAX_FRAME_CHARS && buf.indexOf('\n\n') < 0) {
      await reader.cancel().catch(() => {})
      throw new Error('live feed frame too large')
    }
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
