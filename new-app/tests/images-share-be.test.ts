import { beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'

// In-memory stand-in for Postgres "images_shares" driven by the parameterized SQL the store issues.
type Row = Record<string, unknown>
const table = new Map<string, Row>()
let dbDown = false

function sqlText(strings: TemplateStringsArray) {
  return strings.join('?').replace(/\s+/g, ' ').trim()
}

const fakePrisma = {
  async $queryRaw(strings: TemplateStringsArray, ...values: unknown[]) {
    if (dbDown) throw new Error('db down')
    const sql = sqlText(strings)
    if (sql.startsWith('SELECT') && sql.includes('"dedupe_key" = ?')) {
      return [...table.values()].filter((r) => r.dedupe_key === values[0]).slice(0, 1)
    }
    if (sql.startsWith('INSERT INTO "images_shares"')) {
      const [id, dedupe, source, owner, prompt, styleId, styleLabel, width, height, ratio, transparent, mime, size, bytes] =
        values as [string, string, string | null, string | null, string, string | null, string, number, number, string, boolean, string, number, Buffer]
      if (table.has(id) || [...table.values()].some((r) => r.dedupe_key === dedupe)) return []
      const row: Row = {
        id, dedupe_key: dedupe, source_id: source, owner_user_id: owner, prompt, style_id: styleId, style_label: styleLabel,
        width, height, aspect_ratio: ratio, transparent, mime, byte_size: size, image_bytes: bytes, created_at: new Date(),
      }
      table.set(id, row)
      return [row]
    }
    if (sql.startsWith('SELECT') && sql.includes('"image_bytes"') && sql.includes('"id" = ?')) {
      const r = table.get(values[0] as string)
      return r ? [r] : []
    }
    if (sql.startsWith('SELECT') && sql.includes('"id" = ?')) {
      const r = table.get(values[0] as string)
      return r ? [r] : []
    }
    throw new Error(`unexpected SQL: ${sql}`)
  },
}

vi.mock('@/lib/server/db', () => ({ getPrisma: () => fakePrisma }))
let authUser: { id: string; isBypass?: boolean } | null = null
vi.mock('@/lib/server/auth/session', () => ({ getAuthenticatedUser: async () => authUser }))

import { NextRequest } from 'next/server'
import { POST, __resetShareRateLimitForTests } from '@/app/api/images/share/route'
import { GET as GET_META, HEAD as HEAD_META } from '@/app/api/images/share/[id]/route'
import { GET as GET_IMAGE, HEAD as HEAD_IMAGE } from '@/app/api/images/share/[id]/image/route'
import { generateMetadata } from '@/app/images/s/[id]/page'
import { isValidShareId, sameOriginStaticImagePath } from '@/lib/server/images/share-store'

async function pngDataUrl(w = 64, h = 48, alpha = false) {
  const buf = await sharp({
    create: { width: w, height: h, channels: 4, background: { r: 200, g: 40, b: 90, alpha: alpha ? 0 : 1 } },
  })
    .png()
    .toBuffer()
  return { buf, url: `data:image/png;base64,${buf.toString('base64')}` }
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('https://transovo.ai/api/images/share', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  table.clear()
  dbDown = false
  __resetShareRateLimitForTests()
  authUser = null
})

describe('POST /api/images/share', () => {
  it('creates a public permalink for a creation data URL (201) with the FE contract fields', async () => {
    const { url } = await pngDataUrl(640, 360)
    const res = await POST(
      post({ id: 'creation-1', imageUrl: url, prompt: 'A neon koi fish', styleId: 'transovo-3d-character', styleLabel: 'Transovo 3D Character', width: 640, height: 360, aspectRatio: '16:9', transparent: false }),
    )
    expect(res.status).toBe(201)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const json = await res.json()
    expect(isValidShareId(json.id)).toBe(true)
    expect(json.url).toBe(`https://transovo.ai/images/s/${json.id}`)
    expect(json.path).toBe(`/images/s/${json.id}`)
    expect(json.imageUrl).toBe(`https://transovo.ai/api/images/share/${json.id}/image`)
    expect(json).toMatchObject({ prompt: 'A neon koi fish', styleId: 'transovo-3d-character', width: 640, height: 360, aspectRatio: '16:9', mime: 'image/png', created: true })
    expect(json.remixPath).toContain('/images?prompt=A+neon+koi+fish')
    expect(json.ownerUserId).toBeUndefined()
    expect(table.size).toBe(1)
  })

  it('is idempotent: sharing the same image + prompt again returns the same id (200)', async () => {
    const { url } = await pngDataUrl()
    const body = { imageUrl: url, prompt: 'same', aspectRatio: '4:3' }
    const a = await (await POST(post(body))).json()
    const second = await POST(post(body))
    const b = await second.json()
    expect(second.status).toBe(200)
    expect(b.id).toBe(a.id)
    expect(b.created).toBe(false)
    expect(table.size).toBe(1)
  })

  it('shares a Showcase static asset by same-origin path', async () => {
    const res = await POST(post({ imageUrl: '/images/showcase/lora-die-cut-stickers.png', prompt: 'sticker sheet', transparent: true }))
    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json.transparent).toBe(true)
    expect(json.width).toBeGreaterThan(0)
  })

  it('infers aspect ratio from real pixels when the client sends an unknown ratio', async () => {
    const { url } = await pngDataUrl(300, 800)
    const json = await (await POST(post({ imageUrl: url, prompt: 'tall', aspectRatio: 'weird' }))).json()
    expect(json.aspectRatio).toBe('9:16')
  })

  it('drops unknown style ids instead of storing them', async () => {
    const { url } = await pngDataUrl()
    const json = await (await POST(post({ imageUrl: url, prompt: 'x', styleId: '../../etc' }))).json()
    expect(json.styleId).toBeNull()
    expect(json.remixPath).not.toContain('style=')
  })

  it.each([
    ['invalid JSON', '{nope', 400, 'invalid_body'],
    ['array body', '[]', 400, 'invalid_body'],
  ])('rejects %s', async (_n, body, status, code) => {
    const res = await POST(post(body))
    expect(res.status).toBe(status)
    expect((await res.json()).code).toBe(code)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('rejects a missing image', async () => {
    const res = await POST(post({ prompt: 'no image' }))
    expect(res.status).toBe(400)
    expect((await res.json()).code).toBe('missing_image')
  })

  it.each([
    ['remote URL (SSRF)', 'https://evil.example.com/images/a.png'],
    ['non-images path', '/favicon.ico'],
    ['traversal', '/images/../.env.png'],
    ['encoded traversal', '/images/%2e%2e/secret.png'],
    ['svg', '/images/showcase/x.svg'],
    ['blob URL', 'blob:https://transovo.ai/abc'],
    ['protocol-relative', '//evil.example.com/images/a.png'],
  ])('rejects %s', async (_n, imageUrl) => {
    const res = await POST(post({ imageUrl, prompt: 'x' }))
    expect(res.status).toBe(400)
    expect(table.size).toBe(0)
  })

  it('returns 400 when a same-origin static image does not exist', async () => {
    const res = await POST(post({ imageUrl: '/images/showcase/does-not-exist.png' }))
    expect(res.status).toBe(400)
    expect((await res.json()).code).toBe('image_not_found')
  })

  it('rejects non-image bytes and SVG data URLs', async () => {
    const junk = await POST(post({ imageUrl: `data:image/png;base64,${Buffer.from('not an image').toString('base64')}` }))
    expect(junk.status).toBe(415)
    const svg = await POST(post({ imageUrl: `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}` }))
    expect(svg.status).toBe(415)
  })

  it('rejects oversized images with 413', async () => {
    const big = Buffer.alloc(8 * 1024 * 1024 + 10, 1).toString('base64')
    const res = await POST(post({ imageUrl: `data:image/png;base64,${big}` }))
    expect(res.status).toBe(413)
  })

  it('returns a safe 503 when storage is unavailable', async () => {
    dbDown = true
    const { url } = await pngDataUrl()
    const res = await POST(post({ imageUrl: url, prompt: 'x' }))
    expect(res.status).toBe(503)
    const json = await res.json()
    expect(json.error).not.toMatch(/db down/)
  })

  it('rate limits a single visitor after 30 shares per minute', async () => {
    const { url } = await pngDataUrl()
    let last = 0
    for (let i = 0; i < 31; i++) last = (await POST(post({ imageUrl: url, prompt: `p${i}` }))).status
    expect(last).toBe(429)
  })
})

describe('GET /api/images/share/[id] and /image', () => {
  async function create() {
    const { url, buf } = await pngDataUrl(120, 90, true)
    const json = await (await POST(post({ imageUrl: url, prompt: 'glass icon', styleLabel: 'Glass', transparent: true }))).json()
    return { id: json.id as string, buf }
  }

  it('returns metadata without owner info', async () => {
    const { id } = await create()
    const res = await GET_META(new NextRequest(`https://transovo.ai/api/images/share/${id}`), ctx(id))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json).toMatchObject({ id, prompt: 'glass icon', styleLabel: 'Glass', transparent: true })
    expect(json.ownerUserId).toBeUndefined()
  })

  it('serves the exact stored bytes with immutable caching, ETag and 304 support', async () => {
    const { id, buf } = await create()
    const res = await GET_IMAGE(new NextRequest(`https://transovo.ai/api/images/share/${id}/image`), ctx(id))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toContain('immutable')
    expect(Buffer.from(await res.arrayBuffer()).equals(buf)).toBe(true)
    const etag = res.headers.get('etag')!
    const again = await GET_IMAGE(new NextRequest(`https://transovo.ai/api/images/share/${id}/image`, { headers: { 'if-none-match': etag } }), ctx(id))
    expect(again.status).toBe(304)
  })

  it('supports HEAD on metadata and image (the FE permalink probe)', async () => {
    const { id } = await create()
    expect((await HEAD_META(new NextRequest(`https://transovo.ai/api/images/share/${id}`, { method: 'HEAD' }), ctx(id))).status).toBe(200)
    const h = await HEAD_IMAGE(new NextRequest(`https://transovo.ai/api/images/share/${id}/image`, { method: 'HEAD' }), ctx(id))
    expect(h.status).toBe(200)
    expect(h.headers.get('content-type')).toBe('image/png')
  })

  it.each(['nope', 'short', '../../etc/passwd', 'abcdefghijklmnop', "abc' OR 1=1 --xyz"])(
    'returns 404 for missing or invalid id %s',
    async (id) => {
      await create()
      const exists = table.has(id)
      if (exists) return
      expect((await GET_META(new NextRequest('https://transovo.ai/x'), ctx(id))).status).toBe(404)
      expect((await GET_IMAGE(new NextRequest('https://transovo.ai/x'), ctx(id))).status).toBe(404)
    },
  )
})

describe('/images/s/[id] metadata', () => {
  it('emits OpenGraph + Twitter large-image tags pointing at the stored image', async () => {
    const { url } = await pngDataUrl(800, 600)
    const { id } = await (await POST(post({ imageUrl: url, prompt: 'Sunset over Kyoto rooftops', styleLabel: 'Cinematic' }))).json()
    const meta = await generateMetadata({ params: Promise.resolve({ id }) })
    expect(meta.title).toBe('Sunset over Kyoto rooftops')
    expect(meta.openGraph?.images).toEqual([
      expect.objectContaining({ url: `https://transovo.ai/api/images/share/${id}/image`, width: 800, height: 600 }),
    ])
    expect((meta.twitter as { card?: string }).card).toBe('summary_large_image')
    expect(meta.alternates?.canonical).toBe(`https://transovo.ai/images/s/${id}`)
  })

  it('marks missing shares noindex', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ id: 'zzzzzzzzzzzzzzzz' }) })
    expect(meta.title).toBe('Shared image not found')
  })
})

describe('helpers', () => {
  it('validates share ids as structured tokens', () => {
    expect(isValidShareId('abcDEF123_-abcDE')).toBe(true)
    expect(isValidShareId('abc')).toBe(false)
    expect(isValidShareId('abcDEF123_-abcD/')).toBe(false)
  })
  it('accepts only same-origin /images/ raster paths', () => {
    expect(sameOriginStaticImagePath('https://transovo.ai/images/showcase/a.webp?v=1')).toBe('/images/showcase/a.webp')
    expect(sameOriginStaticImagePath('https://evil.com/images/a.webp')).toBeNull()
  })
})

describe('auth bypass active (every anonymous visitor resolves to the bypass workspace-owner)', () => {
  function postFrom(ip: string, body: unknown) {
    return POST(
      new NextRequest('https://transovo.ai/api/images/share', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
        body: JSON.stringify(body),
      }),
    )
  }

  it('rate limits guests per client IP and stores owner_user_id = null', async () => {
    authUser = { id: 'workspace-owner', isBypass: true }
    const { url } = await pngDataUrl()
    const statuses: number[] = []
    for (let i = 0; i < 30; i++) statuses.push((await postFrom('203.0.113.41', { imageUrl: url, prompt: `bypass A ${i}` })).status)
    expect(statuses.every((s) => s === 201)).toBe(true)

    const blocked = await postFrom('203.0.113.41', { imageUrl: url, prompt: 'bypass A 31' })
    expect(blocked.status).toBe(429)
    expect((await blocked.json()).code).toBe('rate_limited')

    const other = await postFrom('203.0.113.42', { imageUrl: url, prompt: 'bypass B 1' })
    expect(other.status).toBe(201)

    expect(table.size).toBe(31)
    expect([...table.values()].every((r) => r.owner_user_id === null)).toBe(true)
  })

  it('still keys real signed-in users by user id and records their owner_user_id', async () => {
    authUser = { id: 'user-real-1' }
    const { url } = await pngDataUrl()
    expect((await postFrom('203.0.113.41', { imageUrl: url, prompt: 'real 1' })).status).toBe(201)
    expect([...table.values()][0].owner_user_id).toBe('user-real-1')
    for (let i = 0; i < 29; i++) await postFrom(`198.51.100.${i + 1}`, { imageUrl: url, prompt: `real ${i + 2}` })
    // Same real user from a different IP shares the user's bucket.
    expect((await postFrom('198.51.100.200', { imageUrl: url, prompt: 'real 31' })).status).toBe(429)
  })
})
