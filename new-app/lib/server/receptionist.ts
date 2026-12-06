import 'server-only'

/**
 * Transovo receptionist: server-side bridge to the Rust `transovo-receptionist` service
 * (:8105, reachable from this host only). The service token is the existing AGENT_LAB_TOKEN;
 * it never reaches the browser. LiveKit keys never leave the agent server.
 */
export function receptionistBase(): string | null {
  const explicit = process.env.RECEPTIONIST_SVC_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '8105'
  u.pathname = ''
  return u.toString().replace(/\/+$/, '')
}

export async function receptionistFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const base = receptionistBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return Response.json({ error: 'Receptionist service is not configured on this server' }, { status: 503 })
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${base}${path}`, { ...rest, headers, cache: 'no-store', signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : rest.signal })
  } catch {
    return Response.json({ error: 'Receptionist service unreachable' }, { status: 502 })
  }
}
