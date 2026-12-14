import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { isScreenwritingEnabled } from '@/lib/features/screenwriting'
import { emitTrace, newRequestId, TRACE_HEADER, traceOff, validRequestId } from '@/lib/trace/core'
import { hasSiteAccess, isProtectedPath } from '@/lib/site-access'

const NO_STORE = 'private, no-store, must-revalidate'

function screenwritingBlocked(pathname: string): boolean {
  if (isScreenwritingEnabled()) return false
  return (
    pathname === '/app/sw' ||
    pathname.startsWith('/app/sw/') ||
    pathname.startsWith('/api/sw/') ||
    pathname.startsWith('/s/')
  )
}


function sitesBusiness(request: NextRequest): string | null {
  const header = request.headers.get('x-transovo-business')
  if (header && /^[a-z0-9-]{2,64}$/i.test(header)) return header.toLowerCase()
  const host = (request.headers.get('host') || '').split(':')[0].toLowerCase()
  const m = host.match(/^([a-z0-9-]+)\.sites\.transovo\.ai$/)
  return m?.[1] ?? null
}

/** The <business>.sites.transovo.ai address does not serve the app's assets, so a booking link on it sends visitors to the
 *  working address instead: https://transovo.ai/book/<business>/<slug> (query kept, so embeds still work). */
function bookingRewrite(request: NextRequest, _forwarded: Headers | null): NextResponse | null {
  const business = sitesBusiness(request)
  if (!business) return null
  const { pathname } = request.nextUrl
  const m = pathname.match(/^\/book\/([A-Za-z0-9_-]+)$/)
  const manage = pathname.match(/^\/book\/manage\/([A-Za-z0-9_-]+)$/)
  if (!m && !manage) return null
  if (m && m[1] === 'manage') return null
  const target = new URL(manage ? pathname : `/book/${business}/${m![1]}`, 'https://transovo.ai')
  target.search = request.nextUrl.search
  return NextResponse.redirect(target, 307)
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (screenwritingBlocked(pathname)) {
    return new NextResponse('Not Found', { status: 404 })
  }

  // Owner access gate (Dec 14 2026 security pass, closes SEC1): private pages and APIs need the owner access cookie.
  // Public and self-authenticated endpoints are listed in lib/site-access.ts.
  if (isProtectedPath(pathname) && !(await hasSiteAccess(request))) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Sign in required' }, { status: 401, headers: { 'Cache-Control': NO_STORE } })
    }
    const url = request.nextUrl.clone()
    url.pathname = '/access'
    url.search = ''
    url.searchParams.set('next', pathname + request.nextUrl.search)
    return NextResponse.redirect(url)
  }

  if (pathname === '/app/clips/exports') {
    const url = request.nextUrl.clone()
    url.pathname = '/app/exports'
    return NextResponse.redirect(url)
  }

  // Platform trace: one request id per request, kept from the browser when it sent one, forwarded to the route
  // (request header) and returned to the browser (response header). Kill switch: TRACE_OFF=1.
  const tracing = !traceOff()
  const isApi = pathname.startsWith('/api/')
  let requestId: string | null = null
  let forwarded: Headers | null = null
  if (tracing) {
    requestId = validRequestId(request.headers.get(TRACE_HEADER)) || newRequestId('r')
    forwarded = new Headers(request.headers)
    forwarded.set(TRACE_HEADER, requestId)
  }
  let response: NextResponse = bookingRewrite(request, forwarded) ?? (forwarded ? NextResponse.next({ request: { headers: forwarded } }) : NextResponse.next())
  if (tracing && requestId) response.headers.set(TRACE_HEADER, requestId)

  const isDocument =
    !pathname.startsWith('/_next/static') &&
    !pathname.startsWith('/_next/image') &&
    !pathname.startsWith('/api/') &&
    !pathname.match(/\.[a-z0-9]+$/i)

  if (isDocument) {
    response.headers.set('Cache-Control', NO_STORE)
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('Vary', 'Cookie, Accept-Encoding')
  }

  if (pathname.startsWith('/_next/static/')) {
    response.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  }

  if (pathname.startsWith('/book/') && request.nextUrl.searchParams.get('embed') === '1') {
    response.headers.set('Content-Security-Policy', 'frame-ancestors *')
  }

  if (tracing && requestId && (isApi || isDocument) && pathname !== '/api/health') {
    emitTrace({
      src: isApi ? 'api' : 'web',
      kind: 'request',
      name: `${request.method} ${pathname}`,
      status: 'info',
      requestId,
      data: {
        method: request.method,
        path: pathname,
        query: request.nextUrl.search ? request.nextUrl.search.slice(0, 300) : undefined,
        from_browser: request.headers.get(TRACE_HEADER) === requestId,
        referer_path: (() => {
          try {
            const r = request.headers.get('referer')
            return r ? new URL(r).pathname : undefined
          } catch {
            return undefined
          }
        })(),
      },
    })
  }

  return response
}

export const config = {
  // Dec 14 2026: /api/agent-lab is now covered (owner access gate) EXCEPT the routes that take large uploads
  // (conversations/*, skills/import, voice/transcribe), which check requireSiteAccess() in the handler instead.
  // ecom-audit3 (why those stay excluded): /api/agent-lab was excluded. With proxy/middleware on a route, Next buffers the request body and cuts it at
  // experimental.proxyClientMaxBodySize (12 MB here) with only a console warning, so chat attachments over 12 MB
  // arrived truncated although the chat allows 200 MB. This middleware does nothing for /api/agent-lab anyway.
  matcher: ['/((?!_next/image|favicon.ico|api/agent-lab/conversations|api/agent-lab/skills/import|api/agent-lab/voice/transcribe).*)'],
}
