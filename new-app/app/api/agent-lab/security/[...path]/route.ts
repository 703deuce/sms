import { AuthRequiredError, requireAuthenticatedUser } from '@/lib/server/auth/session'
import { securityFetch } from '@/lib/server/security'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** /api/agent-lab/security/<path> -> sec-api /v1/ui/<path> (or /v1/kb/reports/{id}/html).
 * Fail-closed: requires a signed-in Transovo user. Service token stays on the server.
 */
const SEGMENT = /^[A-Za-z0-9_.+-]{1,120}$/
const ROOTS = new Set(['projects', 'findings', 'reports'])

function upstreamPath(parts: string[], search: string): string | null {
  if (!parts?.length || !ROOTS.has(parts[0]) || !parts.every((s) => SEGMENT.test(s))) return null
  // HTML render lives under /v1/kb/reports/{id}/html
  if (parts[0] === 'reports' && parts.length === 2 && search.includes('format=html')) {
    return `/v1/kb/reports/${encodeURIComponent(parts[1])}/html`
  }
  if (parts[0] === 'reports' && parts.length === 3 && parts[2] === 'html') {
    return `/v1/kb/reports/${encodeURIComponent(parts[1])}/html`
  }
  return `/v1/ui/${parts.map(encodeURIComponent).join('/')}`
}

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  try {
    await requireAuthenticatedUser(req)
  } catch (e) {
    if (e instanceof AuthRequiredError) {
      return Response.json({ error: 'Authentication required' }, { status: 401 })
    }
    throw e
  }

  const { path } = await ctx.params
  const url = new URL(req.url)
  const upstream = upstreamPath(path, url.search)
  if (!upstream) return Response.json({ error: 'not found' }, { status: 404 })

  const search = upstream.startsWith('/v1/kb/') ? '' : url.search
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer()
  const res = await securityFetch(`${upstream}${search}`, {
    method: req.method,
    body,
    headers: { Accept: req.headers.get('Accept') ?? '*/*' },
    timeoutMs: 30_000,
  })
  const headers = new Headers()
  const ct = res.headers.get('content-type')
  if (ct) headers.set('content-type', ct)
  headers.set('Cache-Control', 'private, no-store')
  return new Response(res.body, { status: res.status, headers })
}

export const GET = proxy
export const POST = proxy
