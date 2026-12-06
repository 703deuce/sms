import 'server-only'

/**
 * Transovo payments: server-side bridge to the Rust `transovo-pay` service on the agent server (:8101, Transovo host only).
 * It talks to the customer's OWN Stripe through Composio. The service token is the existing AGENT_LAB_TOKEN and never reaches the browser.
 */
export function payBase(): string | null {
  const explicit = process.env.PAY_SVC_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '8101'
  u.pathname = ''
  return u.toString().replace(/\/+$/, '')
}

export async function payFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const base = payBase()
  const token = (process.env.PAY_SVC_TOKEN ?? process.env.AGENT_LAB_TOKEN)?.trim()
  if (!base || !token) return Response.json({ error: 'The payments service is not configured on this server' }, { status: 503 })
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  headers.delete('x-pay-actor')
  headers.delete('x-billing-actor')
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 75_000, ...rest } = init
  try {
    return await fetch(`${base}${path}`, { ...rest, headers, cache: 'no-store', signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : rest.signal })
  } catch {
    return Response.json({ error: 'The payments service is unreachable' }, { status: 502 })
  }
}

/** Public pay-page endpoints: the link token is the only credential. Called by Next.js, not the browser. */
export async function payPublicFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const base = payBase()
  if (!base) return Response.json({ error: 'The payments service is not configured on this server' }, { status: 503 })
  try {
    return await fetch(`${base}${path}`, { ...init, cache: 'no-store', signal: AbortSignal.timeout(75_000) })
  } catch {
    return Response.json({ error: 'The payments service is unreachable' }, { status: 502 })
  }
}
