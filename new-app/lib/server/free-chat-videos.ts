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

const TRANSCRIPT_FETCH_TIMEOUT_MS = 8_500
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
  /** Which caption path served the transcript (diagnostics). */
  captionSource?: 'innertube_ios' | 'watch_page' | 'scrapingdog'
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

function decodeTranscriptEntitiesOnce(raw: string): string {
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
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' '
    })
}

function decodeTranscriptEntities(raw: string): string {
  const once = decodeTranscriptEntitiesOnce(raw)
  return once.includes('&') ? decodeTranscriptEntitiesOnce(once) : once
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
  if (segments.length === 0) {
    // srv3 format (ANDROID / some InnerTube clients): <p t="START_MS" d="DUR_MS">text<s t="..">word</s></p>
    const srv3 = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi
    while ((m = srv3.exec(xml)) !== null) {
      if (segments.length >= TRANSCRIPT_MAX_SEGMENTS) break
      const attrs = m[1] ?? ''
      const tMatch = attrs.match(/\bt="([^"]+)"/i)
      const dMatch = attrs.match(/\bd="([^"]+)"/i)
      const startMs = tMatch ? Number.parseFloat(tMatch[1]) : 0
      const durMs = dMatch ? Number.parseFloat(dMatch[1]) : 0
      const text = cleanSegmentText((m[2] ?? '').replace(/<[^>]+>/g, ''))
      if (!text) continue
      segments.push({
        startSec: Number.isFinite(startMs) && startMs >= 0 ? startMs / 1000 : 0,
        durationSec: Number.isFinite(durMs) && durMs >= 0 ? durMs / 1000 : 0,
        text,
      })
    }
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

type YoutubePlayerCaptionInfo = {
  title?: string
  channel?: string
  tracks: YoutubeCaptionTrack[]
  playable: boolean
}

/**
 * InnerTube iOS client context. YouTube's watch-page timedtext URLs now return HTTP 200 with an
 * empty body (bot/proof-of-origin gating), while caption baseUrls issued to the iOS client still
 * serve real JSON3/XML captions. iOS 19.29.1 is rejected with HTTP 400 "Precondition check failed"
 * (verified live Dec 20 2026), so the current iOS client version is used.
 */
const INNERTUBE_IOS_CLIENT_VERSION = '20.10.4'
const INNERTUBE_IOS_USER_AGENT = 'com.google.ios.youtube/' + INNERTUBE_IOS_CLIENT_VERSION + ' (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)'
const INNERTUBE_PLAYER_URL = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false'

function collectCaptionTracks(raw: unknown): YoutubeCaptionTrack[] {
  const tracks: YoutubeCaptionTrack[] = []
  if (!Array.isArray(raw)) return tracks
  for (const t of raw) {
    if (!t || typeof t !== 'object') continue
    const rec = t as { baseUrl?: unknown; languageCode?: unknown; kind?: unknown }
    if (typeof rec.baseUrl === 'string' && /^https:\/\//i.test(rec.baseUrl)) {
      tracks.push({
        baseUrl: rec.baseUrl,
        languageCode: typeof rec.languageCode === 'string' ? rec.languageCode : undefined,
        kind: typeof rec.kind === 'string' ? rec.kind : undefined,
      })
    }
  }
  return tracks
}

/** Extract title, channel and caption tracks from an InnerTube /youtubei/v1/player JSON response. */
export function extractYoutubeCaptionTracksFromPlayerResponse(payload: unknown): YoutubePlayerCaptionInfo {
  if (!payload || typeof payload !== 'object') return { tracks: [], playable: false }
  const data = payload as {
    playabilityStatus?: { status?: unknown }
    videoDetails?: { title?: unknown; author?: unknown }
    captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: unknown } }
  }
  const status = typeof data.playabilityStatus?.status === 'string' ? data.playabilityStatus.status : ''
  return {
    title: typeof data.videoDetails?.title === 'string' ? data.videoDetails.title.trim() || undefined : undefined,
    channel: typeof data.videoDetails?.author === 'string' ? data.videoDetails.author.trim() || undefined : undefined,
    tracks: collectCaptionTracks(data.captions?.playerCaptionsTracklistRenderer?.captionTracks),
    playable: status === 'OK' || status === '',
  }
}

/** Parse a timedtext body (JSON3, <text> XML, or srv3 <p> XML) into timestamped segments. */
export function parseYoutubeTimedTextBody(body: string): YoutubeTranscriptSegment[] {
  const trimmed = body.trim()
  if (!trimmed) return []
  if (trimmed.startsWith('{')) {
    try {
      return parseYoutubeJson3Transcript(JSON.parse(trimmed))
    } catch {
      return []
    }
  }
  if (trimmed.includes('<text') || trimmed.includes('<p')) return parseYoutubeXmlTranscript(trimmed)
  return []
}

async function fetchCaptionSegments(
  track: YoutubeCaptionTrack,
  signal: AbortSignal,
  headers: Record<string, string>,
): Promise<YoutubeTranscriptSegment[]> {
  const attempts: Array<string | null> = ['json3', null]
  for (const fmt of attempts) {
    if (signal.aborted) return []
    try {
      const u = new URL(track.baseUrl)
      if (fmt) u.searchParams.set('fmt', fmt)
      const res = await fetch(u.toString(), { method: 'GET', redirect: 'follow', signal, headers })
      if (!res.ok) continue
      const segments = parseYoutubeTimedTextBody(await res.text())
      if (segments.length > 0) return segments
    } catch {
      // try next format
    }
  }
  return []
}

async function loadCaptionsViaInnerTubeIos(
  videoId: string,
  signal: AbortSignal,
): Promise<YoutubePlayerCaptionInfo & { segments: YoutubeTranscriptSegment[] }> {
  const headers = { 'User-Agent': INNERTUBE_IOS_USER_AGENT, 'Accept-Language': 'en-US,en;q=0.9' }
  try {
    const res = await fetch(INNERTUBE_PLAYER_URL, {
      method: 'POST',
      signal,
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'IOS',
            clientVersion: INNERTUBE_IOS_CLIENT_VERSION,
            deviceMake: 'Apple',
            deviceModel: 'iPhone16,2',
            osName: 'iPhone',
            osVersion: '18.3.2.22D82',
            hl: 'en',
            gl: 'US',
          },
        },
        videoId,
        contentCheckOk: true,
        racyCheckOk: true,
      }),
    })
    if (!res.ok) return { tracks: [], playable: false, segments: [] }
    const info = extractYoutubeCaptionTracksFromPlayerResponse(await res.json())
    const chosen = pickBestCaptionTrack(info.tracks)
    const segments = chosen ? await fetchCaptionSegments(chosen, signal, headers) : []
    return { ...info, segments }
  } catch {
    return { tracks: [], playable: false, segments: [] }
  }
}

async function loadCaptionsViaWatchPage(
  videoId: string,
  signal: AbortSignal,
): Promise<YoutubePlayerCaptionInfo & { segments: YoutubeTranscriptSegment[] }> {
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
  }
  try {
    const pageRes = await fetch(buildYoutubeTimestampUrl(videoId) + '&hl=en', {
      method: 'GET',
      redirect: 'follow',
      signal,
      headers,
    })
    if (!pageRes.ok) return { tracks: [], playable: false, segments: [] }
    const info = extractYoutubeCaptionTracksFromHtml(await pageRes.text())
    const chosen = pickBestCaptionTrack(info.tracks)
    const segments = chosen ? await fetchCaptionSegments(chosen, signal, headers) : []
    return { ...info, playable: true, segments }
  } catch {
    return { tracks: [], playable: false, segments: [] }
  }
}

/**
 * Fetch timed YouTube transcript captions for a video ID or YouTube watch URL.
 * Primary: InnerTube /youtubei/v1/player with the iOS client context (caption URLs serve content).
 * Fallback: watch-page ytInitialPlayerResponse caption tracks (used only if InnerTube yields nothing).
 * Fail-safe: returns null when captions are unavailable, private, or the bounded timeout elapses.
 */
/** Free YouTube oEmbed metadata lookup (title + channel) — never bot-blocked on datacenter IPs. */
export async function fetchYoutubeOembedMeta(
  videoId: string,
  signal?: AbortSignal,
): Promise<{ title?: string; channel?: string }> {
  if (!RAW_YOUTUBE_ID_RE.test(videoId)) return {}
  try {
    const res = await fetch(
      'https://www.youtube.com/oembed?url=' +
        encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`) +
        '&format=json',
      { method: 'GET', signal, headers: { Accept: 'application/json' } },
    )
    if (!res.ok) return {}
    const data = (await res.json()) as { title?: unknown; author_name?: unknown }
    return {
      title: typeof data.title === 'string' ? data.title.trim() || undefined : undefined,
      channel: typeof data.author_name === 'string' ? data.author_name.trim() || undefined : undefined,
    }
  } catch {
    return {}
  }
}

/** Parse Scrapingdog /youtube/transcripts JSON payload into ordered timestamped segments. */
export function parseScrapingdogYoutubeTranscript(payload: unknown): YoutubeTranscriptSegment[] {
  if (!payload || typeof payload !== 'object') return []
  const rows = (payload as { transcripts?: unknown }).transcripts
  if (!Array.isArray(rows)) return []
  const segments: YoutubeTranscriptSegment[] = []
  for (const row of rows) {
    if (segments.length >= TRANSCRIPT_MAX_SEGMENTS) break
    if (!row || typeof row !== 'object') continue
    const rec = row as { text?: unknown; start?: unknown; duration?: unknown }
    if (typeof rec.text !== 'string') continue
    const text = cleanSegmentText(rec.text)
    if (!text) continue
    const startSec = typeof rec.start === 'number' && Number.isFinite(rec.start) ? Math.max(0, rec.start) : 0
    const durationSec = typeof rec.duration === 'number' && Number.isFinite(rec.duration) ? Math.max(0, rec.duration) : 0
    segments.push({ startSec, durationSec, text })
  }
  segments.sort((a, b) => a.startSec - b.startSec)
  return segments
}

/**
 * Backup caption path via Scrapingdog /youtube/transcripts (used ONLY when free InnerTube iOS
 * and watch-page fetches return 0 segments — e.g. YouTube LOGIN_REQUIRED on datacenter IPs).
 */
async function loadCaptionsViaScrapingdog(
  videoId: string,
  signal: AbortSignal,
): Promise<YoutubePlayerCaptionInfo & { segments: YoutubeTranscriptSegment[] }> {
  const apiKey = process.env.SCRAPINGDOG_API_KEY?.trim()
  if (!apiKey) return { tracks: [], playable: false, segments: [] }
  try {
    const [trRes, meta] = await Promise.all([
      fetch(
        `https://api.scrapingdog.com/youtube/transcripts?v=${encodeURIComponent(videoId)}&api_key=${encodeURIComponent(apiKey)}`,
        { method: 'GET', signal, headers: { Accept: 'application/json' } },
      ),
      fetchYoutubeOembedMeta(videoId, signal),
    ])
    if (!trRes.ok) return { ...meta, tracks: [], playable: false, segments: [] }
    const segments = parseScrapingdogYoutubeTranscript(await trRes.json())
    return { ...meta, tracks: [], playable: segments.length > 0, segments }
  } catch {
    return { tracks: [], playable: false, segments: [] }
  }
}

/**
 * Free YouTube search via youtube.com/results?search_query=... (no paid API, works from VPS 4).
 * Returns up to maxResults non-Shorts 11-char video IDs in relevance order.
 */
export async function searchYoutubeVideoIds(
  query: string,
  maxResults = 3,
  signal?: AbortSignal,
): Promise<string[]> {
  const q = sanitizeQuery(query)
  if (!q || q.length < 3) return []
  const ctrl = new AbortController()
  const onAbort = () => ctrl.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  const timer = setTimeout(() => ctrl.abort(), 3_500)
  try {
    const res = await fetch(
      'https://www.youtube.com/results?search_query=' + encodeURIComponent(q),
      {
        method: 'GET',
        signal: ctrl.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
    )
    if (!res.ok) return []
    const html = await res.text()
    const ids: string[] = []
    const seen = new Set<string>()
    const re = /"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"/g
    let m: RegExpExecArray | null
    while ((m = re.exec(html)) !== null) {
      const id = m[1]
      if (!seen.has(id)) {
        seen.add(id)
        ids.push(id)
        if (ids.length >= maxResults) break
      }
    }
    return ids
  } catch {
    return []
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

/**
 * Format a timed YouTube transcript into compact [MM:SS] verbatim lines for LLM prompt grounding.
 * Samples evenly across the full video timeline when a long keynote exceeds maxChars so the
 * model sees key segments from beginning, middle, and end with exact timestamps.
 */
export function formatYoutubeTranscriptForPrompt(
  tr: YoutubeTranscriptData,
  maxChars = 10_000,
): string {
  if (!tr.segments.length) return ''
  // Group adjacent short cues (~25-35s windows) into readable verbatim lines
  const lines: string[] = []
  let curStart = tr.segments[0].startSec
  let curParts: string[] = []
  const flush = () => {
    const joined = curParts.join(' ').replace(/\s+/g, ' ').trim()
    if (joined) {
      lines.push(`[${formatYoutubeTimestampLabel(Math.floor(curStart))}] ${joined}`)
    }
    curParts = []
  }
  for (const seg of tr.segments) {
    if (curParts.length > 0 && (seg.startSec - curStart >= 25 || curParts.join(' ').length >= 260)) {
      flush()
      curStart = seg.startSec
    }
    if (curParts.length === 0) curStart = seg.startSec
    curParts.push(seg.text)
  }
  flush()

  const full = lines.join('\n')
  if (full.length <= maxChars) return full

  // Evenly sample lines across the full timeline so intro, middle, and ending are all covered
  const avgLineLen = Math.max(40, Math.ceil(full.length / Math.max(1, lines.length)))
  const targetLines = Math.max(12, Math.floor(maxChars / avgLineLen))
  const step = Math.max(1, lines.length / targetLines)
  const sampled: string[] = []
  let total = 0
  for (let i = 0; i < lines.length; i += step) {
    const line = lines[Math.min(lines.length - 1, Math.floor(i))]
    if (total + line.length + 1 > maxChars && sampled.length > 0) break
    sampled.push(line)
    total += line.length + 1
  }
  return sampled.join('\n')
}

/**
 * Fetch timed YouTube transcript captions for a video ID or YouTube watch URL.
 * Primary: InnerTube /youtubei/v1/player with the iOS client context (free).
 * Fallback 1: watch-page ytInitialPlayerResponse caption tracks (free).
 * Fallback 2: Scrapingdog /youtube/transcripts (when datacenter IP hits LOGIN_REQUIRED).
 * Fail-safe: returns null when captions are unavailable, private, or the bounded timeout elapses.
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

  try {
    let loaded = await loadCaptionsViaInnerTubeIos(videoId, ctrl.signal)
    let source: 'innertube_ios' | 'watch_page' | 'scrapingdog' = 'innertube_ios'
    if (loaded.segments.length === 0 && !ctrl.signal.aborted) {
      const fallback = await loadCaptionsViaWatchPage(videoId, ctrl.signal)
      if (fallback.segments.length > 0 || !loaded.title) {
        loaded = {
          ...fallback,
          title: loaded.title ?? fallback.title,
          channel: loaded.channel ?? fallback.channel,
        }
        source = 'watch_page'
      }
    }
    if (loaded.segments.length === 0 && !ctrl.signal.aborted) {
      const sd = await loadCaptionsViaScrapingdog(videoId, ctrl.signal)
      if (sd.segments.length > 0) {
        loaded = {
          ...sd,
          title: loaded.title ?? sd.title,
          channel: loaded.channel ?? sd.channel,
        }
        source = 'scrapingdog'
      }
    }
    if (loaded.segments.length === 0) return null
    const { plainText } = buildYoutubeTranscriptPlainText(loaded.segments)
    if (!plainText) return null

    if (!loaded.title && !ctrl.signal.aborted) {
      const meta = await fetchYoutubeOembedMeta(videoId, ctrl.signal)
      if (meta.title) loaded.title = meta.title
      if (meta.channel && !loaded.channel) loaded.channel = meta.channel
    }

    return {
      videoId,
      title: loaded.title || 'YouTube video',
      channel: loaded.channel,
      thumbnailUrl: youtubeThumbnailUrl(videoId),
      watchUrl: buildYoutubeTimestampUrl(videoId),
      segments: loaded.segments,
      plainText,
      captionSource: source,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    opts?.signal?.removeEventListener('abort', onAbort)
  }
}
