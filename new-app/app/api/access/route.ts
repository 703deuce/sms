import { ACCESS_COOKIE, isValidSiteAccessKey, safeNext, siteAccessCookieValue } from '@/lib/site-access'

export const dynamic = 'force-dynamic'

const YEAR = 60 * 60 * 24 * 365

async function grant(next: string, origin: string): Promise<Response> {
  const value = await siteAccessCookieValue()
  if (!value) return Response.json({ error: 'Access is not configured on this server' }, { status: 503 })
  const res = new Response(null, { status: 303, headers: { Location: new URL(next, origin).toString(), 'Cache-Control': 'no-store' } })
  res.headers.append('Set-Cookie', `${ACCESS_COOKIE}=${value}; Path=/; Max-Age=${YEAR}; HttpOnly; Secure; SameSite=Lax`)
  return res
}

function deny(next: string, origin: string): Response {
  const u = new URL('/access', origin)
  u.searchParams.set('next', next)
  u.searchParams.set('error', '1')
  return new Response(null, { status: 303, headers: { Location: u.toString(), 'Cache-Control': 'no-store' } })
}

function originOf(req: Request): string {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'transovo.ai'
  const proto = req.headers.get('x-forwarded-proto') || 'https'
  return `${proto}://${host}`
}

/** One-tap sign-in link: /api/access?key=<owner key>&next=/app/agent-lab. Sign out: /api/access?logout=1. */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const origin = originOf(req)
  const next = safeNext(url.searchParams.get('next'))
  if (url.searchParams.get('logout')) {
    const res = new Response(null, { status: 303, headers: { Location: new URL('/', origin).toString() } })
    res.headers.append('Set-Cookie', `${ACCESS_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`)
    return res
  }
  if (await isValidSiteAccessKey(url.searchParams.get('key'))) return grant(next, origin)
  await new Promise((r) => setTimeout(r, 400))
  return deny(next, origin)
}

/** Form post from /access. */
export async function POST(req: Request) {
  const origin = originOf(req)
  let key = ''
  let next = '/app/agent-lab'
  try {
    const form = await req.formData()
    key = String(form.get('key') ?? '')
    next = safeNext(String(form.get('next') ?? ''))
  } catch {
    return deny(next, origin)
  }
  if (await isValidSiteAccessKey(key)) return grant(next, origin)
  await new Promise((r) => setTimeout(r, 400))
  return deny(next, origin)
}
