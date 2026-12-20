import { setMaxListeners } from 'node:events'
import { domainOfUrl } from '@/lib/source-evidence'

export type FreeChatImage = {
  url: string
  thumbnailUrl: string
  title: string
  sourceUrl: string
  domain: string
}

const IMAGE_SEARCH_TIMEOUT_MS = 3500
const OG_FALLBACK_TIMEOUT_MS = 2200
const IMAGE_VALIDATE_TIMEOUT_MS = 1400
const MIN_VALID_IMAGE_BYTES = 500
const MAX_RELATED_IMAGES = 8
const MAX_BING_CANDIDATES = 16

const BAD_IMAGE_RE =
  /\.(svg|ico|gif)(\?|$)|favicon|sprite|spacer|1x1|pixel|tracking|badge|avatar|emoji|icon[-_/]|logo[-_]?small/i

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

function decodeHtmlAttr(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

function isCleanImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!/^https:\/\//i.test(trimmed)) return false
  if (trimmed.length > 900) return false
  if (BAD_IMAGE_RE.test(trimmed)) return false
  return true
}

function isValidImageResponse(res: Response): boolean {
  if (!res.ok && res.status !== 206) return false
  const ct = (res.headers.get('content-type') || '').toLowerCase()
  if (!ct.startsWith('image/')) return false
  if (ct.includes('svg') || ct.includes('icon')) return false

  const cr = res.headers.get('content-range')
  if (cr) {
    const m = cr.match(/\/(\d+)$/)
    if (m && Number(m[1]) < MIN_VALID_IMAGE_BYTES) return false
    return true
  }
  const cl = res.headers.get('content-length')
  if (cl !== null) {
    const n = Number(cl)
    if (Number.isFinite(n) && n < MIN_VALID_IMAGE_BYTES) return false
  }
  return true
}

/**
 * Verify an external image/thumbnail URL actually loads as an image without a Referer
 * so 404s, hotlink-blocked CDNs, and HTML/pixel responses never reach the client.
 */
export async function validateImageUrl(url: string, signal?: AbortSignal): Promise<boolean> {
  if (!isCleanImageUrl(url)) return false
  if (signal?.aborted) return false

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), IMAGE_VALIDATE_TIMEOUT_MS)
  const onParentAbort = () => ctrl.abort()
  signal?.addEventListener('abort', onParentAbort, { once: true })

  const headers: Record<string, string> = {
    'User-Agent': BROWSER_UA,
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  }

  try {
    const headRes = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      headers,
      signal: ctrl.signal,
    })
    if (isValidImageResponse(headRes)) return true
    if (![400, 403, 405, 501].includes(headRes.status)) return false

    const getRes = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      headers: { ...headers, Range: 'bytes=0-1023' },
      signal: ctrl.signal,
    })
    void getRes.body?.cancel().catch(() => {})
    return isValidImageResponse(getRes)
  } catch {
    return false
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onParentAbort)
  }
}

/** Validate media candidates in parallel, preserving order and returning up to maxCount valid items. */
export async function filterValidMedia<T>(
  items: T[],
  getUrl: (item: T) => string,
  maxCount: number,
  signal?: AbortSignal,
): Promise<T[]> {
  if (items.length === 0 || maxCount <= 0 || signal?.aborted) return []
  const batchCtrl = new AbortController()
  try {
    setMaxListeners(Math.max(32, items.length + 8), batchCtrl.signal)
  } catch {}
  const onParentAbort = () => batchCtrl.abort()
  signal?.addEventListener('abort', onParentAbort, { once: true })
  try {
    const checks = await Promise.all(items.map((item) => validateImageUrl(getUrl(item), batchCtrl.signal)))
    const valid: T[] = []
    for (let i = 0; i < items.length && valid.length < maxCount; i++) {
      if (checks[i]) valid.push(items[i])
    }
    return valid
  } finally {
    signal?.removeEventListener('abort', onParentAbort)
  }
}

function sanitizeQueryForImages(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

async function fetchBingRelatedImages(query: string, signal?: AbortSignal): Promise<FreeChatImage[]> {
  const cleanQ = sanitizeQueryForImages(query)
  if (!cleanQ || cleanQ.length < 3) return []

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), IMAGE_SEARCH_TIMEOUT_MS)
  const onParentAbort = () => ctrl.abort()
  signal?.addEventListener('abort', onParentAbort, { once: true })

  try {
    const endpoint =
      'https://www.bing.com/images/async?q=' +
      encodeURIComponent(cleanQ) +
      '&first=1&count=18&mmasync=1&adlt=moderate&mkt=en-US&setlang=en-US&cc=US'
    const res = await fetch(endpoint, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: '_EDGE_S=mkt=en-us&ui=en-us; SRCHHPGUSR=CC=US',
      },
    })
    if (!res.ok) return []
    const html = await res.text()
    const candidates: FreeChatImage[] = []
    const seen = new Set<string>()

    const attrRe = /\bm="(\{&quot;[^"]+\})"/g
    let match: RegExpExecArray | null
    while ((match = attrRe.exec(html)) !== null) {
      if (candidates.length >= MAX_BING_CANDIDATES) break
      let parsed: Record<string, unknown>
      try {
        parsed = JSON.parse(decodeHtmlAttr(match[1]))
      } catch {
        continue
      }
      const murl = typeof parsed.murl === 'string' ? parsed.murl.trim() : ''
      const turl = typeof parsed.turl === 'string' ? parsed.turl.trim() : ''
      const purl = typeof parsed.purl === 'string' ? parsed.purl.trim() : ''
      const title = typeof parsed.t === 'string' ? decodeHtmlAttr(parsed.t).trim() : ''

      const thumb = isCleanImageUrl(turl) ? turl : isCleanImageUrl(murl) ? murl : ''
      const full = isCleanImageUrl(murl) ? murl : thumb
      if (!thumb || !full) continue

      const dedupeKey = full.split('?')[0].toLowerCase()
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)

      const sourceUrl = /^https?:\/\//i.test(purl) ? purl : full
      const domain = domainOfUrl(sourceUrl) || domainOfUrl(full) || 'web'
      candidates.push({
        url: full,
        thumbnailUrl: thumb,
        title: title || domain,
        sourceUrl,
        domain,
      })
    }
    return await filterValidMedia(candidates, (c) => c.thumbnailUrl, MAX_RELATED_IMAGES, signal)
  } catch {
    return []
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onParentAbort)
  }
}

async function extractOgImage(pageUrl: string, signal?: AbortSignal): Promise<FreeChatImage | null> {
  if (!/^https:\/\//i.test(pageUrl)) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), OG_FALLBACK_TIMEOUT_MS)
  const onParentAbort = () => ctrl.abort()
  signal?.addEventListener('abort', onParentAbort, { once: true })

  try {
    const res = await fetch(pageUrl, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html',
      },
    })
    if (!res.ok) return null
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('text/html')) return null
    const reader = res.body?.getReader()
    if (!reader) return null
    const decoder = new TextDecoder()
    let head = ''
    while (head.length < 40_000) {
      const { value, done } = await reader.read()
      if (done) break
      head += decoder.decode(value, { stream: true })
      if (head.includes('</head>')) break
    }
    void reader.cancel().catch(() => {})

    const ogMatch =
      head.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/i) ??
      head.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i)
    if (!ogMatch?.[1]) return null

    let resolved: string
    try {
      resolved = new URL(decodeHtmlAttr(ogMatch[1].trim()), pageUrl).toString()
    } catch {
      return null
    }
    if (!isCleanImageUrl(resolved)) return null
    const titleMatch = head.match(/<title[^>]*>([^<]{2,140})<\/title>/i)
    const domain = domainOfUrl(pageUrl) || 'web'
    return {
      url: resolved,
      thumbnailUrl: resolved,
      title: titleMatch?.[1] ? decodeHtmlAttr(titleMatch[1].trim()) : domain,
      sourceUrl: pageUrl,
      domain,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onParentAbort)
  }
}

export async function fetchRelatedImages(opts: {
  query: string
  fallbackSourceUrls?: string[]
  signal?: AbortSignal
}): Promise<FreeChatImage[]> {
  const fromSearch = await fetchBingRelatedImages(opts.query, opts.signal)
  if (fromSearch.length > 0) return fromSearch

  const urls = (opts.fallbackSourceUrls ?? []).slice(0, 6)
  if (urls.length === 0) return []
  const ogItems = await Promise.all(urls.map((u) => extractOgImage(u, opts.signal)))
  const seen = new Set<string>()
  const out: FreeChatImage[] = []
  for (const item of ogItems) {
    if (!item) continue
    const k = item.url.split('?')[0].toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(item)
  }
  return await filterValidMedia(out, (c) => c.thumbnailUrl, MAX_RELATED_IMAGES, opts.signal)
}
