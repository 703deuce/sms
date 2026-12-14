import { NextResponse } from 'next/server'
import { AuthRequiredError, requireAuthenticatedUser } from '@/lib/server/auth/session'
import { securityBase, securityFetch } from '@/lib/server/security'
import { demoGet, demoPost } from '@/lib/agent-lab/security/demo'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** /api/agent-lab/security/<path> -> sec-api /v1/ui/<path> (or /v1/kb/reports/{id}/html).
 * Fail-closed: requires a signed-in Transovo user. Service token stays on the server.
 * When sec-api is not configured or unreachable (?demo=1 forces fixtures), JSON routes fall back to labelled demo data.
 */
const SEGMENT = /^[A-Za-z0-9_.+-]{1,120}$/
const ROOTS = new Set(['projects', 'findings', 'reports'])

function upstreamPath(parts: string[], search: string): string | null {
  if (!parts?.length || !ROOTS.has(parts[0]) || !parts.every((s) => SEGMENT.test(s))) return null
  if (parts[0] === 'reports' && parts.length === 2 && search.includes('format=html')) {
    return `/v1/kb/reports/${encodeURIComponent(parts[1])}/html`
  }
  if (parts[0] === 'reports' && parts.length === 3 && parts[2] === 'html') {
    return `/v1/kb/reports/${encodeURIComponent(parts[1])}/html`
  }
  return `/v1/ui/${parts.map(encodeURIComponent).join('/')}`
}

function isHtmlUpstream(upstream: string) {
  return upstream.startsWith('/v1/kb/')
}

async function authorize(req: Request) {
  try {
    await requireAuthenticatedUser(req)
  } catch (e) {
    if (e instanceof AuthRequiredError) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }
    throw e
  }
  return null
}

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const denied = await authorize(req)
  if (denied) return denied

  const { path } = await ctx.params
  const url = new URL(req.url)
  const wantDemo = url.searchParams.get('demo') === '1'
  const upstream = upstreamPath(path, url.search)
  if (!upstream) return NextResponse.json({ error: 'not found' }, { status: 404 })

  if (!wantDemo && !isHtmlUpstream(upstream)) {
    if (!securityBase() || !(process.env.SEC_API_TOKEN ?? '').trim()) {
      const reply = req.method === 'POST' ? demoPost(path) : demoGet(path)
      if (!reply) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
      return NextResponse.json({ ...reply, demo: true })
    }
  }

  if (!wantDemo) {
    const search = isHtmlUpstream(upstream) ? '' : url.search
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer()
    const res = await securityFetch(`${upstream}${search}`, {
      method: req.method,
      body,
      headers: { Accept: req.headers.get('Accept') ?? '*/*' },
      timeoutMs: 30_000,
    })

    if (isHtmlUpstream(upstream)) {
      const headers = new Headers()
      const ct = res.headers.get('content-type')
      if (ct) headers.set('content-type', ct)
      headers.set('Cache-Control', 'private, no-store')
      return new Response(res.body, { status: res.status, headers })
    }

    if (res.ok) return NextResponse.json(await res.json())
    if (res.status === 404) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
    if (res.status === 503 || res.status === 502) {
      const reply = req.method === 'POST' ? demoPost(path) : demoGet(path)
      if (reply) return NextResponse.json({ ...reply, demo: true })
    }
    const json = await res.json().catch(() => ({}))
    return NextResponse.json(json, { status: res.status })
  }

  const reply = req.method === 'POST' ? demoPost(path) : demoGet(path)
  if (!reply) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
  return NextResponse.json({ ...reply, demo: true })
}

export const GET = proxy
export const POST = proxy