import 'server-only'

/**
 * Transovo CRM: server-side bridge to the Rust `transovo-crm` service on the agent server (:8098, reachable from this host only).
 * Same access model as the SMS bridge: the service token is the existing AGENT_LAB_TOKEN and never reaches the browser.
 */
export function crmBase(): string | null {
  const explicit = process.env.CRM_SVC_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '8098'
  u.pathname = ''
  return u.toString().replace(/\/+$/, '')
}

export async function crmFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const base = crmBase()
  const token = (process.env.CRM_SVC_TOKEN ?? process.env.AGENT_LAB_TOKEN)?.trim()
  if (!base || !token) return Response.json({ error: 'The CRM service is not configured on this server' }, { status: 503 })
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  // The browser can never claim to be the agent: actor headers are stripped here; the agent uses its own CLI on the server.
  headers.delete('x-crm-actor')
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${base}${path}`, { ...rest, headers, cache: 'no-store', signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : rest.signal })
  } catch (e) {
    // Log the real cause (test pass Dec 6: one intermittent 502 on POST notes during a container swap). A GET is safe to retry once.
    const cause = (e as { cause?: { code?: string } })?.cause?.code ?? (e instanceof Error ? e.name : 'error')
    console.warn(`[crm] ${init.method ?? 'GET'} ${path} failed: ${cause}`)
    if ((init.method ?? 'GET') === 'GET' && timeoutMs !== 0) {
      try {
        return await fetch(`${base}${path}`, { ...rest, headers, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
      } catch {
        /* fall through */
      }
    }
    return Response.json({ error: 'The CRM service is unreachable' }, { status: 502 })
  }
}
