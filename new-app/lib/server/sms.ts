import 'server-only'
import { timingSafeEqual } from 'node:crypto'

/**
 * Transovo SMS: server-side bridge to the Rust `transovo-sms` service on the agent server (:8097, reachable from this host only).
 * The service token is the existing AGENT_LAB_TOKEN; it never reaches the browser. Spec: SPEC.md in the service folder.
 */
export function smsBase(): string | null {
  const explicit = process.env.SMS_SVC_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '8097'
  u.pathname = ''
  return u.toString().replace(/\/+$/, '')
}

export async function smsFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const base = smsBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return Response.json({ error: 'SMS service is not configured on this server' }, { status: 503 })
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${base}${path}`, { ...rest, headers, cache: 'no-store', signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : rest.signal })
  } catch {
    return Response.json({ error: 'SMS service unreachable' }, { status: 502 })
  }
}

/** True when the caller presented this server's AGENT_LAB_TOKEN (used by the SMS service for read-only Telnyx lookups). */
export function hasServiceToken(req: Request): boolean {
  const want = process.env.AGENT_LAB_TOKEN?.trim()
  const got = req.headers.get('x-session-api-key')?.trim()
  if (!want || !got) return false
  const a = Buffer.from(want)
  const b = Buffer.from(got)
  return a.length === b.length && timingSafeEqual(a, b)
}
