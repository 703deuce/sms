import 'server-only'

/**
 * Transovo Reviews: server-side bridge to the Rust `transovo-reviews` service on the agent server (:8106).
 * Same access model as the call tracking and SMS bridges: the service token is AGENT_LAB_TOKEN and never reaches the browser.
 */
export function rvBase(): string | null {
  const explicit = process.env.RV_SVC_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '8106'
  u.pathname = ''
  return u.toString().replace(/\/+$/, '')
}

export async function rvFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const base = rvBase()
  const token = (process.env.RV_SVC_TOKEN ?? process.env.AGENT_LAB_TOKEN)?.trim()
  if (!base || !token) return Response.json({ error: 'The reviews service is not configured on this server' }, { status: 503 })
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  if (init.body && !headers.has('Content-Type') && !headers.has('content-type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${base}${path}`, { ...rest, headers, cache: 'no-store', signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : rest.signal })
  } catch {
    return Response.json({ error: 'The reviews service is unreachable' }, { status: 502 })
  }
}

/** Server-side read for public pages (landing, public reviews page). Returns null when missing. */
export async function rvPublic<T>(path: string): Promise<T | null> {
  const r = await rvFetch(`/v1/public/${path}`, { timeoutMs: 8_000 })
  if (!r.ok) return null
  return (await r.json().catch(() => null)) as T | null
}
