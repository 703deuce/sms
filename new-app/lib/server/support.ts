import 'server-only'

/**
 * Server-side bridge to the Rust `transovo-support` service on the agent server
 * (:8095, reachable from this host only). Used by the Transovo agent, not by a
 * customer UI. The service token is the existing AGENT_LAB_TOKEN; it never
 * reaches the browser. The Telnyx key never leaves the agent server.
 */
export function supportBase(): string | null {
  const explicit = process.env.SUPPORT_SVC_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '8095'
  u.pathname = ''
  return u.toString().replace(/\/+$/, '')
}

export async function supportFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const base = supportBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return Response.json({ error: 'Support service is not configured on this server' }, { status: 503 })
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${base}${path}`, { ...rest, headers, cache: 'no-store', signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : rest.signal })
  } catch {
    return Response.json({ error: 'Support service unreachable' }, { status: 502 })
  }
}
