import 'server-only'

/**
 * Transovo billing: server-side bridge to the Rust `transovo-billing` service on the agent server (:8100, Transovo host only).
 * The service token is the existing AGENT_LAB_TOKEN and never reaches the browser.
 */
export function billingBase(): string | null {
  const explicit = process.env.BILLING_SVC_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '8100'
  u.pathname = ''
  return u.toString().replace(/\/+$/, '')
}

export async function billingFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const base = billingBase()
  const token = (process.env.BILLING_SVC_TOKEN ?? process.env.AGENT_LAB_TOKEN)?.trim()
  if (!base || !token) return Response.json({ error: 'The billing service is not configured on this server' }, { status: 503 })
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  headers.delete('x-billing-actor')
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${base}${path}`, { ...rest, headers, cache: 'no-store', signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : rest.signal })
  } catch {
    return Response.json({ error: 'The billing service is unreachable' }, { status: 502 })
  }
}

/** Public token endpoints — the token is the only credential; no API key. Called by Next.js, not the browser. */
export async function billingPublicFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const base = billingBase()
  if (!base) return Response.json({ error: 'The billing service is not configured on this server' }, { status: 503 })
  try {
    return await fetch(`${base}${path}`, { ...init, cache: 'no-store', signal: AbortSignal.timeout(20_000) })
  } catch {
    return Response.json({ error: 'The billing service is unreachable' }, { status: 502 })
  }
}
