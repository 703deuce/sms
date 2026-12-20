import { domainOfUrl } from '@/lib/source-evidence'
import type { FreeChatVideo } from '@/lib/free-chat-types'
import { filterValidMedia } from '@/lib/server/free-chat-images'

const VIDEO_SEARCH_TIMEOUT_MS = 3200
const MAX_RELATED_VIDEOS = 4
const MAX_VIDEO_CANDIDATES = 8

function decodeHtml(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

function sanitizeQuery(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

/**
 * Fetch up to 4 related videos (primarily YouTube) for the Research rail,
 * validating every thumbnail URL before returning so zero broken thumbnails reach the client.
 */

const VIDEO_STOPWORDS = new Set([
  'about', 'after', 'before', 'being', 'between', 'could', 'does', 'doing', 'every',
  'first', 'from', 'have', 'into', 'just', 'like', 'make', 'making', 'more', 'most', 'much',
  'need', 'only', 'other', 'over', 'right', 'should', 'some', 'such', 'than', 'that',
  'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'under', 'very',
  'want', 'what', 'when', 'where', 'which', 'while', 'will', 'with', 'would', 'your',
  'best', 'good', 'worth', 'actually', 'really', 'compare', 'comparison', 'versus',
  'time', 'days', 'trip', 'year', 'guide', 'tips', 'review', 'reviews', '2025', '2026', '2027',
  'stay', 'visit', 'using', 'take', 'taking', 'cost', 'price', 'money', 'funny', 'comedy', 'shorts',
])

const NON_LATIN_SCRIPT_RE = /[\u0400-\u052F\u0600-\u06FF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/

/**
 * Structural video relevance filter:
 * - Drops YouTube Shorts (/shorts/ URLs or #shorts tag)
 * - Drops non-Latin-script titles when the user query is Latin-script
 * - Requires >=2 distinct non-stopword query tokens when the query has >=2 distinctive tokens
 */
export function videoMatchesQuery(query: string, title: string, channel?: string, url?: string): boolean {
  if (url && url.toLowerCase().includes('/shorts/')) return false
  const hayRaw = `${title} ${channel ?? ''}`
  if (/#shorts\b/i.test(hayRaw)) return false
  const queryIsLatin = !NON_LATIN_SCRIPT_RE.test(query)
  if (queryIsLatin && NON_LATIN_SCRIPT_RE.test(title)) return false

  const qTokens = [
    ...new Set(
      query
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4 && !VIDEO_STOPWORDS.has(w)),
    ),
  ]
  if (qTokens.length === 0) return true
  const hayWords = new Set(hayRaw.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))
  const hayLower = hayRaw.toLowerCase()
  let hits = 0
  for (const tok of qTokens) {
    if (hayWords.has(tok) || (tok.length >= 5 && hayLower.includes(tok))) hits += 1
  }
  const required = qTokens.length >= 2 ? 2 : 1
  return hits >= required
}

export async function fetchRelatedVideos(opts: {
  query: string
  signal?: AbortSignal
}): Promise<FreeChatVideo[]> {
  const q = sanitizeQuery(opts.query)
  if (!q || q.length < 3) return []

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), VIDEO_SEARCH_TIMEOUT_MS)
  const onAbort = () => ctrl.abort()
  opts.signal?.addEventListener('abort', onAbort, { once: true })

  try {
    const endpoint =
      'https://www.bing.com/videos/asyncv2?q=' +
      encodeURIComponent(q + ' site:youtube.com') +
      '&async=content&first=1&count=12&adlt=moderate&mkt=en-US&setlang=en-US&cc=US'
    const res = await fetch(endpoint, {
      signal: ctrl.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: '_EDGE_S=mkt=en-us&ui=en-us; SRCHHPGUSR=CC=US',
      },
    })
    if (!res.ok) return []
    const html = await res.text()
    const candidates: FreeChatVideo[] = []
    const seen = new Set<string>()

    // Bing video cards embed JSON metadata in vrhm="{&quot;...&quot;}"
    const vrhmRe = /vrhm="(\{&quot;[^"]+\})"/g
    let m: RegExpExecArray | null
    while ((m = vrhmRe.exec(html)) !== null) {
      if (candidates.length >= MAX_VIDEO_CANDIDATES) break
      let parsed: Record<string, unknown>
      try {
        parsed = JSON.parse(decodeHtml(m[1]))
      } catch {
        continue
      }
      const watchUrl =
        (typeof parsed.murl === 'string' && parsed.murl.trim()) ||
        (typeof parsed.purl === 'string' && parsed.purl.trim()) ||
        ''
      if (!/^https?:\/\//i.test(watchUrl) || watchUrl.toLowerCase().includes('/shorts/')) continue
      const dedupeKey = watchUrl.toLowerCase()
      if (seen.has(dedupeKey)) continue

      let thumb = typeof parsed.turl === 'string' ? parsed.turl.trim() : ''
      // Derive crisp YouTube thumbnail if video ID is present
      const ytMatch = watchUrl.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/)
      if (ytMatch) {
        thumb = `https://i.ytimg.com/vi/${ytMatch[1]}/hqdefault.jpg`
      }
      if (!/^https:\/\//i.test(thumb)) continue

      seen.add(dedupeKey)
      const title =
        (typeof parsed.vt === 'string' && decodeHtml(parsed.vt).trim()) ||
        (typeof parsed.t === 'string' && decodeHtml(parsed.t).trim()) ||
        'Related video'
      const duration = typeof parsed.du === 'string' ? parsed.du.trim() : undefined
      const channel = typeof parsed.p === 'string' ? decodeHtml(parsed.p).trim() : undefined
      if (!videoMatchesQuery(q, title, channel, watchUrl)) continue
      candidates.push({
        title,
        url: watchUrl,
        thumbnailUrl: thumb,
        domain: domainOfUrl(watchUrl) || 'youtube.com',
        channel: channel || undefined,
        duration: duration || undefined,
      })
    }

    return await filterValidMedia(candidates, (v) => v.thumbnailUrl, MAX_RELATED_VIDEOS, opts.signal)
  } catch {
    return []
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onAbort)
  }
}
