import 'server-only'

/**
 * Transovo Automations: server-side bridge to the Rust `transovo-automations` service on the agent server (:8104).
 * Same access model as the CRM/SMS/Calendar bridges: the service token is AGENT_LAB_TOKEN and never reaches the browser.
 */
export function automationsBase(): string | null {
  const explicit = process.env.AUTOMATIONS_SVC_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '8104'
  u.pathname = ''
  return u.toString().replace(/\/+$/, '')
}

export async function automationsFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const base = automationsBase()
  const token = (process.env.AUTOMATIONS_SVC_TOKEN ?? process.env.AGENT_LAB_TOKEN)?.trim()
  if (!base || !token) return Response.json({ error: 'Automations are not configured on this server' }, { status: 503 })
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  headers.delete('x-auto-actor')
  if (init.body && !headers.has('Content-Type') && !headers.has('content-type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${base}${path}`, { ...rest, headers, cache: 'no-store', signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : rest.signal })
  } catch {
    return Response.json({ error: 'Automations are unreachable right now' }, { status: 502 })
  }
}
