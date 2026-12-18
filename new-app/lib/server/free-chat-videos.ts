import type { FreeChatVideo } from '@/lib/free-chat-types'
import { domainOfUrl } from '@/lib/source-evidence'

const MAX_RELATED_VIDEOS = 4
const VIDEO_SEARCH_TIMEOUT_MS = 3200

function decodeHtml(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

export async function fetchRelatedVideos(opts: {
  query: string
  signal?: AbortSignal
}): Promise<FreeChatVideo[]> {
  const q = opts.query.trim()
  if (!q) return []

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), VIDEO_SEARCH_TIMEOUT_MS)
  const onAbort = () => ctrl.abort()
  opts.signal?.addEventListener('abort', onAbort, { once: true })

  try {
    const url = `https://www.bing.com/videos/search?q=${encodeURIComponent(q)}&qft=+filterui:msite-youtube.com&FORM=HDRSC4`
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      cache: 'no-store',
    })
    if (!res.ok) return []
    const html = await res.text()
    const results: FreeChatVideo[] = []
    const seen = new Set<string>()

    // Bing video cards embed JSON metadata in vrhm="{&quot;...&quot;}"
    const vrhmRe = /vrhm="(\{&quot;[^"]+\})"/g
    let m: RegExpExecArray | null
    while ((m = vrhmRe.exec(html)) !== null) {
      if (results.length >= MAX_RELATED_VIDEOS) break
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
      if (!/^https?:\/\//i.test(watchUrl)) continue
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
      results.push({
        title,
        url: watchUrl,
        thumbnailUrl: thumb,
        domain: domainOfUrl(watchUrl) || 'youtube.com',
        channel: channel || undefined,
        duration: duration || undefined,
      })
    }

    return results
  } catch {
    return []
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onAbort)
  }
}
