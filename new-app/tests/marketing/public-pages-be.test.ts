import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, beforeEach } from 'vitest'
import { GET as getBuilderShowcase } from '@/app/api/builder/showcase/route'
import { GET as getHomepageShowcase } from '@/app/api/marketing/homepage-showcase/route'
import { POST as postFunnel } from '@/app/api/marketing/funnel/route'
import {
  getInMemoryFunnelCount,
  resetInMemoryFunnelCounters,
  validateFunnelPayload,
} from '@/lib/server/marketing/funnel-store'
import { metadata as aiImagesMetadata } from '@/app/(marketing)/ai-images/page'
import { metadata as builderMetadata } from '@/app/(marketing)/builder/page'
import { metadata as homeMetadata } from '@/app/(marketing)/page'
import { metadata as imagesStudioMetadata } from '@/app/images/page'
import AiImagesOg, {
  alt as aiImagesOgAlt,
  contentType as aiImagesOgContentType,
  size as aiImagesOgSize,
} from '@/app/(marketing)/ai-images/opengraph-image'
import BuilderOg, {
  alt as builderOgAlt,
  contentType as builderOgContentType,
  size as builderOgSize,
} from '@/app/(marketing)/builder/opengraph-image'
import HomeOg, {
  alt as homeOgAlt,
  contentType as homeOgContentType,
  size as homeOgSize,
} from '@/app/(marketing)/opengraph-image'

const APP_ROOT = path.resolve(__dirname, '../..')

function makeRequest(url: string, init: RequestInit & { ip?: string } = {}): Request {
  const headers = new Headers(init.headers)
  if (init.ip) headers.set('x-forwarded-for', init.ip)
  return new Request(url, { ...init, headers })
}

describe('GET /api/builder/showcase (LND-BLD-010)', () => {
  it('returns all 6 curated archetypes with valid cache headers, ETag, and existing static thumbnails', async () => {
    const res = await getBuilderShowcase(
      makeRequest('https://transovo.ai/api/builder/showcase', { ip: '198.51.100.10' }),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('public')
    expect(res.headers.get('cache-control')).toContain('s-maxage=300')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    const etag = res.headers.get('etag')
    expect(etag).toMatch(/^"pub-[a-f0-9]{16}"$/)

    const body = await res.json()
    expect(body.activeCategory).toBe('all')
    expect(body.total).toBe(6)
    expect(body.items).toHaveLength(6)
    expect(body.categories).toHaveLength(6)

    // Never touches coffee-roastery proof site
    const serialized = JSON.stringify(body)
    expect(serialized.toLowerCase()).not.toContain('coffee-roastery')

    for (const item of body.items) {
      expect(item.subdomain).toMatch(/\.sites\.transovo\.ai$/)
      expect(item.displayDomain).toBe(item.subdomain)
      // No dead/404 preview links: previewUrl is either null or a verified live URL.
      if (item.previewUrl === null) {
        expect(item.liveUrlAvailable).toBe(false)
      } else {
        expect(typeof item.previewUrl).toBe('string')
        expect(item.liveUrlAvailable).toBe(true)
        expect(item.previewUrl).toMatch(/^https:\/\/[a-z0-9-]+\.sites\.transovo\.ai\/?$/)
      }
      expect(item.remixHref).toContain('/app/agent-lab/builder?')
      expect(item.remixHref).toContain('prompt=')
      expect(item.remixHref).toContain(`type=${item.category}`)

      const desktopPath = path.join(APP_ROOT, 'public', item.thumbnail.desktop)
      const mobilePath = path.join(APP_ROOT, 'public', item.thumbnail.mobile)
      expect(fs.existsSync(desktopPath), `Missing desktop thumb ${desktopPath}`).toBe(true)
      expect(fs.existsSync(mobilePath), `Missing mobile thumb ${mobilePath}`).toBe(true)
      expect(fs.statSync(desktopPath).size).toBeGreaterThan(1000)
      expect(fs.statSync(mobilePath).size).toBeGreaterThan(1000)
    }

    // ETag conditional request returns 304 Not Modified
    const res304 = await getBuilderShowcase(
      makeRequest('https://transovo.ai/api/builder/showcase', {
        ip: '198.51.100.10',
        headers: { 'if-none-match': etag! },
      }),
    )
    expect(res304.status).toBe(304)
  })

  it('filters by category and enforces limit parameter cleanly', async () => {
    const res = await getBuilderShowcase(
      makeRequest('https://transovo.ai/api/builder/showcase?category=saas&limit=1', { ip: '198.51.100.11' }),
    )
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.activeCategory).toBe('saas')
    expect(body.total).toBe(2)
    expect(body.items).toHaveLength(1)
    expect(body.items[0].category).toBe('saas')
    expect(body.items[0].isSidebarApp).toBe(true)
  })

  it('rejects invalid category or limit with 400 and Cache-Control: no-store', async () => {
    const badCat = await getBuilderShowcase(
      makeRequest('https://transovo.ai/api/builder/showcase?category=invalid', { ip: '198.51.100.12' }),
    )
    expect(badCat.status).toBe(400)
    expect(badCat.headers.get('cache-control')).toBe('no-store')

    const badLimit = await getBuilderShowcase(
      makeRequest('https://transovo.ai/api/builder/showcase?limit=999', { ip: '198.51.100.12' }),
    )
    expect(badLimit.status).toBe(400)
  })

  it('enforces per-IP rate limiting (429 + Retry-After)', async () => {
    const ip = '198.51.100.99'
    let lastStatus = 200
    let retryAfter: string | null = null
    for (let i = 0; i < 125; i++) {
      const r = await getBuilderShowcase(makeRequest('https://transovo.ai/api/builder/showcase', { ip }))
      lastStatus = r.status
      retryAfter = r.headers.get('retry-after')
      if (lastStatus === 429) break
    }
    expect(lastStatus).toBe(429)
    expect(retryAfter).toBe('60')
  })
})

describe('GET /api/marketing/homepage-showcase (HOME-11-014)', () => {
  it('returns verified static Builder (SaaS/Website × Desktop/Mobile) and Images 3-tile manifest', async () => {
    const res = await getHomepageShowcase(
      makeRequest('https://transovo.ai/api/marketing/homepage-showcase', { ip: '198.51.100.20' }),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('s-maxage=300')
    const etag = res.headers.get('etag')
    expect(etag).toMatch(/^"pub-[a-f0-9]{16}"$/)

    const body = await res.json()
    expect(JSON.stringify(body).toLowerCase()).not.toContain('coffee-roastery')

    for (const key of ['saas', 'website'] as const) {
      const frame = body.builderFrames[key]
      expect(frame.subdomain).toMatch(/\.sites\.transovo\.ai$/)
      expect(frame.displayDomain).toBe(frame.subdomain)
      if (frame.previewUrl === null) expect(frame.liveUrlAvailable).toBe(false)
      else expect(frame.liveUrlAvailable).toBe(true)
      expect(frame.remixHref).toContain('src=home-builder')
      expect(fs.existsSync(path.join(APP_ROOT, 'public', frame.desktop.src))).toBe(true)
      expect(fs.existsSync(path.join(APP_ROOT, 'public', frame.mobile.src))).toBe(true)
    }
    expect(body.builderFrames.saas.isSidebarApp).toBe(true)

    expect(body.imagesTiles).toHaveLength(3)
    const transparentTile = body.imagesTiles.find((t: { transparent: boolean }) => t.transparent)
    expect(transparentTile).toBeDefined()
    for (const tile of body.imagesTiles) {
      expect(tile.remixHref).toContain('src=home-images')
      expect(fs.existsSync(path.join(APP_ROOT, 'public', tile.src))).toBe(true)
    }

    const res304 = await getHomepageShowcase(
      makeRequest('https://transovo.ai/api/marketing/homepage-showcase', {
        ip: '198.51.100.20',
        headers: { 'if-none-match': etag! },
      }),
    )
    expect(res304.status).toBe(304)
  })
})

type PreviewEntry = { id: string; previewUrl: string | null; liveUrlAvailable: boolean }

describe('Showcase preview URLs never point at dead deployments', () => {
  it('emits previewUrl null + liveUrlAvailable false for curated items without a live site; any non-null previewUrl must be live', async () => {
    const body = await (
      await getBuilderShowcase(makeRequest('https://transovo.ai/api/builder/showcase', { ip: '198.51.100.40' }))
    ).json()
    const home = await (
      await getHomepageShowcase(makeRequest('https://transovo.ai/api/marketing/homepage-showcase', { ip: '198.51.100.41' }))
    ).json()
    const entries: PreviewEntry[] = [...body.items, home.builderFrames.saas, home.builderFrames.website]
    expect(entries).toHaveLength(8)
    for (const e of entries) {
      expect(e).toHaveProperty('previewUrl')
      expect(e).toHaveProperty('liveUrlAvailable')
      if (e.previewUrl === null) {
        expect(e.liveUrlAvailable, e.id).toBe(false)
        continue
      }
      expect(e.liveUrlAvailable, e.id).toBe(true)
      // Live probe only when explicitly requested so default unit runs stay offline.
      if (process.env.SHOWCASE_LIVE_URL_CHECK === '1') {
        const probe = await fetch(e.previewUrl, { method: 'GET', redirect: 'follow' })
        expect(probe.status, e.id + ' -> ' + e.previewUrl).toBe(200)
      }
    }
    // The 6 curated archetypes have no live *.sites.transovo.ai deployment (HTTP 404 verified Dec 20, 2026).
    expect(body.items.every((i: PreviewEntry) => i.previewUrl === null)).toBe(true)
  })

  it('ships thumbnails at the exact documented dimensions', async () => {
    const sharp = (await import('sharp')).default
    const body = await (
      await getBuilderShowcase(makeRequest('https://transovo.ai/api/builder/showcase', { ip: '198.51.100.42' }))
    ).json()
    for (const item of body.items) {
      const d = await sharp(path.join(APP_ROOT, 'public', item.thumbnail.desktop)).metadata()
      const m = await sharp(path.join(APP_ROOT, 'public', item.thumbnail.mobile)).metadata()
      expect([d.width, d.height], item.id).toEqual([960, 600])
      expect([m.width, m.height], item.id).toEqual([390, 680])
      expect(d.format).toBe('webp')
      expect(m.format).toBe('webp')
    }
  })
})

describe('Homepage OG card copy', () => {
  it('contains no literal citation markers', async () => {
    const src = fs.readFileSync(path.join(APP_ROOT, 'app/(marketing)/opengraph-image.tsx'), 'utf8')
    expect(src).not.toMatch(/\[\d+\]/)
    expect(src).toContain('Live web search with verified source citations')
  })
})

describe('POST /api/marketing/funnel (IMG-LP-014, LND-BLD-012, HOME-11-016)', () => {
  beforeEach(() => {
    resetInMemoryFunnelCounters()
  })

  it('records valid Images, Builder, and Homepage funnel events with 202 and Cache-Control: no-store', async () => {
    const cases = [
      { event: 'images_studio_entry', page: '/images', src: 'lp-hero' },
      { event: 'builder_lp_prompt_submit', page: '/builder', src: 'builder-hero', mode: 'plan', category: 'saas' },
      { event: 'home_hero_submit', page: '/', src: 'home-hero', mode: 'chat' },
    ]

    for (const payload of cases) {
      const res = await postFunnel(
        makeRequest('https://transovo.ai/api/marketing/funnel', {
          method: 'POST',
          ip: '198.51.100.30',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ...payload, email: 'ignored-pii@example.com', freeText: 'ignored' }),
        }),
      )
      expect(res.status).toBe(202)
      expect(res.headers.get('cache-control')).toBe('no-store')
      const body = await res.json()
      expect(body).toEqual({ ok: true, recorded: true })
      expect(getInMemoryFunnelCount(payload)).toBe(1)
    }
  })

  it('accepts text/plain sendBeacon JSON bodies cleanly', async () => {
    const payload = { event: 'builder_lp_cta_click', page: '/builder', src: 'builder-pricing' }
    const res = await postFunnel(
      makeRequest('https://transovo.ai/api/marketing/funnel', {
        method: 'POST',
        ip: '198.51.100.31',
        headers: { 'content-type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(payload),
      }),
    )
    expect(res.status).toBe(202)
    expect(getInMemoryFunnelCount(payload)).toBe(1)
  })

  it('rejects disallowed events, pages, sources, malformed JSON, and oversized bodies', async () => {
    expect(validateFunnelPayload({ event: 'evil_event', page: '/', src: 'direct' }).ok).toBe(false)
    expect(validateFunnelPayload({ event: 'home_lp_view', page: '/admin', src: 'direct' }).ok).toBe(false)
    expect(validateFunnelPayload({ event: 'home_lp_view', page: '/', src: 'unknown-src' }).ok).toBe(false)

    const badEvent = await postFunnel(
      makeRequest('https://transovo.ai/api/marketing/funnel', {
        method: 'POST',
        ip: '198.51.100.32',
        body: JSON.stringify({ event: 'not_allowed', page: '/', src: 'home-hero' }),
      }),
    )
    expect(badEvent.status).toBe(400)

    const badJson = await postFunnel(
      makeRequest('https://transovo.ai/api/marketing/funnel', {
        method: 'POST',
        ip: '198.51.100.32',
        body: '{broken',
      }),
    )
    expect(badJson.status).toBe(400)

    const tooBig = await postFunnel(
      makeRequest('https://transovo.ai/api/marketing/funnel', {
        method: 'POST',
        ip: '198.51.100.32',
        body: JSON.stringify({ event: 'home_lp_view', page: '/', src: 'home-hero', pad: 'x'.repeat(2500) }),
      }),
    )
    expect(tooBig.status).toBe(413)
  })

  it('enforces per-IP rate limiting (429 + Retry-After)', async () => {
    const ip = '198.51.100.98'
    let lastStatus = 202
    for (let i = 0; i < 65; i++) {
      const r = await postFunnel(
        makeRequest('https://transovo.ai/api/marketing/funnel', {
          method: 'POST',
          ip,
          body: JSON.stringify({ event: 'images_lp_view', page: '/ai-images', src: 'lp-hero' }),
        }),
      )
      lastStatus = r.status
      if (lastStatus === 429) break
    }
    expect(lastStatus).toBe(429)
  })
})

describe('Dynamic 1200x630 OpenGraph Image Routes (IMG-LP-012, LND-BLD-012, HOME-11-015)', () => {
  it('renders valid PNG responses for /ai-images, /builder, and /', async () => {
    const routes = [
      { name: '/ai-images', fn: AiImagesOg, size: aiImagesOgSize, contentType: aiImagesOgContentType, alt: aiImagesOgAlt },
      { name: '/builder', fn: BuilderOg, size: builderOgSize, contentType: builderOgContentType, alt: builderOgAlt },
      { name: '/', fn: HomeOg, size: homeOgSize, contentType: homeOgContentType, alt: homeOgAlt },
    ]

    for (const r of routes) {
      expect(r.size, r.name).toEqual({ width: 1200, height: 630 })
      expect(r.contentType, r.name).toBe('image/png')
      expect(r.alt.length, r.name).toBeGreaterThan(10)

      const res = r.fn()
      expect(res.status, r.name).toBe(200)
      expect(res.headers.get('content-type'), r.name).toContain('image/png')
      const bytes = new Uint8Array(await res.arrayBuffer())
      // PNG magic bytes: 89 50 4E 47
      expect(bytes[0]).toBe(0x89)
      expect(bytes[1]).toBe(0x50)
      expect(bytes[2]).toBe(0x4e)
      expect(bytes[3]).toBe(0x47)
      expect(bytes.length).toBeGreaterThan(5000)
    }
  })
})

describe('SEO Metadata Parity & Jargon Cleanup (IMG-LP-008, LND-BLD-012, HOME-11-015)', () => {
  it('exposes canonical, OpenGraph, and summary_large_image Twitter cards with zero forbidden jargon', () => {
    const entries = [
      { name: '/ai-images', meta: aiImagesMetadata, canonicalSuffix: '/ai-images' },
      { name: '/builder', meta: builderMetadata, canonicalSuffix: '/builder' },
      { name: '/', meta: homeMetadata, canonicalSuffix: 'transovo.ai' },
      { name: '/images', meta: imagesStudioMetadata, canonicalSuffix: '/images' },
    ]

    for (const entry of entries) {
      const serialized = JSON.stringify(entry.meta)
      expect(String(entry.meta.title ?? '').length, entry.name).toBeGreaterThan(15)
      expect(String(entry.meta.description ?? '').length, entry.name).toBeGreaterThan(40)
      expect(String(entry.meta.alternates?.canonical ?? ''), entry.name).toContain(entry.canonicalSuffix)
      expect(entry.meta.openGraph, entry.name).toBeDefined()
      expect((entry.meta.twitter as { card?: string } | undefined)?.card, entry.name).toBe('summary_large_image')
      expect(serialized, entry.name).not.toMatch(/\bLoRA\b/i)
      expect(serialized, entry.name).not.toMatch(/\bTest mode\b/i)
      expect(serialized, entry.name).not.toMatch(/\bAgentLab\b/i)
      expect(serialized, entry.name).not.toMatch(/\bSecurity\b/)
    }
  })
})
