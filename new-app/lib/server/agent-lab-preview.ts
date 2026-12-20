import 'server-only'

/**
 * Live previews (Tony t2064u/t2065u): apps, games, sites, books, documents, media and Expo apps that a job built run LIVE
 * on the agent server's preview gateway (:6096, bin/al-preview.mjs). This proxies
 *   /api/agent-lab/preview/<id>/<path>  ->  <gateway>/p/<id>/<path>
 * The gateway owns security: every preview is served with a sandbox CSP (opaque origin), so preview code can never read
 * transovo.ai cookies/storage or call this API as the visitor. Here we only forward the preview's own visitor cookie
 * (`alpv`), never the transovo.ai session, and only pass `alpv` Set-Cookie back.
 */
export const PREVIEW_ID = /^p[a-z2-7]{20}$/

function gatewayBase(): string | null {
  const explicit = process.env.AGENT_LAB_PREVIEW_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '6096'
  u.pathname = ''
  return u.toString().replace(/\/+$/, '')
}

const DROP_REQ = new Set(['host', 'connection', 'keep-alive', 'cookie', 'content-length', 'transfer-encoding', 'upgrade', 'x-session-api-key', 'te', 'trailer', 'proxy-authorization', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip'])
const DROP_RES = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length', 'set-cookie'])

export async function proxyPreview(request: Request, id: string, rest: string[] | null): Promise<Response> {
  if (!PREVIEW_ID.test(id)) return new Response('Not found', { status: 404 })
  if (rest && rest.some((s) => !s || s === '.' || s === '..' || s.includes('\0'))) return new Response('Not found', { status: 404 })
  const base = gatewayBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return new Response('Live previews are not configured', { status: 503 })
  const inUrl = new URL(request.url)
  const path = rest === null ? '' : `/${rest.map(encodeURIComponent).join('/')}`
  const target = `${base}/p/${id}${path}${inUrl.search}`
  const headers = new Headers()
  request.headers.forEach((v, k) => { if (!DROP_REQ.has(k.toLowerCase())) headers.set(k, v) })
  const alpv = /(?:^|;\s*)alpv=([A-Za-z0-9_-]{16,48})/.exec(request.headers.get('cookie') ?? '')
  if (alpv) headers.set('cookie', `alpv=${alpv[1]}`)
  headers.set('X-Session-API-Key', token)
  const method = request.method.toUpperCase()
  const hasBody = !['GET', 'HEAD'].includes(method)
  let upstream: Response
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body: hasBody ? request.body : undefined,
      // @ts-expect-error Node fetch needs duplex for a streamed request body
      duplex: hasBody ? 'half' : undefined,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(300_000),
    })
  } catch {
    return new Response(unavailable(), { status: 502, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': 'sandbox' } })
  }
  const out = new Headers()
  upstream.headers.forEach((v, k) => { if (!DROP_RES.has(k.toLowerCase())) out.set(k, v) })
  for (const c of upstream.headers.getSetCookie?.() ?? []) if (/^alpv=/.test(c)) out.append('set-cookie', c)
  return new Response(method === 'HEAD' ? null : upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out })
}

function unavailable(): string {
  return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Preview unavailable</title><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0d12;color:#e7e9ee;font:15px system-ui;text-align:center"><div><h1 style="font-size:20px">The preview server is not answering</h1><p style="color:#9aa3b2">Try again in a minute.</p></div></body>'
}

export interface GatewayPublishResult {
  ok: boolean
  error?: string
  preview?: {
    id?: string
    name?: string
    slug?: string | null
    url?: string | null
    version?: number | null
    always_on?: boolean
    published?: { slug?: string | null; url?: string | null; version?: number | null; at?: string | null } | null
  }
}

/** Stamps rec.published and alwaysOn in the preview gateway registry (POST /__control/publish). */
export async function publishGatewayPreview(params: {
  key?: string
  name?: string
  task?: string
  slug?: string
  on?: boolean
}): Promise<GatewayPublishResult> {
  const base = gatewayBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return { ok: false, error: 'Live previews are not configured' }
  try {
    const res = await fetch(`${base}/__control/publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-API-Key': token,
      },
      body: JSON.stringify(params),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    })
    const data = (await res.json().catch(() => null)) as GatewayPublishResult | null
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Gateway publish failed (${res.status})` }
    }
    return data
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Gateway publish failed' }
  }
}

export interface GatewayDeleteResult {
  ok: boolean
  error?: string
  deleted?: string[]
  archivedSites?: string[]
}

/** Unpublishes, stops, and marks deleted all previews & hosted sites for a Builder project (POST /__control/delete). */
export async function deleteGatewayPreviews(task: string): Promise<GatewayDeleteResult> {
  const base = gatewayBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return { ok: false, error: 'Live previews are not configured' }
  try {
    const res = await fetch(`${base}/__control/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-API-Key': token,
      },
      body: JSON.stringify({ task }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    })
    const data = (await res.json().catch(() => null)) as GatewayDeleteResult | null
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Gateway delete failed (${res.status})` }
    }
    return data
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Gateway delete failed' }
  }
}
