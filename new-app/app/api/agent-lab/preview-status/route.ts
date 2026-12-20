export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/**
 * Same-origin preview readiness for <slug>.sites.transovo.ai preview cards.
 * The browser must not fetch https://<slug>.sites.transovo.ai/__preview/status directly (CORS → console error).
 * Always answers HTTP 200 with a status payload so a missing/asleep site never logs a failed resource.
 */
export async function GET(req: Request) {
  const slug = (new URL(req.url).searchParams.get('slug') ?? '').trim().toLowerCase()
  const headers = { 'Cache-Control': 'no-store' }
  if (!SLUG_RE.test(slug)) return Response.json({ status: 'missing' }, { headers })
  try {
    const upstream = await fetch(`https://${slug}.sites.transovo.ai/__preview/status`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
      headers: { accept: 'application/json' },
    })
    if (!upstream.ok) return Response.json({ status: 'missing' }, { headers })
    // Published static sites answer /__preview/status with their index HTML (HTTP 200): that means the site is live.
    if (!(upstream.headers.get('content-type') ?? '').includes('json')) {
      const html = await upstream.text().catch(() => '')
      const title = /<title>([^<]{1,160})<\/title>/i.exec(html)?.[1]?.trim()
      return Response.json({ status: 'live', kind: 'static', ...(title ? { title } : {}) }, { headers })
    }
    const data = (await upstream.json().catch(() => null)) as Record<string, unknown> | null
    return Response.json(data ?? { status: 'live', kind: 'static' }, { headers })
  } catch {
    return Response.json({ status: 'unknown' }, { headers })
  }
}
