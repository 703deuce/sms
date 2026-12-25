import { resolveBuilderPrincipal } from '@/lib/server/builder-auth'

export const dynamic = 'force-dynamic'

/**
 * Live desktop video (noVNC) for the agent's computer, served through transovo.ai.
 *
 * The browser loads the existing noVNC client from the desktop service (port 6080) through this route:
 *   GET /api/agent-lab/desktop/view/novnc/<file>
 * The noVNC websocket goes to /api/agent-lab/desktop/view/websockify, which the upgrade hook in
 * instrumentation.ts forwards to the same desktop service.
 *
 * The desktop service's own view PIN (x-desktop-pin) is added here on the server and never sent to the browser.
 * The browser must pass the same sign-in check the agent page uses (resolveBuilderPrincipal).
 */
function desktopViewBase(): string | null {
  const explicit = process.env.AGENT_LAB_DESKTOP_VIEW_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  const u = new URL(url)
  u.port = '6080'
  u.pathname = ''
  u.search = ''
  return u.toString().replace(/\/+$/, '')
}

const DROP_RES = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length', 'set-cookie'])

export async function GET(request: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  const principal = await resolveBuilderPrincipal(request)
  if (!principal) return new Response('Sign in to see the agent computer', { status: 401 })

  const { path = [] } = await ctx.params
  if (path[0] !== 'novnc' || path.length < 2) return new Response('Not found', { status: 404 })
  if (path.some((s) => !s || s === '.' || s === '..' || s.includes('\0') || s.includes('/') || s.includes('\\'))) {
    return new Response('Not found', { status: 404 })
  }

  const base = desktopViewBase()
  const pin = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !pin) return new Response('Desktop view is not configured', { status: 503 })

  const search = new URL(request.url).search
  const target = base + '/' + path.map(encodeURIComponent).join('/') + search
  let upstream: Response
  try {
    upstream = await fetch(target, {
      headers: { 'x-desktop-pin': pin },
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    })
  } catch {
    return new Response('Desktop view unavailable', { status: 502 })
  }
  const headers = new Headers()
  upstream.headers.forEach((v, k) => {
    if (!DROP_RES.has(k.toLowerCase())) headers.set(k, v)
  })
  headers.set('Cache-Control', 'private, no-store')
  return new Response(upstream.body, { status: upstream.status, headers })
}
