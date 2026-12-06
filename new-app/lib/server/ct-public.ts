import 'server-only'
import { ctFetch } from '@/lib/server/calltrack'

/**
 * Visitor-facing endpoints used by /t.js on a customer's website. The browser sends a simple text/plain POST (no CORS
 * preflight), we attach the visitor's origin, IP and user agent, and the service checks the property key and domain.
 * CORS: the service returns allow_origin only when the origin is registered for that key.
 */
const MAX_BODY = 16_000

function cors(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin ?? 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  }
}

export function preflight(req: Request): Response {
  return new Response(null, { status: 204, headers: cors(req.headers.get('origin')) })
}

export async function publicPost(req: Request, target: 'session' | 'lease' | 'form'): Promise<Response> {
  const origin = req.headers.get('origin') ?? ''
  const raw = await req.text()
  if (raw.length > MAX_BODY) return new Response(JSON.stringify({ error: 'too large' }), { status: 413, headers: { 'Content-Type': 'application/json' } })
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return new Response(JSON.stringify({ error: 'bad request' }), { status: 400, headers: { 'Content-Type': 'application/json', ...cors(origin || null) } })
  }
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() || req.headers.get('x-real-ip') || ''
  const r = await ctFetch(`/v1/public/${target}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'x-ct-origin': origin, 'x-ct-ip': ip, 'x-ct-ua': req.headers.get('user-agent') ?? '' },
    timeoutMs: 8_000,
  })
  const data = (await r.json().catch(() => ({ error: 'unavailable' }))) as Record<string, unknown>
  const allow = typeof data.allow_origin === 'string' && data.allow_origin ? data.allow_origin : null
  delete data.allow_origin
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(allow ? cors(allow) : { 'Cache-Control': 'no-store' }) }
  return new Response(JSON.stringify(data), { status: r.status, headers })
}
