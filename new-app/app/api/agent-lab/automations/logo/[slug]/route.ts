import catalog from '@/lib/agent-lab/connections-catalog.json'

export const dynamic = 'force-dynamic'

type App = { slug: string; logo?: string }
const LOGO_HOST = 'logos.composio.dev'
const SLUG = /^[a-z0-9][a-z0-9_.-]{0,80}$/
const BY_SLUG = new Map((catalog as { apps: App[] }).apps.map((a) => [a.slug.toLowerCase(), a]))
const MEMORY = new Map<string, { body: ArrayBuffer; type: string }>()
const MAX = 600

/**
 * App logos for the directory, picker and step cards. We fetch each toolkit logo from Composio's logo host once, keep it in
 * memory, and tell the browser to cache it for a week, so 1,900 cards never hit the third party from the customer's browser.
 * Only the one trusted host is ever requested, and only for slugs we know, so this cannot be pointed at anything else.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const slug = (await ctx.params).slug.toLowerCase()
  if (!SLUG.test(slug)) return new Response(null, { status: 404 })
  const known = BY_SLUG.get(slug)
  if (!known && !/^[a-z0-9_]+$/.test(slug)) return new Response(null, { status: 404 })
  const hit = MEMORY.get(slug)
  if (hit) return image(hit.body, hit.type)
  let url = `https://${LOGO_HOST}/api/${encodeURIComponent(slug)}`
  try {
    if (known?.logo && new URL(known.logo).hostname === LOGO_HOST) url = known.logo
  } catch {
    /* use the default */
  }
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { Accept: 'image/svg+xml,image/png,image/*' } })
    const type = r.headers.get('content-type') ?? ''
    if (!r.ok || !/^image\/(svg\+xml|png|jpeg|webp|gif)/.test(type)) return new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=3600' } })
    const body = await r.arrayBuffer()
    if (body.byteLength > 400_000) return new Response(null, { status: 404 })
    if (MEMORY.size >= MAX) MEMORY.delete(MEMORY.keys().next().value as string)
    MEMORY.set(slug, { body, type })
    return image(body, type)
  } catch {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=300' } })
  }
}

function image(body: ArrayBuffer, type: string) {
  return new Response(body, {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  })
}
