import 'server-only'

/**
 * Transovo Calendar: server-side bridge to the Rust `transovo-cal` service on the agent server (:8099).
 * Same access model as the CRM/SMS bridges: the service token is AGENT_LAB_TOKEN and never reaches the browser.
 */
export function calBase(): string | null {
  const explicit = process.env.CAL_SVC_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '8099'
  u.pathname = ''
  return u.toString().replace(/\/+$/, '')
}

export async function calFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const base = calBase()
  const token = (process.env.CAL_SVC_TOKEN ?? process.env.AGENT_LAB_TOKEN)?.trim()
  if (!base || !token) return Response.json({ error: 'The calendar service is not configured on this server' }, { status: 503 })
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  headers.delete('x-cal-actor')
  if (init.body && !headers.has('Content-Type') && !headers.has('content-type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${base}${path}`, { ...rest, headers, cache: 'no-store', signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : rest.signal })
  } catch {
    return Response.json({ error: 'The calendar service is unreachable' }, { status: 502 })
  }
}
