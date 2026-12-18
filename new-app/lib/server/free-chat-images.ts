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
const MAX_RELATED_IMAGES = 8

const BAD_IMAGE_RE =
  /\.(svg|ico|gif)(\?|$)|favicon|sprite|spacer|1x1|pixel|tracking|badge|avatar|emoji|icon[-_/]|logo[-_]?small/i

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
      '&first=1&count=14&mmasync=1&adlt=moderate'
    const res = await fetch(endpoint, {
      signal: ctrl.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    })
    if (!res.ok) return []
    const html = await res.text()
    const results: FreeChatImage[] = []
    const seen = new Set<string>()

    const attrRe = /\bm="(\{&quot;[^"]+\})"/g
    let match: RegExpExecArray | null
    while ((match = attrRe.exec(html)) !== null) {
      if (results.length >= MAX_RELATED_IMAGES) break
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
      results.push({
        url: full,
        thumbnailUrl: thumb,
        title: title || domain,
        sourceUrl,
        domain,
      })
    }
    return results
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
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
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

  const urls = (opts.fallbackSourceUrls ?? []).slice(0, 4)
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
  return out.slice(0, MAX_RELATED_IMAGES)
}
