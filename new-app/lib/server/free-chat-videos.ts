import {
  buildYoutubeTimestampUrl,
  domainOfUrl,
  extractYoutubeVideoId,
  formatYoutubeTimestampLabel,
  youtubeThumbnailUrl,
} from '@/lib/source-evidence'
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


// ---------------------------------------------------------------------------
// UX-005: YouTube Timed Transcript Extraction & Verbatim Timestamp Matching
// ---------------------------------------------------------------------------

const TRANSCRIPT_FETCH_TIMEOUT_MS = 3_500
const TRANSCRIPT_MAX_SEGMENTS = 2_000
const TRANSCRIPT_MAX_PLAIN_CHARS = 60_000
const RAW_YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/

export type YoutubeTranscriptSegment = {
  startSec: number
  durationSec: number
  text: string
}

export type YoutubeTranscriptData = {
  videoId: string
  title: string
  channel?: string
  thumbnailUrl: string
  watchUrl: string
  segments: YoutubeTranscriptSegment[]
  /** Verbatim joined transcript text for Strict Citation Rule verification. */
  plainText: string
}

export type YoutubeCaptionTrack = {
  baseUrl: string
  languageCode?: string
  kind?: string
}

export type YoutubeTranscriptSpan = {
  start: number
  end: number
  startSec: number
  durationSec: number
  text: string
}

function decodeTranscriptEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' '
    })
    .replace(/&#(d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' '
    })
}

function cleanSegmentText(raw: string): string {
  return decodeTranscriptEntities(raw)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Extract a balanced JSON object starting at the first '{' at or after startIdx. */
function extractBalancedJsonObject(source: string, startIdx: number): string | null {
  const openIdx = source.indexOf('{', startIdx)
  if (openIdx < 0) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = openIdx; i < source.length; i++) {
    const ch = source[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
    } else if (ch === '{') {
      depth++
    } else if (ch === '}') {
      depth--
      if (depth === 0) return source.slice(openIdx, i + 1)
    }
  }
  return null
}

/**
 * Parse title, channel, and captionTracks from YouTube watch-page HTML (ytInitialPlayerResponse).
 */
export function extractYoutubeCaptionTracksFromHtml(html: string): {
  title?: string
  channel?: string
  tracks: YoutubeCaptionTrack[]
} {
  if (!html) return { tracks: [] }
  const markers = ['var ytInitialPlayerResponse =', 'ytInitialPlayerResponse =']
  let jsonStr: string | null = null
  for (const marker of markers) {
    const idx = html.indexOf(marker)
    if (idx >= 0) {
      jsonStr = extractBalancedJsonObject(html, idx + marker.length)
      if (jsonStr) break
    }
  }
  if (!jsonStr) return { tracks: [] }

  try {
    const data = JSON.parse(jsonStr) as {
      videoDetails?: { title?: string; author?: string }
      captions?: {
        playerCaptionsTracklistRenderer?: {
          captionTracks?: Array<{ baseUrl?: string; languageCode?: string; kind?: string }>
        }
      }
    }
    const rawTracks = data.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
    const tracks: YoutubeCaptionTrack[] = []
    for (const t of rawTracks) {
      if (typeof t?.baseUrl === 'string' && /^https:\/\//i.test(t.baseUrl)) {
        tracks.push({
          baseUrl: t.baseUrl,
          languageCode: typeof t.languageCode === 'string' ? t.languageCode : undefined,
          kind: typeof t.kind === 'string' ? t.kind : undefined,
        })
      }
    }
    return {
      title: typeof data.videoDetails?.title === 'string' ? data.videoDetails.title.trim() || undefined : undefined,
      channel: typeof data.videoDetails?.author === 'string' ? data.videoDetails.author.trim() || undefined : undefined,
      tracks,
    }
  } catch {
    return { tracks: [] }
  }
}

/** Prefer manual English track > auto-generated English > manual non-English > first track. */
export function pickBestCaptionTrack(tracks: YoutubeCaptionTrack[]): YoutubeCaptionTrack | null {
  if (!tracks.length) return null
  const isEn = (t: YoutubeCaptionTrack) => (t.languageCode ?? '').toLowerCase().startsWith('en')
  const isManual = (t: YoutubeCaptionTrack) => t.kind !== 'asr'
  return (
    tracks.find((t) => isEn(t) && isManual(t)) ??
    tracks.find((t) => isEn(t)) ??
    tracks.find((t) => isManual(t)) ??
    tracks[0]
  )
}

/** Parse YouTube timedtext JSON3 format (&fmt=json3) into ordered timestamped segments. */
export function parseYoutubeJson3Transcript(payload: unknown): YoutubeTranscriptSegment[] {
  if (!payload || typeof payload !== 'object') return []
  const events = (payload as { events?: unknown }).events
  if (!Array.isArray(events)) return []
  const segments: YoutubeTranscriptSegment[] = []
  for (const ev of events) {
    if (segments.length >= TRANSCRIPT_MAX_SEGMENTS) break
    if (!ev || typeof ev !== 'object') continue
    const rec = ev as { tStartMs?: unknown; dDurationMs?: unknown; segs?: unknown }
    if (!Array.isArray(rec.segs)) continue
    const startMs = typeof rec.tStartMs === 'number' && Number.isFinite(rec.tStartMs) ? Math.max(0, rec.tStartMs) : 0
    const durMs = typeof rec.dDurationMs === 'number' && Number.isFinite(rec.dDurationMs) ? Math.max(0, rec.dDurationMs) : 0
    const rawText = rec.segs
      .map((s) => (s && typeof s === 'object' && typeof (s as { utf8?: unknown }).utf8 === 'string' ? (s as { utf8: string }).utf8 : ''))
      .join('')
    const text = cleanSegmentText(rawText)
    if (!text) continue
    segments.push({
      startSec: startMs / 1000,
      durationSec: durMs / 1000,
      text,
    })
  }
  segments.sort((a, b) => a.startSec - b.startSec)
  return segments
}

/** Parse YouTube timedtext XML format (<text start="..." dur="...">...</text>) into ordered segments. */
export function parseYoutubeXmlTranscript(xml: string): YoutubeTranscriptSegment[] {
  if (!xml) return []
  const segments: YoutubeTranscriptSegment[] = []
  const re = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(xml)) !== null) {
    if (segments.length >= TRANSCRIPT_MAX_SEGMENTS) break
    const attrs = m[1] ?? ''
    const startMatch = attrs.match(/\bstart="([^"]+)"/i)
    const durMatch = attrs.match(/\bdur="([^"]+)"/i)
    const startSec = startMatch ? Number.parseFloat(startMatch[1]) : 0
    const durationSec = durMatch ? Number.parseFloat(durMatch[1]) : 0
    const text = cleanSegmentText(m[2] ?? '')
    if (!text) continue
    segments.push({
      startSec: Number.isFinite(startSec) && startSec >= 0 ? startSec : 0,
      durationSec: Number.isFinite(durationSec) && durationSec >= 0 ? durationSec : 0,
      text,
    })
  }
  segments.sort((a, b) => a.startSec - b.startSec)
  return segments
}

/**
 * Join timestamped transcript segments into verbatim plain text while tracking
 * exact character offsets back to each segment's startSec.
 */
export function buildYoutubeTranscriptPlainText(segments: YoutubeTranscriptSegment[]): {
  plainText: string
  spans: YoutubeTranscriptSpan[]
} {
  const spans: YoutubeTranscriptSpan[] = []
  const pieces: string[] = []
  let offset = 0
  for (const seg of segments) {
    const cleaned = cleanSegmentText(seg.text)
    if (!cleaned) continue
    const sepLen = pieces.length > 0 ? 1 : 0
    if (offset + sepLen + cleaned.length > TRANSCRIPT_MAX_PLAIN_CHARS) break
    const start = offset + sepLen
    const end = start + cleaned.length
    pieces.push(cleaned)
    spans.push({
      start,
      end,
      startSec: Math.max(0, seg.startSec),
      durationSec: Math.max(0, seg.durationSec),
      text: cleaned,
    })
    offset = end
  }
  return { plainText: pieces.join(' '), spans }
}

/**
 * Map a verified verbatim quote back to the exact YouTube transcript segment timestamp.
 * Returns null if the quote does not appear in the transcript segments.
 */
export function matchQuoteToYoutubeTimestamp(
  quote: string,
  segments: YoutubeTranscriptSegment[],
): { startSec: number; timestampLabel: string; segmentText: string } | null {
  const needle = cleanSegmentText(quote)
  if (!needle || !segments.length) return null
  const { plainText, spans } = buildYoutubeTranscriptPlainText(segments)
  if (!plainText || !spans.length) return null

  let hitIdx = plainText.indexOf(needle)
  if (hitIdx < 0) {
    hitIdx = plainText.toLowerCase().indexOf(needle.toLowerCase())
  }
  if (hitIdx < 0) {
    // Normalized alphanumeric + single-space fallback preserving exact index map back to plainText
    const normChars: string[] = []
    const origIdx: number[] = []
    let prevSpace = true
    for (let i = 0; i < plainText.length; i++) {
      const ch = plainText[i].toLowerCase()
      const isAlnum = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')
      if (isAlnum) {
        normChars.push(ch)
        origIdx.push(i)
        prevSpace = false
      } else if (!prevSpace) {
        normChars.push(' ')
        origIdx.push(i)
        prevSpace = true
      }
    }
    const normHaystack = normChars.join('').trimEnd()
    const normNeedle = needle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
    if (normNeedle.length >= 8) {
      const normHit = normHaystack.indexOf(normNeedle)
      if (normHit >= 0 && normHit < origIdx.length) {
        hitIdx = origIdx[normHit]
      }
    }
  }
  if (hitIdx < 0) return null

  let matched = spans[0]
  for (const span of spans) {
    if (hitIdx >= span.start && hitIdx <= span.end) {
      matched = span
      break
    }
    if (span.start <= hitIdx) {
      matched = span
    } else {
      break
    }
  }
  const startSec = Math.max(0, Math.floor(matched.startSec))
  return {
    startSec,
    timestampLabel: formatYoutubeTimestampLabel(startSec),
    segmentText: matched.text,
  }
}

/**
 * Fetch timed YouTube transcript captions for a video ID or YouTube watch URL.
 * Fail-safe: returns null when captions are unavailable, private, or timeout elapses.
 */
export async function fetchYoutubeTranscript(
  videoIdOrUrl: string,
  opts?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<YoutubeTranscriptData | null> {
  const raw = (videoIdOrUrl ?? '').trim()
  const videoId = RAW_YOUTUBE_ID_RE.test(raw) ? raw : extractYoutubeVideoId(raw)
  if (!videoId) return null

  const ctrl = new AbortController()
  const onAbort = () => ctrl.abort()
  opts?.signal?.addEventListener('abort', onAbort, { once: true })
  const timer = setTimeout(() => ctrl.abort(), opts?.timeoutMs ?? TRANSCRIPT_FETCH_TIMEOUT_MS)

  const headers = {
    'User-Agent':
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
  }

  try {
    const watchUrl = buildYoutubeTimestampUrl(videoId)
    const pageRes = await fetch(`${watchUrl}&hl=en`, {
      method: 'GET',
      redirect: 'follow',
      signal: ctrl.signal,
      headers,
    })
    if (!pageRes.ok) return null
    const html = await pageRes.text()
    const { title, channel, tracks } = extractYoutubeCaptionTracksFromHtml(html)
    const chosen = pickBestCaptionTrack(tracks)
    if (!chosen) return null

    let segments: YoutubeTranscriptSegment[] = []
    try {
      const jsonUrl = new URL(chosen.baseUrl)
      jsonUrl.searchParams.set('fmt', 'json3')
      const trRes = await fetch(jsonUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: ctrl.signal,
        headers,
      })
      if (trRes.ok) {
        const body = await trRes.text()
        if (body.trim().startsWith('{')) {
          segments = parseYoutubeJson3Transcript(JSON.parse(body))
        } else if (body.includes('<text')) {
          segments = parseYoutubeXmlTranscript(body)
        }
      }
    } catch {
      // Fallback to raw caption track URL (XML) below
    }

    if (segments.length === 0) {
      const xmlRes = await fetch(chosen.baseUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: ctrl.signal,
        headers,
      })
      if (xmlRes.ok) {
        segments = parseYoutubeXmlTranscript(await xmlRes.text())
      }
    }

    if (segments.length === 0) return null
    const { plainText } = buildYoutubeTranscriptPlainText(segments)
    if (!plainText) return null

    return {
      videoId,
      title: title || 'YouTube video',
      channel,
      thumbnailUrl: youtubeThumbnailUrl(videoId),
      watchUrl,
      segments,
      plainText,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    opts?.signal?.removeEventListener('abort', onAbort)
  }
}
