import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { isScreenwritingEnabled } from '@/lib/features/screenwriting'
import { emitTrace, newRequestId, TRACE_HEADER, traceOff, validRequestId } from '@/lib/trace/core'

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

/** On https://<business>.sites.transovo.ai/book/<slug>, rewrite to /book/<business>/<slug>. */
function bookingRewrite(request: NextRequest, forwarded: Headers | null): NextResponse | null {
  const business = sitesBusiness(request)
  if (!business) return null
  const { pathname } = request.nextUrl
  const m = pathname.match(/^\/book\/([A-Za-z0-9_-]+)$/)
  if (!m || m[1] === 'manage') return null
  const url = request.nextUrl.clone()
  url.pathname = `/book/${business}/${m[1]}`
  return forwarded ? NextResponse.rewrite(url, { request: { headers: forwarded } }) : NextResponse.rewrite(url)
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (screenwritingBlocked(pathname)) {
    return new NextResponse('Not Found', { status: 404 })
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
  // ecom-audit3: /api/agent-lab is excluded. With proxy/middleware on a route, Next buffers the request body and cuts it at
  // experimental.proxyClientMaxBodySize (12 MB here) with only a console warning, so chat attachments over 12 MB
  // arrived truncated although the chat allows 200 MB. This middleware does nothing for /api/agent-lab anyway.
  matcher: ['/((?!_next/image|favicon.ico|api/agent-lab/).*)'],
}
