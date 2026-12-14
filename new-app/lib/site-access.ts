/**
 * Owner access gate (Dec 14 2026, security pass "no open panels / no public customer data").
 *
 * Root cause this closes: the app runs single-workspace with no customer login (DEV_AUTH_BYPASS / internal user), and
 * /api/agent-lab/* plus most other /api routes resolve "the" workspace for every caller, so anyone on the internet could
 * read CRM contacts, SMS threads and chats and start an Admin agent chat (SEC1, Dec 1 2026).
 *
 * Until per-customer login exists, every private surface (/app, /dev, every /api route that is not a public or
 * self-authenticated endpoint) needs the owner access cookie. The access key is SITE_ACCESS_KEY when set, otherwise it is
 * derived (HMAC) from the server-only AGENT_LAB_TOKEN, so the key itself is never stored in the repo. The cookie holds an
 * HMAC of the key, never the key. Edge- and Node-safe (Web Crypto only).
 */

export const ACCESS_COOKIE = 'tv_owner_access'
export const ACCESS_HEADER = 'x-transovo-access'

/** Public endpoints: visitors of customer sites, booking/review/pay pages, and callers that authenticate themselves
 *  (webhook signatures, HMAC worker auth, service tokens, signed URLs, per-routine secrets). Prefix match. */
const PUBLIC_API_PREFIXES = [
  '/api/access',
  '/api/health',
  '/api/book/',
  '/api/public/',
  '/api/public-pay/',
  '/api/public-billing/',
  '/api/rv/',
  '/api/ct/',
  '/api/telnyx/',
  '/api/hooks/',
  '/api/cron/',
  '/api/internal/',
  '/api/sms-media/',
  '/api/trace',
  '/api/t2v/internal/',
  '/api/recording/livekit/webhook',
  '/api/streamer/webhooks/',
  // Motion Studio render workers call these from outside (job-scoped); see ROLLBACK/residual risks.
  '/api/motion-studio/agent/',
  '/api/motion-studio/_scene/',
  '/api/motion-studio/%5Fscene/',
  // Agent Lab: forms on customer-built sites, published pages, routine webhooks (per-routine secret), Composio webhook,
  // Telnyx lookups (service token), live previews (unguessable job id; sandboxed frames do not send SameSite cookies).
  '/api/agent-lab/forms/',
  '/api/agent-lab/pages/',
  '/api/agent-lab/webhooks/',
  '/api/agent-lab/composio/webhook',
  '/api/agent-lab/sms/telnyx/',
  '/api/agent-lab/preview/',
]

/** True when the path needs the owner access cookie. */
export function isProtectedPath(pathname: string): boolean {
  if (pathname === '/app' || pathname.startsWith('/app/')) return true
  if (pathname === '/dev' || pathname.startsWith('/dev/')) return true
  if (pathname.startsWith('/api/')) {
    return !PUBLIC_API_PREFIXES.some((p) => {
      const bare = p.replace(/\/$/, '')
      return pathname === bare || pathname.startsWith(bare + '/')
    })
  }
  return false
}

const enc = new TextEncoder()

async function hmacHex(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(message)))
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** The owner access key (what the owner types once per device), or null when the server has nothing to derive it from. */
export async function siteAccessKey(): Promise<string | null> {
  const set = process.env.SITE_ACCESS_KEY?.trim()
  if (set && set.length >= 24) return set
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!token || token.length < 24) return null
  return (await hmacHex(token, 'transovo-owner-access-key-v1')).slice(0, 40)
}

/** Cookie value for a valid session: HMAC of the key, so the cookie never carries the key itself. */
export async function siteAccessCookieValue(): Promise<string | null> {
  const key = await siteAccessKey()
  return key ? hmacHex(key, 'transovo-owner-access-cookie-v1') : null
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return null
}

/** True when the key matches (constant time). */
export async function isValidSiteAccessKey(candidate: string | null | undefined): Promise<boolean> {
  const key = await siteAccessKey()
  return Boolean(key && candidate && safeEqual(candidate.trim(), key))
}

/** True when the request carries the owner access cookie or the access header (test harnesses). */
export async function hasSiteAccess(req: Request): Promise<boolean> {
  const cookie = readCookie(req.headers.get('cookie'), ACCESS_COOKIE)
  if (cookie) {
    const want = await siteAccessCookieValue()
    if (want && safeEqual(cookie, want)) return true
  }
  const header = req.headers.get(ACCESS_HEADER)
  return header ? isValidSiteAccessKey(header) : false
}

/** For route handlers the middleware does not run on: null when allowed, else a 401 response. */
export async function requireSiteAccess(req: Request): Promise<Response | null> {
  if (await hasSiteAccess(req)) return null
  return Response.json({ error: 'Sign in required' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
}

/** Only same-site relative paths are allowed as the post-sign-in destination (no open redirect). */
export function safeNext(raw: string | null | undefined): string {
  const v = (raw || '').trim()
  if (!v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return '/app/agent-lab'
  return v.slice(0, 500)
}
