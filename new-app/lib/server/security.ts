import 'server-only'

/**
 * Transovo Security: server-side bridge to the Rust `sec-api` on the agent server (:18500).
 * Same access model as CRM/billing: the service token never reaches the browser.
 * Prefer SEC_API_URL / SEC_API_TOKEN; fall back to AGENT_LAB_URL host + SEC_API_TOKEN.
 */
export function securityBase(): string | null {
  const explicit = process.env.SEC_API_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  try {
    const u = new URL(url)
    u.port = '18500'
    u.pathname = ''
    return u.toString().replace(/\/+$/, '')
  } catch {
    return null
  }
}

export async function securityFetch(
  path: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<Response> {
  const base = securityBase()
  const token = (process.env.SEC_API_TOKEN ?? '').trim()
  if (!base || !token) {
    return Response.json({ error: 'The Security service is not configured on this server' }, { status: 503 })
  }
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${base}${path}`, {
      ...rest,
      headers,
      cache: 'no-store',
      signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : rest.signal,
    })
  } catch {
    return Response.json({ error: 'The Security service is unreachable' }, { status: 502 })
  }
}
