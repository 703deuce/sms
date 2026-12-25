/**
 * Shared Source Evidence types & pure matching utilities for both Free Chat (/chat)
 * and Regular Agent (/app). Safe for server and client bundles (zero Node-only imports).
 *
 * fix2 (Dec 18 2026): strict per-URL passage isolation, clean markdown stripping,
 * claim = the sentence right before each inline citation, and a strict highlight gate:
 * a yellow highlight / #:~:text= jump is only produced when the citing claim's key facts
 * (percentages, money, years/dates, numbers) actually appear in THAT URL's own text.
 */

export type SourceEvidenceItem = {
  title: string
  url: string
  domain: string
  /** Verbatim surrounding context (1 sentence before + matched sentence + 1 sentence after), or a neutral page preview. */
  excerpt?: string
  /** Exact verbatim matched sentence inside excerpt to highlight visually. Only set on a verified match. */
  highlight?: string
  /** Browser Text Fragment URL (url#:~:text=...) — only when highlight is a verified match. */
  fragmentUrl?: string
  /** true when highlight is a verified match for the citing claim. */
  verified?: boolean
  /** Per citing-sentence evidence (keyed by claimKey) for inline citations. */
  claims?: Record<string, ClaimEvidence>
  /** Optional YouTube transcript citation metadata (UX-005 additive contract). */
  sourceType?: 'web' | 'youtube_transcript'
  videoId?: string
  channel?: string
  timestampSec?: number
  timestampLabel?: string
  thumbnailUrl?: string
}

export type YouTubeCitationMetadata = {
  sourceType?: 'web' | 'youtube_transcript'
  videoId?: string
  channel?: string
  timestampSec?: number
  timestampLabel?: string
  thumbnailUrl?: string
}

export type ClaimEvidence = {
  excerpt?: string
  highlight?: string
  fragmentUrl?: string
  verified: boolean
  /** Optional deep-link URL override (e.g. YouTube ?v=<id>&t=<sec>s for this specific citation). */
  url?: string
} & YouTubeCitationMetadata

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/

/** Structural YouTube video ID extractor using URL parsing (no free-text regex). */
export function extractYoutubeVideoId(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  try {
    const u = new URL(rawUrl.trim())
    const host = u.hostname.toLowerCase().replace(/^www\./, '')
    if (host === 'youtu.be') {
      const seg = u.pathname.split('/').filter(Boolean)[0] ?? ''
      return YOUTUBE_ID_RE.test(seg) ? seg : null
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v')?.trim() ?? ''
      if (YOUTUBE_ID_RE.test(v)) return v
      const parts = u.pathname.split('/').filter(Boolean)
      if ((parts[0] === 'embed' || parts[0] === 'live' || parts[0] === 'v') && parts[1] && YOUTUBE_ID_RE.test(parts[1])) {
        return parts[1]
      }
    }
    return null
  } catch {
    return null
  }
}

/** Pure arithmetic MM:SS or H:MM:SS timestamp formatter for YouTube deep links. */
export function formatYoutubeTimestampLabel(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const ss = secs < 10 ? `0${secs}` : `${secs}`
  const mm = mins < 10 ? `0${mins}` : `${mins}`
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`
}

/** Canonical YouTube watch URL with optional &t=<sec>s timestamp deep-link. */
export function buildYoutubeTimestampUrl(videoId: string, timestampSec?: number): string {
  const baseUrl = `https://www.youtube.com/watch?v=${videoId}`
  if (typeof timestampSec === 'number' && Number.isFinite(timestampSec) && timestampSec >= 0) {
    return `${baseUrl}&t=${Math.floor(timestampSec)}s`
  }
  return baseUrl
}

/** Standard high-quality YouTube thumbnail URL for a video ID. */
export function youtubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
}

function pickYoutubeMeta(
  primary?: YouTubeCitationMetadata,
  fallback?: YouTubeCitationMetadata,
): YouTubeCitationMetadata {
  const out: YouTubeCitationMetadata = {}
  const sourceType = primary?.sourceType ?? fallback?.sourceType
  const videoId = primary?.videoId || fallback?.videoId
  const channel = primary?.channel || fallback?.channel
  const timestampSec =
    typeof primary?.timestampSec === 'number' && Number.isFinite(primary.timestampSec)
      ? primary.timestampSec
      : typeof fallback?.timestampSec === 'number' && Number.isFinite(fallback.timestampSec)
        ? fallback.timestampSec
        : undefined
  const timestampLabel = primary?.timestampLabel || fallback?.timestampLabel
  const thumbnailUrl = primary?.thumbnailUrl || fallback?.thumbnailUrl
  if (sourceType) out.sourceType = sourceType
  if (videoId) out.videoId = videoId
  if (channel) out.channel = channel
  if (timestampSec !== undefined) out.timestampSec = timestampSec
  if (timestampLabel) out.timestampLabel = timestampLabel
  if (thumbnailUrl) out.thumbnailUrl = thumbnailUrl
  return out
}

export function domainOfUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

const MULTI_PART_TLDS = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
  'co.nz', 'org.nz', 'co.jp', 'ne.jp', 'or.jp',
  'co.in', 'net.in', 'org.in', 'com.br', 'org.br',
  'com.mx', 'co.za', 'com.sg', 'com.hk', 'co.kr',
  'com.tw', 'com.cn', 'co.il', 'com.tr', 'com.ar',
])

/**
 * Structural registrable-domain helper (no free-text regex): strips www. and groups
 * subdomains under their parent registrable domain (e.g. docs.stripe.com, support.stripe.com -> stripe.com;
 * news.bbc.co.uk -> bbc.co.uk).
 */
export function registrableDomain(rawUrl: string): string {
  const host = domainOfUrl(rawUrl).toLowerCase()
  if (!host || host === 'localhost' || /^\d+(?:\.\d+){3}$/.test(host) || host.includes(':')) return host
  const parts = host.split('.').filter(Boolean)
  if (parts.length <= 2) return host
  const lastTwo = parts.slice(-2).join('.')
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.')
  }
  return lastTwo
}

/** Dedupe key: lower-case host without www, no hash, no tracking params, no trailing slash. */
export function normalizeEvidenceUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl)
    u.hash = ''
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, '')
    u.protocol = 'https:'
    for (const k of [...u.searchParams.keys()]) {
      const lk = k.toLowerCase()
      if (lk.startsWith('utm_') || lk === 'fbclid' || lk === 'gclid' || lk === 'ref') {
        u.searchParams.delete(k)
      }
    }
    let out = u.toString()
    if (out.endsWith('?')) out = out.slice(0, -1)
    if (u.pathname.length > 1 && out.endsWith('/')) out = out.slice(0, -1)
    if (u.pathname === '/' && !u.search && out.endsWith('/')) out = out.slice(0, -1)
    return out
  } catch {
    return rawUrl.trim()
  }
}

function decodeEntitiesOnce(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code > 31 && code < 0x10ffff ? String.fromCodePoint(code) : ' '
    })
    .replace(/&#(\d+);/g, (_, n: string) => {
      const code = Number(n)
      return code > 31 && code < 0x10ffff ? String.fromCodePoint(code) : ' '
    })
}

function decodeEntities(s: string): string {
  const once = decodeEntitiesOnce(s)
  return once.includes('&') ? decodeEntitiesOnce(once) : once
}

const SKIP_HTML_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'svg',
  'template',
  'iframe',
  'head',
  'nav',
  'header',
  'footer',
  'aside',
  'form',
])

const BLOCK_HTML_TAGS = new Set([
  'p',
  'div',
  'li',
  'tr',
  'td',
  'th',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'br',
  'section',
  'article',
  'blockquote',
  'dt',
  'dd',
  'hr',
  'pre',
])

/**
 * Strip orphaned HTML tag-attribute tails left when an upstream snippet or chunk was sliced
 * mid-opening-tag (e.g. 'class="x_MsoNormal" style="color: #000;">In June 2024...').
 * Operates strictly on HTML attribute syntax (name="value" ...>), never on normal prose.
 */
function stripOrphanedHtmlTagTails(text: string): string {
  if (!text.includes('>') || !text.includes('=')) return text
  // Match one or more HTML attr="val" / attr='val' pairs ending in '>' at start or after separator
  return text.replace(
    /(^|[\r\n]|[\s.]{2})(?:[a-z][a-z0-9:_-]*\s*=\s*(?:"[^"]*"|'[^']*')\s*)+\/?>/gi,
    '$1 ',
  )
}

function runHtmlStateMachine(input: string): string {
  const len = input.length
  const out: string[] = []
  let i = 0
  let skipTag: string | null = null

  while (i < len) {
    const ch = input[i]
    if (ch !== '<') {
      if (!skipTag) out.push(ch)
      i++
      continue
    }

    // HTML comment: <!-- ... -->
    if (input.startsWith('<!--', i)) {
      const endComment = input.indexOf('-->', i + 4)
      i = endComment >= 0 ? endComment + 3 : len
      continue
    }

    // CDATA: <![CDATA[ ... ]]>
    if (input.startsWith('<![CDATA[', i)) {
      const endCdata = input.indexOf(']]>', i + 9)
      if (!skipTag) {
        out.push(endCdata >= 0 ? input.slice(i + 9, endCdata) : input.slice(i + 9))
      }
      i = endCdata >= 0 ? endCdata + 3 : len
      continue
    }

    // Check whether this '<' actually starts a tag / declaration (<!, </, or <[a-zA-Z])
    const nextCh = i + 1 < len ? input[i + 1] : ''
    const isTagStart =
      nextCh === '!' ||
      nextCh === '?' ||
      nextCh === '/' ||
      (nextCh >= 'a' && nextCh <= 'z') ||
      (nextCh >= 'A' && nextCh <= 'Z')

    if (!isTagStart) {
      if (!skipTag) out.push(ch)
      i++
      continue
    }

    // Parse tag name
    let j = i + 1
    const isClosing = input[j] === '/'
    if (isClosing) j++
    const nameStart = j
    while (j < len) {
      const c = input[j]
      if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '-' || c === ':' || c === '_') {
        j++
      } else {
        break
      }
    }
    const tagName = input.slice(nameStart, j).toLowerCase()

    // Scan to closing '>' respecting quoted attribute values
    let quote: string | null = null
    let closed = false
    while (j < len) {
      const c = input[j]
      if (quote) {
        if (c === quote) quote = null
      } else if (c === '"' || c === "'") {
        quote = c
      } else if (c === '>') {
        closed = true
        j++
        break
      }
      j++
    }

    if (!closed) {
      // Unclosed truncated tag at end of buffer — discard tag fragment
      i = len
      break
    }

    const isSelfClosing = input[j - 2] === '/'

    if (skipTag) {
      if (isClosing && tagName === skipTag) {
        skipTag = null
        out.push(' ')
      }
      i = j
      continue
    }

    if (!isClosing && !isSelfClosing && SKIP_HTML_TAGS.has(tagName)) {
      skipTag = tagName
      i = j
      continue
    }

    if (BLOCK_HTML_TAGS.has(tagName)) {
      out.push('\n')
    } else {
      out.push(' ')
    }
    i = j
  }

  return out.join('')
}

/**
 * State-machine HTML-to-plain-text extractor (BE-CHAT-03).
 * Cleanly strips tags, non-content blocks (<script>, <style>, <svg>, <nav>, etc.),
 * comments, and orphaned mid-tag attribute tails without brittle regex hacks on free text.
 */
export function stripHtmlToText(input: string): string {
  if (!input) return ''
  let s = stripOrphanedHtmlTagTails(runHtmlStateMachine(input))
  s = decodeEntities(s)
  if (/<(?:[a-z!/]|\?)/i.test(s) || (s.includes('=') && s.includes('>'))) {
    s = stripOrphanedHtmlTagTails(runHtmlStateMachine(s))
  }
  return s
}

/** Visible-name fallback for an empty-label markdown link: the last URL path segment as words. */
function linkSlugText(href: string): string {
  const path = href.split(/[?#]/)[0].replace(/\/+$/, '')
  const seg = path.split('/').filter(Boolean).pop() ?? ''
  if (!seg || /^https?:$/i.test(seg) || /\.[a-z]{2,5}$/i.test(seg) || !/[a-z]/i.test(seg)) return ' '
  try {
    return ' ' + decodeURIComponent(seg).replace(/[-_]+/g, ' ') + ' '
  } catch {
    return ' ' + seg.replace(/[-_]+/g, ' ') + ' '
  }
}

/**
 * Clean raw markdown / HTML text into readable verbatim prose while preserving exact
 * wording, numbers, and punctuation. Line breaks become sentence boundaries (" . ")
 * so headings/list items never merge into neighbouring sentences.
 */
export function cleanPassageText(raw: string): string {
  if (!raw) return ''
  let s = stripHtmlToText(raw)
  s = s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    // [label](anything) -> label (absolute, relative, anchors).
    // Empty-label links (e.g. icon/logo links [](/payment-methods/bancontact)) carry their visible
    // name only in the URL slug; use that slug text so the page's own wording is not lost.
    .replace(/\[([^\]\n]*)\]\(([^)\n]*)\)/g, (_m, label: string, href: string) =>
      label.trim() ? label : linkSlugText(href),
    )
    // reference-style [label][id] -> label
    .replace(/\[([^\]\n]+)\]\[[^\]\n]*\]/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    // code fences / inline code ticks
    .replace(/\x60{1,3}/g, '')
    // heading markers anywhere (snippets flatten newlines, so "##" can sit mid-line)
    .replace(/(^|\s)#{1,6}(?=\s|$)/g, '$1 ')
    .replace(/(^|\s)#{1,6}(?=[A-Z0-9])/g, '$1 ')
    // blockquote markers
    .replace(/(^|\s)>{1,3}(?=\s)/g, '$1 ')
    // list bullets at line starts
    .replace(/^\s*[-*+•]\s+/gm, '')
    // table separator rows
    .replace(/\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?/g, ' ')
    .replace(/[*_~]+/g, '')
    .replace(/\s*\|\s*/g, ' . ')
    // search-snippet ellipsis breaks
    .replace(/\s*(\.\.\.|…)\s*/g, ' . ')
    // line breaks -> sentence boundaries
    .replace(/[ \t]*[\r\n]+[ \t]*/g, ' . ')
    .replace(/\s+/g, ' ')
    .replace(/(?: \.)+/g, ' .')
    .replace(/^[\s.]+/, '')
    .replace(/[\s.]+$/, '')
    .trim()
  // leftover empty brackets from stripped links
  s = s.replace(/\[\s*\]/g, ' ').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim()
  return s
}

const ABBREV = new Set(['u.s', 'e.g', 'i.e', 'mr', 'mrs', 'ms', 'dr', 'inc', 'ltd', 'st', 'vs', 'no', 'etc', 'jr', 'sr', 'approx', 'fig', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec'])

/** Split cleaned prose into sentences. */
export function splitIntoSentences(text: string): string[] {
  const cleaned = cleanPassageText(text)
  if (!cleaned) return []
  const parts: string[] = []
  let start = 0
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]
    if (ch !== '.' && ch !== '!' && ch !== '?') continue
    const nextCh = cleaned[i + 1]
    if (!(i + 1 === cleaned.length || nextCh === ' ')) continue
    const prev = i > 0 ? cleaned[i - 1] : ''
    if (ch === '.' && /\d/.test(prev) && /\d/.test(nextCh ?? '')) continue
    if (ch === '.') {
      const wordMatch = cleaned.slice(Math.max(0, i - 6), i).match(/([A-Za-z.]+)$/)
      const word = (wordMatch?.[1] ?? '').toLowerCase()
      if (word.length === 1 && /[a-z]/.test(word)) continue
      if (ABBREV.has(word)) continue
    }
    const candidate = cleaned.slice(start, i + 1).trim()
    if (candidate) parts.push(candidate)
    start = i + 1
  }
  const tail = cleaned.slice(start).trim()
  if (tail) parts.push(tail)
  return parts
    .map((p) => p.replace(/^[\s.]+/, '').replace(/[\s]+$/, '').trim())
    .filter((p) => p.length >= 3 && !/^[.\s]*$/.test(p))
}

// ---------------------------------------------------------------------------
// Key facts
// ---------------------------------------------------------------------------

type Facts = {
  percents: Set<string>
  money: Set<string>
  years: Set<string>
  numbers: Set<string>
  words: Set<string>
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'you', 'your', 'our', 'their', 'they', 'them', 'can', 'will', 'would', 'should',
  'could', 'about', 'into', 'over', 'after', 'before', 'between', 'under', 'also', 'more', 'most',
  'than', 'then', 'when', 'where', 'what', 'which', 'who', 'how', 'why', 'all', 'any', 'each',
  'some', 'such', 'only', 'just', 'very', 'been', 'being', 'does', 'did', 'done', 'per', 'use',
  'using', 'used', 'its', 'via', 'may', 'might', 'here', 'there', 'these', 'those', 'other',
  'according', 'official', 'officially', 'source', 'sources', 'cite', 'cited',
])

function normNum(raw: string): string {
  let n = raw.replace(/,/g, '')
  if (n.includes('.')) n = n.replace(/0+$/, '').replace(/\.$/, '')
  return n
}

function extractFacts(text: string): Facts {
  const f: Facts = { percents: new Set(), money: new Set(), years: new Set(), numbers: new Set(), words: new Set() }
  const t = text.replace(/[\u2018\u2019]/g, "'")
  const consumed: Array<[number, number]> = []
  const mark = (a: number, b: number) => consumed.push([a, b])
  const isConsumed = (i: number) => consumed.some(([a, b]) => i >= a && i < b)

  // percentages: 2.9%, 2.9 percent, 2.9 per cent
  for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(?:%|percent\b|per cent\b|percentage[- ]points?\b)/gi)) {
    f.percents.add(normNum(m[1]))
    mark(m.index ?? 0, (m.index ?? 0) + m[0].length)
  }
  // money: $0.30, US$20, €0.25, £5, 30¢, 30 cents, 0.30 USD
  for (const m of t.matchAll(/(?:US|CA|AU)?\$\s*(\d[\d,]*(?:\.\d+)?)/g)) {
    f.money.add('$' + normNum(m[1]))
    mark(m.index ?? 0, (m.index ?? 0) + m[0].length)
  }
  for (const m of t.matchAll(/€\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:€|euros?\b)/gi)) {
    f.money.add('€' + normNum(m[1] ?? m[2]))
    mark(m.index ?? 0, (m.index ?? 0) + m[0].length)
  }
  for (const m of t.matchAll(/£\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:£|pounds?\b)/gi)) {
    f.money.add('£' + normNum(m[1] ?? m[2]))
    mark(m.index ?? 0, (m.index ?? 0) + m[0].length)
  }
  for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(?:¢|cents?\b)/gi)) {
    f.money.add('$' + normNum(String(Number(m[1].replace(/,/g, '')) / 100)))
    mark(m.index ?? 0, (m.index ?? 0) + m[0].length)
  }
  for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(USD|EUR|GBP)\b/gi)) {
    const cur = m[2].toUpperCase()
    f.money.add((cur === 'USD' ? '$' : cur === 'EUR' ? '€' : '£') + normNum(m[1]))
    mark(m.index ?? 0, (m.index ?? 0) + m[0].length)
  }
  // remaining bare numbers (list numbering like "1." / "2)" is ignored)
  for (const m of t.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const i = m.index ?? 0
    if (isConsumed(i)) continue
    const before = t.slice(0, i)
    const afterCh = t[i + m[0].length] ?? ''
    if (/(^|\n)\s*$/.test(before) && /[.)]/.test(afterCh)) continue
    const n = normNum(m[0])
    if (/^(19|20)\d{2}$/.test(n)) f.years.add(n)
    else f.numbers.add(n)
  }
  for (const m of t.toLowerCase().matchAll(/[a-z][a-z'-]{1,}/g)) {
    const w = m[0].replace(/^['-]+|['-]+$/g, '')
    if (w.length >= 3 && !STOPWORDS.has(w)) f.words.add(w)
  }
  return f
}

function countIn<T>(a: Set<T>, b: Set<T>): number {
  let n = 0
  for (const x of a) if (b.has(x)) n++
  return n
}

export type EvidenceMatch = {
  excerpt: string
  highlight?: string
  verified: boolean
}

function buildExcerpt(sentences: string[], idx: number, maxExcerptChars: number): string {
  const highlight = sentences[idx]
  const prev = idx > 0 ? sentences[idx - 1] : ''
  const next = idx + 1 < sentences.length ? sentences[idx + 1] : ''
  let excerpt = [prev, highlight, next].filter(Boolean).join(' ')
  if (excerpt.length > maxExcerptChars) {
    const budget = Math.max(0, maxExcerptChars - highlight.length - 6)
    const half = Math.floor(budget / 2)
    const trimPrev = prev ? (prev.length > half ? '…' + prev.slice(prev.length - half).trimStart() : prev) : ''
    const trimNext = next ? (next.length > half ? next.slice(0, half).trimEnd() + '…' : next) : ''
    excerpt = [trimPrev, highlight, trimNext].filter(Boolean).join(' ')
  }
  return excerpt
}

/** A short heading/card-title line (no sentence punctuation, at most 6 words). */
function isLabelSentence(s: string | undefined): boolean {
  if (!s) return false
  const t = s.trim()
  if (!t || t.length > 48 || /[.!?,;:]$/.test(t.replace(/\s*\.$/, ''))) return false
  const words = t.replace(/\s*\.$/, '').split(/\s+/).filter(Boolean)
  return words.length >= 1 && words.length <= 6 && /[a-z]{3}/i.test(t)
}

function neutralPreview(passages: string[], maxChars = 420): string | undefined {
  for (const p of passages) {
    const sentences = splitIntoSentences(p).filter((s) => s.length >= 30 && /[a-z]{3}/.test(s))
    if (!sentences.length) continue
    let out = ''
    for (const s of sentences) {
      if (out && (out + ' ' + s).length > maxChars) break
      out = out ? out + ' ' + s : s
    }
    if (out) return out.length > maxChars ? out.slice(0, maxChars).trimEnd() + '…' : out
  }
  return undefined
}

/**
 * Match the citing claim against passages that ALL belong to the same URL.
 * Returns a verified highlight only when the claim's key facts are present in the candidate sentence.
 * Otherwise returns an unverified neutral preview (no highlight).
 */
export function matchEvidenceForClaim(
  claimText: string,
  sourceText: string | string[],
  maxExcerptChars = 650,
): EvidenceMatch | null {
  const passages = (Array.isArray(sourceText) ? sourceText : [sourceText]).filter((p) => p && p.trim())
  if (!passages.length) return null

  const claim = extractFacts(cleanPassageText(claimText))
  const claimHasHardFacts = claim.percents.size + claim.money.size + claim.years.size + claim.numbers.size > 0

  let best: { sentences: string[]; idx: number; score: number; ok: boolean } | null = null
  const labelHelped = new Set<string>()

  for (const passage of passages) {
    const sentences = splitIntoSentences(passage)
    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i]
      if (s.length < 12 && sentences.length > 1) continue
      const f = extractFacts(s)
      // A short label line right above (e.g. a card title "Flexible payouts" before
      // "Choose when and in which currency you want to settle.") is part of the same verbatim
      // passage: count its wording for word-overlap claims and keep it in the excerpt/highlight.
      const pHit = countIn(claim.percents, f.percents)
      const mHit = countIn(claim.money, f.money)
      const yHit = countIn(claim.years, f.years)
      const nHit = countIn(claim.numbers, f.numbers)
      const wHit = countIn(claim.words, f.words)

      let ok = false
      if (claimHasHardFacts) {
        // Every kind of key fact present in the claim must be represented in the candidate sentence,
        // and (when the claim has 2+ hard facts) at least two hard facts must match.
        const kinds: Array<[number, number]> = [
          [claim.percents.size, pHit],
          [claim.money.size, mHit],
          [claim.years.size, yHit],
          [claim.numbers.size, nHit],
        ]
        const hardTotal = claim.percents.size + claim.money.size + claim.years.size + claim.numbers.size
        const hardHit = pHit + mHit + yHit + nHit
        const kindsOk = kinds.every(([c, h]) => c === 0 || h > 0)
        ok = kindsOk && hardHit >= Math.min(2, hardTotal)
        // Bare numbers are supporting evidence only when the claim also has a percentage, money amount or year.
        const strongKinds = claim.percents.size + claim.money.size + claim.years.size
        if (strongKinds > 0 && claim.numbers.size > 0) {
          const strongOk =
            (claim.percents.size === 0 || pHit > 0) && (claim.money.size === 0 || mHit > 0) && (claim.years.size === 0 || yHit > 0)
          ok = strongOk && pHit + mHit + yHit >= 1
        }
        // A claim whose only hard fact is a single bare number also needs real wording overlap.
        if (ok && hardTotal === 1 && claim.numbers.size === 1 && wHit < 2) ok = false
        // Claims with bare numbers only (e.g. "118,000 cases in 114 countries") — handled above via kindsOk.
      } else {
        const denom = Math.max(1, Math.min(claim.words.size, 8))
        ok = wHit >= 3 && wHit / denom >= 0.5
        // Sentence alone is close but its card title / heading line carries the rest of the wording
        // ("Flexible payouts" + "Choose when and in which currency you want to settle.").
        if (!ok && wHit >= 3 && wHit / denom >= 0.4 && i > 0 && isLabelSentence(sentences[i - 1])) {
          const withLabel = new Set(f.words)
          for (const w of extractFacts(sentences[i - 1]).words) withLabel.add(w)
          const wlHit = countIn(claim.words, withLabel)
          if (wlHit / denom >= 0.5) {
            ok = true
            labelHelped.add(s)
          }
        }
      }

      // A quoted phrase in the claim must actually appear in the highlighted sentence.
      if (ok) {
        const cleanedClaim = cleanPassageText(claimText)
        const quotes = [...cleanedClaim.matchAll(/[“"]([^”"]{12,240})[”"]/g)].map((q) => q[1])
        // A citation placed right after the closing quote can drop it; use the rest of the claim as the quote.
        const openQ = cleanedClaim.search(/[“]/)
        if (!quotes.length && openQ >= 0 && cleanedClaim.length - openQ > 16) quotes.push(cleanedClaim.slice(openQ + 1))
        if (quotes.length) {
          const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
          const ns = ' ' + norm(s) + ' '
          const quoteOk = quotes.some((q) => {
            const nq = norm(q)
            if (ns.includes(' ' + nq + ' ')) return true
            const qw = nq.split(' ').filter((w) => w.length >= 3 && !STOPWORDS.has(w))
            if (qw.length < 3) return false
            const sw = new Set(norm(s).split(' '))
            return qw.filter((w) => sw.has(w)).length / qw.length >= 0.8
          })
          if (!quoteOk) ok = false
        }
      }
      const score = pHit * 6 + mHit * 6 + yHit * 4 + nHit * 3 + wHit * 1 + (s.length >= 30 && s.length <= 320 ? 0.3 : 0)
      if (!best || (ok && !best.ok) || (ok === best.ok && score > best.score)) {
        best = { sentences, idx: i, score, ok }
      }
    }
  }

  if (best && best.ok) {
    const labelIdx =
      labelHelped.has(best.sentences[best.idx]) && best.idx > 0 && isLabelSentence(best.sentences[best.idx - 1])
        ? best.idx - 1
        : -1
    const highlight = (labelIdx >= 0
      ? best.sentences[labelIdx].replace(/[\s.]+$/, '') + '. ' + best.sentences[best.idx]
      : best.sentences[best.idx]
    ).slice(0, 340).trim()
    const sentences = best.sentences[best.idx].length > 340
      ? best.sentences.map((x, j) => (j === best!.idx ? highlight : x))
      : best.sentences
    return { excerpt: buildExcerpt(sentences, best.idx, maxExcerptChars), highlight, verified: true }
  }
  const preview = neutralPreview(passages)
  return { excerpt: preview ?? '', verified: false }
}

// ---------------------------------------------------------------------------
// Citing claim extraction
// ---------------------------------------------------------------------------

const CITE_LINK = /\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)]+)\)/g

function stripCitations(s: string): string {
  return s.replace(CITE_LINK, ' ')
}

/** Stable key for a citing sentence (used to look up per-citation evidence on the client). */
export function claimKey(claim: string): string {
  return cleanPassageText(stripCitations(claim)).toLowerCase().replace(/[^a-z0-9%$.¢€£]+/g, ' ').trim().slice(0, 240)
}

/** Structural paragraph around a citation — no abbreviation/decimal sentence splitting. */
export function paragraphTextForCitation(text: string, linkStart: number): string {
  let start = 0
  const paraBreak = text.lastIndexOf('\n\n', Math.max(0, linkStart - 1))
  if (paraBreak >= 0) start = paraBreak + 2
  else {
    const lineBreak = text.lastIndexOf('\n', Math.max(0, linkStart - 1))
    if (lineBreak >= 0) start = lineBreak + 1
  }
  let end = text.indexOf('\n\n', linkStart)
  if (end < 0) end = text.length
  let seg = text.slice(start, end).trim()
  if (!seg) {
    const after = text.slice(linkStart).split('\n')[0] ?? ''
    seg = after
  }
  return cleanInlineMarkdown(seg)
}

function segmentClaimBefore(text: string, linkStart: number): string {
  // Walk back from the citation to the previous sentence terminator or line break.
  let i = linkStart - 1
  while (i >= 0 && /[\s"'\u201d\u2019)\]*_`]/.test(text[i])) i--
  // The citing sentence's own terminator sits right before the citation: step over it.
  if (i >= 0 && /[.!?]/.test(text[i]) && !(text[i] === '.' && /\d/.test(text[i - 1] ?? '') && /\d/.test(text[i + 1] ?? ''))) i--
  const end = i + 1
  let start = 0
  for (let j = i; j >= 0; j--) {
    const ch = text[j]
    if (ch === '\n') {
      start = j + 1
      break
    }
    if ((ch === '.' || ch === '!' || ch === '?') && (j + 1 >= text.length || /[\s"'\u201d\u2019)\]]/.test(text[j + 1] ?? ''))) {
      // don't split decimals or abbreviations (e.g. Nov. 15, Dec. 5, U.S., St., Dr.)
      if (ch === '.' && /\d/.test(text[j - 1] ?? '') && /\d/.test(text[j + 1] ?? '')) continue
      if (ch === '.') {
        const wordBefore = text.slice(Math.max(0, j - 10), j).match(/([a-zA-Z.]+)$/)?.[1]?.toLowerCase() ?? ''
        if (wordBefore && (ABBREV.has(wordBefore) || (wordBefore.length === 1 && /[a-z]/.test(wordBefore)))) continue
      }
      // sentence end — but if the citation directly follows it, this terminator closes the citing sentence
      start = j + 1
      break
    }
  }
  let seg = text.slice(start, end)
  // If the citation sits at the start of a sentence/line (nothing meaningful before it), use the following sentence instead.
  if (cleanPassageText(stripCitations(seg)).replace(/[^a-z0-9]/gi, '').length < 3) {
    const after = text.slice(linkStart).replace(CITE_LINK, ' ')
    seg = after.split(/\n/)[0]
  }
  // Never include an earlier citation (and its URL) in this claim.
  let lastEnd = -1
  for (const pm of seg.matchAll(CITE_LINK)) lastEnd = (pm.index ?? 0) + pm[0].length
  if (lastEnd >= 0) seg = seg.slice(lastEnd)
  // Drop list markers / table pipes
  seg = seg.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
  return seg
}

/**
 * All citing sentences in the answer that cite the given URL (one per inline citation occurrence).
 */
export function extractCitationClaims(answerText: string, url: string): string[] {
  if (!answerText || !url) return []
  const target = normalizeEvidenceUrl(url)
  const claims: string[] = []
  for (const m of answerText.matchAll(CITE_LINK)) {
    const linkUrl = m[2].replace(/[),.;\]]+$/, '')
    if (normalizeEvidenceUrl(linkUrl) !== target) continue
    const seg = segmentClaimBefore(answerText, m.index ?? 0)
    const cleaned = cleanPassageText(stripCitations(seg))
    if (cleaned) claims.push(cleaned)
  }
  return claims
}

/** Back-compat: first citing sentence (or the start of the answer). */
export function extractCitationContextFromAnswer(answerText: string, url: string): string {
  const claims = extractCitationClaims(answerText, url)
  if (claims.length) return claims[0]
  return cleanPassageText(stripCitations(answerText.slice(0, 500)))
}

/**
 * Build a valid W3C Text Fragment URL (url#:~:text=...) so Chrome/Safari auto-scroll
 * and highlight the exact matched phrase on the target page.
 */
export function buildTextFragmentUrl(url: string, highlight?: string): string {
  if (!url || !/^https?:\/\//i.test(url)) return url
  if (!highlight) return url.split('#')[0]
  let clean = cleanPassageText(highlight).replace(/…/g, ' ').replace(/\s+/g, ' ').trim()
  if (clean.length < 12) return url.split('#')[0]
  clean = clean.replace(/^[.,;:!?()\[\]"']+/, '').trim()
  // Very long flattened blocks: start the phrase at the first key fact so the jump lands on the claim.
  if (clean.length > 110) {
    const fm = clean.match(/\d[\d,]*(?:\.\d+)?\s*%|[$€£]\s*\d|\b(?:19|20)\d{2}\b/)
    if (fm && (fm.index ?? 0) > 0) {
      const before = clean.slice(0, fm.index).trimEnd()
      const lead = before.split(' ').slice(-3).join(' ')
      clean = (lead ? lead + ' ' : '') + clean.slice(fm.index)
    }
  }

  const words = clean.split(' ').filter(Boolean)
  let phrase = ''
  for (const w of words) {
    const next = phrase ? phrase + ' ' + w : w
    if (next.length > 92 && phrase.length >= 24) break
    phrase = next
    if (phrase.split(' ').length >= 11 && phrase.length >= 45) break
  }
  phrase = phrase.replace(/^[.,;:!?()\[\]"']+|[.,;:!?()\[\]"']+$/g, '').trim()
  if (phrase.length < 12) return url.split('#')[0]

  const base = url.split('#')[0]
  const encoded = encodeURIComponent(phrase).replace(/-/g, '%2D')
  return base + '#:~:text=' + encoded
}

// ---------------------------------------------------------------------------
// Per-URL passage extraction (strict isolation)
// ---------------------------------------------------------------------------

export type ExtractedSourceSnippet = {
  url: string
  title?: string
  passage?: string
}

const RESULT_LINE = /^\s*(?:[-*•]|\d+[.)])?\s*\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)\s*(?:[—–-]{1,2}|:)?\s*(.*)$/
const FETCHED_HEAD = /^\s*Fetched\s+(https?:\/\/\S+?)(?:\s|\(|$)/im

function isResultStart(line: string): boolean {
  return /^\s*(?:[-*•]\s+|\d+[.)]\s+)\[([^\]\n]{1,200})\]\(https?:\/\//.test(line) || /^\s*(?:[-*•]\s+|\d+[.)]\s+)https?:\/\//.test(line)
}

function isBoundaryLine(line: string): boolean {
  const t = line.trim()
  return (
    /^#{1,6}\s/.test(t) ||
    /^(sources|results|citations|references)\s*:?\s*$/i.test(t) ||
    /^query\s*:/i.test(t) ||
    /^-{3,}$/.test(t) ||
    /^\(Showing the first\s+\d+\s+sources/i.test(t) ||
    /^Draw across multiple diverse sources above/i.test(t) ||
    /^\[Budget\s/i.test(t)
  )
}

/** Remove harness search-tool trailer lines accidentally captured into the last SERP result block. */
export function stripSearchToolTrailerFromPassage(passage: string): string {
  if (!passage) return passage
  const markers = [
    '(Showing the first ',
    'Draw across multiple diverse sources above',
    '[Budget ',
    '[RESEARCH_BUDGET_REACHED]',
  ]
  let cut = passage.length
  for (const m of markers) {
    const i = passage.indexOf(m)
    if (i >= 0 && i < cut) cut = i
  }
  return cut < passage.length ? passage.slice(0, cut).trimEnd() : passage
}

/**
 * Extract URLs with their OWN verbatim text from web_search / web_fetch tool results.
 * Search results: each result block runs from its own "- [Title](url)" line until the next result
 * line (or a heading/blank separator), so text from Result B can never land in Result A.
 * Fetch results: the whole body belongs only to the fetched URL; links inside the page never
 * create passages for other URLs.
 */
/** True when a tool result string is a synthetic harness control/error notice, never web evidence. */
export function isSyntheticToolControlText(raw?: string): boolean {
  if (!raw) return false
  const t = raw.trim()
  if (!t) return true
  return (
    t.includes('[RESEARCH_BUDGET_REACHED]') ||
    t.includes('[SEARCH_DEGRADED_STOP_RETRYING]') ||
    t.includes('[DOMAIN_FETCH_CAP]') ||
    t.includes('[FETCH_SKIPPED_TRY_NEXT_URL]')
  )
}

export function extractSourcesWithSnippets(rawText: string, fetchedUrl?: string): ExtractedSourceSnippet[] {
  if (isSyntheticToolControlText(rawText)) return []
  const results: ExtractedSourceSnippet[] = []
  const byNorm = new Map<string, ExtractedSourceSnippet>()

  const upsert = (url: string, title?: string, passage?: string) => {
    const cleanUrl = url.replace(/[),.;\]]+$/, '').trim()
    if (!/^https?:\/\//i.test(cleanUrl)) return
    const dom = domainOfUrl(cleanUrl)
    if (!dom || dom === '127.0.0.1' || dom === 'localhost') return
    const key = normalizeEvidenceUrl(cleanUrl)
    const cleanPassRaw = passage && passage.trim() ? passage.trim().slice(0, 60000) : undefined
    const cleanPass = cleanPassRaw ? stripSearchToolTrailerFromPassage(cleanPassRaw) : undefined
    const existing = byNorm.get(key)
    if (!existing) {
      const entry: ExtractedSourceSnippet = {
        url: cleanUrl,
        title: title?.replace(/\s+/g, ' ').trim().slice(0, 160),
        passage: cleanPass,
      }
      byNorm.set(key, entry)
      results.push(entry)
    } else {
      if (!existing.title && title) existing.title = title.replace(/\s+/g, ' ').trim().slice(0, 160)
      if (cleanPass && cleanPass.length > (existing.passage?.length ?? 0)) existing.passage = cleanPass
    }
  }

  const headFetch = rawText.match(FETCHED_HEAD)
  const fetchTarget = fetchedUrl && /^https?:\/\//i.test(fetchedUrl) ? fetchedUrl : headFetch?.[1]
  if (fetchTarget) {
    const titleMatch = rawText.match(/^\s*#\s+(.{3,160})$/m) || rawText.match(/^\s*Title:\s*(.{3,160})$/im)
    let body = rawText
    const marker = body.indexOf('External web content follows')
    if (marker >= 0) {
      const nl = body.indexOf('\n', marker)
      body = nl >= 0 ? body.slice(nl + 1) : body
    }
    upsert(fetchTarget, titleMatch?.[1], body)
    return results
  }

  // 1. JSON structure
  let parsedJson = false
  try {
    const parsed = JSON.parse(rawText)
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.results)
        ? parsed.results
        : Array.isArray(parsed?.items)
          ? parsed.items
          : []
    if (arr.length) parsedJson = true
    for (const r of arr) {
      if (typeof r?.url === 'string') {
        const snippet =
          (typeof r.content === 'string' && r.content) ||
          (typeof r.snippet === 'string' && r.snippet) ||
          (typeof r.description === 'string' && r.description) ||
          (typeof r.text === 'string' && r.text) ||
          (typeof r.excerpt === 'string' && r.excerpt) ||
          undefined
        upsert(r.url, typeof r.title === 'string' ? r.title : undefined, snippet)
      }
    }
  } catch {
    // not pure JSON
  }
  if (parsedJson) return results

  // 2. Line blocks: one block per result, ending at the next result / boundary.
  const lines = rawText.split(/\r?\n/)
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (isResultStart(line)) {
      const m = line.match(RESULT_LINE)
      const block: string[] = []
      let url = ''
      let title: string | undefined
      if (m) {
        url = m[2]
        title = /^\d+$/.test(m[1].trim()) ? undefined : m[1].trim()
        if (m[3]) block.push(m[3])
      } else {
        const bare = line.match(/https?:\/\/[^\s<>"'\])]+/)
        url = bare ? bare[0] : ''
      }
      let j = i + 1
      while (j < lines.length && !isResultStart(lines[j]) && !isBoundaryLine(lines[j])) {
        // stop at a blank line that is followed by a non-continuation
        if (!lines[j].trim() && j + 1 < lines.length && (isResultStart(lines[j + 1]) || isBoundaryLine(lines[j + 1]) || !lines[j + 1].trim())) break
        block.push(lines[j])
        j++
      }
      if (url) upsert(url, title, block.join('\n'))
      i = j
      continue
    }
    i++
  }

  // 3. Fallback for non-list formats: "Title\nURL: https://...\nsnippet" — block ends at next URL/boundary.
  if (results.length === 0) {
    for (let k = 0; k < lines.length; k++) {
      const bare = lines[k].match(/https?:\/\/[^\s<>"'\])]+/)
      if (!bare) continue
      const block: string[] = []
      let j = k + 1
      while (j < lines.length && !/https?:\/\//.test(lines[j]) && !isBoundaryLine(lines[j]) && lines[j].trim()) {
        block.push(lines[j])
        j++
      }
      const prev = k > 0 ? lines[k - 1].trim() : ''
      const title = prev && prev.length < 140 && !/https?:\/\//.test(prev) ? prev.replace(/^[-*#\d.\s]+/, '') : undefined
      upsert(bare[0], title, block.join('\n'))
    }
  }

  return results
}

/**
 * Split a pruned fetch body into embedding-ranked chunks (chatbudget rejoins with blank lines).
 * When only one block remains, returns it unchanged.
 */
export function splitEmbeddingRankedPageChunks(text: string): string[] {
  const t = text.trim()
  if (!t) return []
  const parts = t
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 28)
  if (parts.length >= 2) return parts
  return [t]
}

/** Merge a new passage into a per-URL list of passages (dedupe; never mixes URLs). */
export function addPassage(map: Map<string, string[]>, key: string, passage?: string) {
  if (!passage || passage.trim().length < 12 || isSyntheticToolControlText(passage)) return
  const list = map.get(key) ?? []
  const p = passage.trim()
  if (!list.includes(p)) list.push(p)
  map.set(key, list)
}

/**
 * Build the evidence for one source: default (source card) evidence chosen from the citing
 * claims in the answer, plus per-claim evidence for each inline citation occurrence.
 */
export function buildSourceEvidence(
  url: string,
  passages: string[],
  answerText: string,
  fallbackClaim?: string,
): { excerpt?: string; highlight?: string; fragmentUrl?: string; verified: boolean; claims?: Record<string, ClaimEvidence> } {
  const plain = url.split('#')[0]
  if (!passages.length) return { verified: false, fragmentUrl: plain }
  const claims = extractCitationClaims(answerText, url)
  const perClaim: Record<string, ClaimEvidence> = {}
  let bestVerified: EvidenceMatch | null = null
  for (const claim of claims) {
    const m = matchEvidenceForClaim(claim, passages)
    const key = claimKey(claim)
    if (m?.verified && m.highlight) {
      perClaim[key] = { excerpt: m.excerpt, highlight: m.highlight, fragmentUrl: buildTextFragmentUrl(url, m.highlight), verified: true }
      if (!bestVerified) bestVerified = m
    } else {
      perClaim[key] = { excerpt: m?.excerpt || undefined, verified: false, fragmentUrl: plain }
    }
  }
  let chosen: EvidenceMatch | null = bestVerified
  if (!chosen && claims.length === 0 && fallbackClaim) {
    const m = matchEvidenceForClaim(fallbackClaim, passages)
    if (m?.verified) chosen = m
  }
  if (chosen?.verified && chosen.highlight) {
    return {
      excerpt: chosen.excerpt,
      highlight: chosen.highlight,
      fragmentUrl: buildTextFragmentUrl(url, chosen.highlight),
      verified: true,
      claims: Object.keys(perClaim).length ? perClaim : undefined,
    }
  }
  return {
    excerpt: neutralPreview(passages),
    verified: false,
    fragmentUrl: plain,
    claims: Object.keys(perClaim).length ? perClaim : undefined,
  }
}

/**
 * Extract SourceEvidenceItem[] for a Regular Agent (/app) turn by scanning its
 * observation/action items and matching against the agent's answer text.
 */
export function extractTurnEvidence(
  turnItems: Array<{ type: string; tool?: string; title?: string; text: string }>,
  answerText: string,
  maxSources = 8,
): SourceEvidenceItem[] {
  const byNorm = new Map<string, { url: string; title: string; domain: string; passages: string[] }>()
  let lastFetchedUrl: string | undefined

  for (const item of turnItems) {
    if (item.type === 'action') {
      const urlMatch = item.text.match(/https?:\/\/[^\s<>"'\])]+/)
      if (urlMatch && /fetch|read|browse|open|web|curl/i.test((item.tool ?? '') + ' ' + (item.title ?? '') + ' ' + item.text.slice(0, 200))) {
        lastFetchedUrl = urlMatch[0].replace(/[),.;\]]+$/, '')
      } else {
        lastFetchedUrl = undefined
      }
      continue
    }
    if (item.type === 'observation' && item.text) {
      const headFetch = item.text.match(FETCHED_HEAD)
      const extracted = extractSourcesWithSnippets(item.text, headFetch ? undefined : lastFetchedUrl)
      lastFetchedUrl = undefined
      for (const s of extracted) {
        const key = normalizeEvidenceUrl(s.url)
        const domain = domainOfUrl(s.url)
        if (!domain) continue
        const prev = byNorm.get(key)
        if (!prev) {
          byNorm.set(key, { url: s.url, title: s.title || domain, domain, passages: [] })
        } else if (prev.title === prev.domain && s.title) {
          prev.title = s.title
        }
        const entry = byNorm.get(key)!
        if (s.passage && s.passage.trim().length >= 12 && !entry.passages.includes(s.passage.trim())) entry.passages.push(s.passage.trim())
      }
    }
  }

  const citedNorms = new Set<string>()
  for (const m of answerText.matchAll(CITE_LINK)) {
    const label = m[1].trim()
    const url = m[2].replace(/[),.;\]]+$/, '')
    const domain = domainOfUrl(url)
    if (!domain || domain === '127.0.0.1' || domain === 'localhost') continue
    const key = normalizeEvidenceUrl(url)
    citedNorms.add(key)
    if (!byNorm.has(key)) byNorm.set(key, { url, title: /^\d+$/.test(label) ? domain : label, domain, passages: [] })
  }

  const entries = [...byNorm.entries()]
    .filter(([key, val]) => citedNorms.has(key) || val.passages.some((p) => p.length >= 40))
    .sort((a, b) => (citedNorms.has(b[0]) ? 1 : 0) - (citedNorms.has(a[0]) ? 1 : 0))
    .slice(0, maxSources)

  const items: SourceEvidenceItem[] = entries.map(([, entry]) => {
    const ev = buildSourceEvidence(entry.url, entry.passages, answerText)
    return {
      title: entry.title,
      url: entry.url,
      domain: entry.domain,
      excerpt: ev.excerpt,
      highlight: ev.highlight,
      fragmentUrl: ev.fragmentUrl,
      verified: ev.verified,
      claims: ev.claims,
    }
  })
  // Strict Citation Gate: only sources that keep >= 1 verified inline citation in this answer.
  return enforceStrictVerifiedCitations(answerText, items, maxSources).sources
}

const INLINE_CITE = /\[([^\]\n]{0,200})\]\((https?:\/\/[^\s)]+)\)/g
const BARE_CITE_GROUP = /(?<![\]\)!])\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g

/**
 * Perplexity-style inline citations: every inline citation becomes a numbered link
 * [N](url) where N is the 1-based index of that URL in the final sources list.
 * Bare [N] / [N, M] written by the model are resolved through the model's own
 * numbered link labels from the same answer; unresolvable bare numbers are left as text.
 */
export function numberInlineCitations(answer: string, sources: { url: string }[]): string {
  if (!answer || sources.length === 0) return answer
  const indexByKey = new Map<string, number>()
  sources.forEach((s, i) => {
    const k = normalizeEvidenceUrl(s.url)
    if (!indexByKey.has(k)) indexByKey.set(k, i + 1)
  })
  const modelNumberToIndex = new Map<string, number>()
  for (const m of answer.matchAll(INLINE_CITE)) {
    const label = m[1].trim()
    if (!/^\d{1,2}$/.test(label)) continue
    const idx = indexByKey.get(normalizeEvidenceUrl(m[2].replace(/[),.;\]]+$/, '')))
    if (idx && !modelNumberToIndex.has(label)) modelNumberToIndex.set(label, idx)
  }
  // Protect fenced code blocks from rewriting.
  const parts = answer.split(/(```[\s\S]*?```)/g)
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part
      let out = part.replace(INLINE_CITE, (_full, label: string, rawUrl: string) => {
        const url = rawUrl.replace(/[),.;\]]+$/, '')
        const idx = indexByKey.get(normalizeEvidenceUrl(url))
        if (idx) return `[${idx}](${url})`
        // URL fell outside the capped source list: never emit an out-of-range [9]+ citation pill.
        const cleanLabel = label.trim()
        return /^\d{1,2}$/.test(cleanLabel) ? '' : cleanLabel
      })
      out = out.replace(BARE_CITE_GROUP, (full, group: string) => {
        const nums = group.split(',').map((x) => x.trim())
        const resolved = nums
          .map((n) => modelNumberToIndex.get(n))
          .filter((idx): idx is number => typeof idx === 'number' && idx >= 1 && idx <= sources.length)
        if (resolved.length > 0) {
          return [...new Set(resolved)].map((idx) => `[${idx}](${sources[idx - 1].url})`).join('')
        }
        // Strip out-of-range bare citation numbers (e.g. [9] when sources.length <= 8).
        if (nums.every((n) => /^\d{1,2}$/.test(n) && Number(n) > sources.length)) return ''
        return full
      })
      return out
    })
    .join('')
}


// ---------------------------------------------------------------------------
// Strict Citation Gate (Tony's #1 citation rule, Dec 19 2026)
// Anything numbered must have a verified matching line from that exact URL.
// Unverified inline citations are removed (prose untouched); sources with zero
// remaining verified inline citations are dropped; the rest are renumbered [1]..[k].
// ---------------------------------------------------------------------------

export type StrictCitationSource = {
  url: string
  /** Fetched source title metadata (structural citation-marker comparison). */
  title?: string
  claims?: Record<string, ClaimEvidence>
  excerpt?: string
  highlight?: string
  fragmentUrl?: string
  verified?: boolean
} & YouTubeCitationMetadata

/** A claim counts as verified only with verified: true plus a non-empty highlight, excerpt and text-fragment URL. */
export function isVerifiedClaimEvidence(c: ClaimEvidence | undefined | null): c is ClaimEvidence {
  return Boolean(
    c &&
      c.verified === true &&
      typeof c.highlight === 'string' &&
      c.highlight.trim() &&
      typeof c.excerpt === 'string' &&
      c.excerpt.trim() &&
      typeof c.fragmentUrl === 'string' &&
      c.fragmentUrl.includes('#:~:text='),
  )
}

// Markdown link scanner (structural, Dec 19 2026): walks the text and honours backslash escapes, so a
// label such as `Manage disputes \| Adyen Docs` or an escaped `\]` never breaks link detection.
type MdWebLink = { start: number; end: number; image: boolean; label: string; url: string }

function scanMarkdownWebLinks(text: string): MdWebLink[] {
  const out: MdWebLink[] = []
  const n = text.length
  let i = 0
  while (i < n) {
    const open = text.indexOf('[', i)
    if (open < 0) break
    let j = open + 1
    let close = -1
    while (j < n) {
      const ch = text[j]
      if (ch === '\n') break
      if (ch === '\\') {
        j += 2
        continue
      }
      if (ch === ']') {
        close = j
        break
      }
      j++
    }
    if (close < 0 || text[close + 1] !== '(') {
      i = open + 1
      continue
    }
    let k = close + 2
    let paren = -1
    while (k < n) {
      const ch = text[k]
      if (ch === '\n' || ch === ' ' || ch === '\t') break
      if (ch === '\\') {
        k += 2
        continue
      }
      if (ch === ')') {
        paren = k
        break
      }
      k++
    }
    if (paren < 0) {
      i = open + 1
      continue
    }
    const url = text.slice(close + 2, paren)
    const lower = url.slice(0, 8).toLowerCase()
    if (!lower.startsWith('http://') && !lower.startsWith('https://')) {
      i = open + 1
      continue
    }
    const image = open > 0 && text[open - 1] === '!'
    out.push({ start: image ? open - 1 : open, end: paren + 1, image, label: text.slice(open + 1, close), url })
    i = paren + 1
  }
  return out
}

/** Every web markdown link (images included, flagged) in document order, escape-aware. */
export function findMarkdownWebLinks(text: string): Array<{ label: string; url: string; image: boolean }> {
  return scanMarkdownWebLinks(text).map(({ label, url, image }) => ({ label, url, image }))
}

function replaceMarkdownWebLinks(text: string, fn: (link: MdWebLink, full: string) => string): string {
  const links = scanMarkdownWebLinks(text)
  if (!links.length) return text
  let out = ''
  let pos = 0
  for (const l of links) {
    out += text.slice(pos, l.start)
    out += fn(l, text.slice(l.start, l.end))
    pos = l.end
  }
  return out + text.slice(pos)
}

const STRICT_BARE = /(?<![\]\)!])\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g

/** Source metadata the structural citation-marker rule compares link labels against. */
export type CitationTitleSource = { url: string; title?: string }

/** Remove backslash escapes (`\\|` -> `|`, `\\]` -> `]`) for metadata comparison only. */
function unescapeMarkdownLabel(s: string): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) {
      out += s[i + 1]
      i++
      continue
    }
    out += s[i]
  }
  return out
}

/** Normalized metadata comparison key: unescaped, entity-decoded, whitespace-collapsed, case-folded. */
function normalizeTitleForCompare(s: string): string {
  return decodeEntities(unescapeMarkdownLabel(s)).split(/\s+/).filter(Boolean).join(' ').toLowerCase()
}

/** "1", "2", "[1]" — checked character by character (structural token shape, no free-text pattern). */
function isIntegerCitationLabel(label: string): boolean {
  let t = label.trim()
  if (t.length >= 3 && t.startsWith('[') && t.endsWith(']')) t = t.slice(1, -1).trim()
  if (!t) return false
  for (const ch of t) if (ch < '0' || ch > '9') return false
  return true
}

function titlesByUrlKey(sources: CitationTitleSource[] | undefined): Map<string, string[]> {
  const map = new Map<string, string[]>()
  for (const s of sources ?? []) {
    if (!s?.url || typeof s.title !== 'string' || !s.title.trim()) continue
    const key = normalizeEvidenceUrl(s.url)
    const list = map.get(key) ?? []
    list.push(s.title)
    map.set(key, list)
  }
  return map
}

/**
 * Structural citation-marker rule (no free-text guessing). A web markdown link `[label](url)` is a
 * citation marker ONLY when:
 *   - the label is empty, OR
 *   - the label is a pure integer or a bracketed integer (`1`, `[1]`), OR
 *   - the label (escapes removed) equals the fetched source title metadata for that URL.
 * Every other label is visible text written by the model (a fact, a rate, a name, a domain mention)
 * and is always preserved as plain text.
 */
function isCitationMarkerLabel(label: string, rawUrl: string, titles: Map<string, string[]>): boolean {
  const t = label.trim()
  if (!t) return true
  if (isIntegerCitationLabel(t)) return true
  const key = normalizeEvidenceUrl(rawUrl.replace(/[),.;\]]+$/, ''))
  const known = titles.get(key)
  if (!known?.length) return false
  // A label that is the URL's own host (e.g. "paypal.com") is an inline domain mention the sentence
  // relies on, so it stays visible text even when the stored title metadata is only the domain.
  if (labelIsUrlHost(t, rawUrl)) return false
  const n = normalizeTitleForCompare(t)
  return known.some((title) => normalizeTitleForCompare(title) === n)
}

function labelIsUrlHost(label: string, rawUrl: string): boolean {
  const host = domainOfUrl(rawUrl.replace(/[),.;\]]+$/, '')).toLowerCase()
  if (!host) return false
  let t = unescapeMarkdownLabel(label).trim().toLowerCase()
  if (t.startsWith('https://')) t = t.slice(8)
  else if (t.startsWith('http://')) t = t.slice(7)
  if (t.startsWith('www.')) t = t.slice(4)
  while (t.endsWith('/')) t = t.slice(0, -1)
  return t === host || (t.includes('.') && host.endsWith('.' + t))
}

function tidyAfterCitationRemoval(s: string): string {
  return s
    .replace(/(\S)[ \t]+([,.;:!?])(?=\s|$)/g, '$1$2')
    .replace(/(\S)[ \t]+([,.;:!?])(?=[ \t])/g, '$1$2')
    .replace(/([^\s|])[ \t]{2,}(?=\S)/g, '$1 ')
    .replace(/[ \t]+\|/g, ' |')
    .replace(/\|[ \t]+/g, '| ')
}

/** Visible text of a non-marker label, with table-escaped pipes kept escaped. */
function visibleLabel(label: string): string {
  return label.trim()
}

/**
 * Enforce the strict citation rule on a final answer.
 *
 * `answer` is the answer with inline citation links (bare numbered [N](url), or model-style [Title](url)).
 * `sources` carry per-claim evidence (claims keyed by claimKey) built from the same answer text, plus
 * the fetched `title` metadata used by the structural citation-marker rule.
 * Returns the answer with every unverified citation marker removed, prose/domain link labels unwrapped to
 * plain text, the filtered sources (only sources that keep >= 1 verified inline citation, each verified
 * with only its verified claims), and the text renumbered so [N] equals the 1-based index in the returned
 * sources. No markdown link in the result ever points to a URL absent from the returned sources.
 */
export function enforceStrictVerifiedCitations<T extends StrictCitationSource>(
  answer: string,
  sources: T[],
  maxSources = Number.POSITIVE_INFINITY,
  maxPerDomain = 2,
): { text: string; sources: T[] } {
  if (!answer) return { text: answer, sources: [] }
  const byKey = new Map<string, T>()
  for (const s of sources) {
    const k = normalizeEvidenceUrl(s.url)
    if (!byKey.has(k)) byKey.set(k, s)
  }
  const titles = titlesByUrlKey(sources)

  // Pass 1: decide each inline citation occurrence (outside fenced code) and record kept URLs in order.
  type Decision = { keep: boolean; key: string }
  const decisions: Decision[] = []
  const keptOrder: string[] = []
  const parts = answer.split(/(```[\s\S]*?```)/g)
  parts.forEach((part, pi) => {
    if (pi % 2 === 1) return
    for (const m of scanMarkdownWebLinks(part)) {
      if (m.image) continue
      const url = m.url.replace(/[),.;\]]+$/, '')
      const key = normalizeEvidenceUrl(url)
      const src = byKey.get(key)
      let keep = false
      if (src?.claims) {
        const claim = cleanPassageText(stripCitations(segmentClaimBefore(part, m.image ? m.start + 1 : m.start)))
        const k = claimKey(claim)
        // Exact citing-sentence key only: a missing key means this occurrence was never verified.
        keep = Boolean(k) && isVerifiedClaimEvidence(src.claims[k])
      }
      decisions.push({ keep, key })
    }
  })
  // Sources are numbered in order of first verified occurrence.
  for (const d of decisions) if (d.keep && !keptOrder.includes(d.key)) keptOrder.push(d.key)

  const cap = Math.max(0, maxSources)
  const domainLimit = maxPerDomain > 0 ? maxPerDomain : Number.POSITIVE_INFINITY
  const finalKeys: string[] = []
  const skippedForDomain: string[] = []
  const domainCounts = new Map<string, number>()

  for (const key of keptOrder) {
    if (finalKeys.length >= cap) break
    const src = byKey.get(key)
    const regDom = src ? registrableDomain(src.url) : ''
    const used = regDom ? (domainCounts.get(regDom) ?? 0) : 0
    if (regDom && used >= domainLimit) {
      skippedForDomain.push(key)
      continue
    }
    finalKeys.push(key)
    if (regDom) domainCounts.set(regDom, used + 1)
  }
  // Only relax the per-domain cap if unique registrable domains across all verified sources
  // are so few that capping would drop total sources below 5.
  const minFloor = Math.min(5, cap)
  if (finalKeys.length < minFloor && skippedForDomain.length > 0) {
    for (const key of skippedForDomain) {
      if (finalKeys.length >= minFloor) break
      finalKeys.push(key)
    }
  }
  const numberByKey = new Map(finalKeys.map((k, i) => [k, i + 1]))

  // Bare [N] groups: map the model's own numbering (numeric link labels) to URLs.
  const modelNumberToKey = new Map<string, string>()
  for (const m of scanMarkdownWebLinks(answer)) {
    const label = m.label.trim()
    if (label.length > 0 && label.length <= 2 && isIntegerCitationLabel(label)) {
      const key = normalizeEvidenceUrl(m.url.replace(/[),.;\]]+$/, ''))
      if (!modelNumberToKey.has(label)) modelNumberToKey.set(label, key)
    }
  }

  let di = 0
  const outParts = parts.map((part, pi) => {
    if (pi % 2 === 1) return part
    let out = replaceMarkdownWebLinks(part, (m, full) => {
      if (m.image) return full
      const d = decisions[di++]
      const url = m.url.replace(/[),.;\]]+$/, '')
      const marker = isCitationMarkerLabel(m.label, m.url, titles)
      // Non-marker labels are the model's own visible text: always kept (never deleted).
      const prose = marker ? '' : visibleLabel(m.label)
      if (!d || !d.keep) return prose
      const n = numberByKey.get(d.key)
      // Verified but beyond the source cap (URL not in the final sources list): never leave a link to an
      // unlisted URL — drop the marker, keep a prose label as plain text.
      if (!n) return prose
      return prose ? `${prose} [${n}](${url})` : `[${n}](${url})`
    })
    out = out.replace(STRICT_BARE, (full, group: string) => {
      const nums = group.split(',').map((x: string) => x.trim())
      const mapped = nums.map((x: string) => modelNumberToKey.get(x)).filter((k: string | undefined): k is string => Boolean(k))
      if (!mapped.length) return full
      const resolved = mapped
        .map((k: string) => numberByKey.get(k))
        .filter((x: number | undefined): x is number => typeof x === 'number')
      return [...new Set(resolved)].map((x) => `[${x}](${byKey.get(finalKeys[x - 1])!.url})`).join('')
    })
    return tidyAfterCitationRemoval(out)
  })

  const finalSources: T[] = finalKeys.map((key) => {
    const src = byKey.get(key)!
    const verifiedClaims: Record<string, ClaimEvidence> = {}
    for (const [k, c] of Object.entries(src.claims ?? {})) {
      if (isVerifiedClaimEvidence(c)) verifiedClaims[k] = c
    }
    const first = Object.values(verifiedClaims)[0]
    const sourceLevelOk = isVerifiedClaimEvidence({
      verified: src.verified === true,
      highlight: src.highlight,
      excerpt: src.excerpt,
      fragmentUrl: src.fragmentUrl,
    })
    const pick = sourceLevelOk
      ? { excerpt: src.excerpt, highlight: src.highlight, fragmentUrl: src.fragmentUrl }
      : { excerpt: first?.excerpt, highlight: first?.highlight, fragmentUrl: first?.fragmentUrl }
    return {
      ...src,
      excerpt: pick.excerpt,
      highlight: pick.highlight,
      fragmentUrl: pick.fragmentUrl,
      verified: true,
      claims: verifiedClaims,
    }
  })

  return { text: outParts.join('').trimStart(), sources: finalSources }
}

/**
 * Remove every inline web citation link from streaming text (citations appear only after the strict
 * gate, in `done`). Same structural rule as the final gate: citation markers (empty / integer label, or
 * a label equal to the URL's source title when `sources` metadata is supplied) are hidden; every other
 * label (prose, facts, inline domain mentions) stays as plain text.
 */
export function stripStreamingCitationLinks(text: string, sources?: CitationTitleSource[]): string {
  if (!text) return text
  const titles = titlesByUrlKey(sources)
  const parts = text.split(/(```[\s\S]*?```)/g)
  const out = parts.map((part, pi) => {
    if (pi % 2 === 1) return part
    let s = replaceMarkdownWebLinks(part, (m, full) =>
      m.image ? full : isCitationMarkerLabel(m.label, m.url, titles) ? '' : visibleLabel(m.label),
    )
    // Hide any trailing inline follow-ups HTML comment while it streams in.
    s = s.replace(/\n*<!--\s*followups[\s\S]*$/i, '')
    // Hide a trailing, not-yet-complete citation link while it streams in.
    s = s.replace(/!?\[[^\]\n]{0,200}\](?:\([^)\n]*)?$/, (full) => (full.startsWith('!') ? full : ''))
    s = s.replace(/!?\[[^\]\n]{0,200}$/, (full) => (full.startsWith('!') ? full : ''))
    return tidyAfterCitationRemoval(s)
  })
  return out.join('')
}

// ---------------------------------------------------------------------------
// Deterministic citationId contract & structural context / verbatim verification
// ---------------------------------------------------------------------------

export type VerifiedCitation = {
  citationId: string
  sourceIndex: number
  url: string
  title: string
  domain: string
  highlight: string
  excerpt: string
  fragmentUrl: string
  verified: true
} & YouTubeCitationMetadata

export type CitationOccurrence = {
  occurrenceIndex: number
  url: string
  normalizedUrl: string
  label: string
  claim: string
  /** Optional preceding section/paragraph context strictly for pronoun resolution (never a claim to verify). */
  context?: string
  claimWithContext: string
  isTableCell: boolean
  tableRowSubject?: string
  tableColumnHeader?: string
}

export type VerbatimVerificationResult = {
  highlight: string
  excerpt: string
  fragmentUrl: string
  verified: true
  /** Optional deep-link URL override (e.g. YouTube ?v=<id>&t=<sec>s). */
  url?: string
} & YouTubeCitationMetadata

function splitMarkdownTableRow(line: string): string[] {
  const trimmed = line.trim()
  const inner = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed
  const body = inner.endsWith('|') && !inner.endsWith('\\|') ? inner.slice(0, -1) : inner
  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\' && i + 1 < body.length && body[i + 1] === '|') {
      cur += '|'
      i++
      continue
    }
    if (body[i] === '|') {
      cells.push(cur.trim())
      cur = ''
      continue
    }
    cur += body[i]
  }
  cells.push(cur.trim())
  return cells
}

function isMarkdownTableSeparator(line: string): boolean {
  const t = line.trim()
  if (!t.includes('|') || !t.includes('-')) return false
  const cells = splitMarkdownTableRow(t)
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()))
}

function isMarkdownTableRow(line: string): boolean {
  const t = line.trim()
  if (!t.startsWith('|')) return false
  let unescapedPipes = 0
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && i + 1 < t.length) {
      i++
      continue
    }
    if (t[i] === '|') unescapedPipes++
  }
  return unescapedPipes >= 2 && !isMarkdownTableSeparator(t)
}

function cleanInlineMarkdown(s: string): string {
  return cleanPassageText(stripCitations(s))
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function findPrecedingHeading(part: string, offset: number): string {
  const before = part.slice(0, offset)
  const lines = before.split(/\r?\n/)
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^\s*#{1,4}\s+(.+)$/)
    if (m) return cleanInlineMarkdown(m[1]).slice(0, 140)
  }
  return ''
}

function extractTableContext(
  part: string,
  linkStart: number,
): { claim: string; claimWithContext: string; rowSubject: string; columnHeader: string } | null {
  const lineStart = part.lastIndexOf('\n', linkStart - 1) + 1
  const nextNl = part.indexOf('\n', linkStart)
  const lineEnd = nextNl >= 0 ? nextNl : part.length
  const line = part.slice(lineStart, lineEnd)
  if (!isMarkdownTableRow(line)) return null

  // Determine column index of linkStart on this line
  const beforeInLine = line.slice(0, Math.max(0, linkStart - lineStart))
  let pipesBefore = 0
  for (let i = 0; i < beforeInLine.length; i++) {
    if (beforeInLine[i] === '\\' && i + 1 < beforeInLine.length) {
      i++
      continue
    }
    if (beforeInLine[i] === '|') pipesBefore++
  }
  const colIdx = Math.max(0, pipesBefore - 1)
  const rowCells = splitMarkdownTableRow(line)

  // Walk upward to find the table header row above the separator line
  const beforeLines = part.slice(0, Math.max(0, lineStart - 1)).split(/\r?\n/)
  let headerCells: string[] = []
  for (let i = beforeLines.length - 1; i >= 0; i--) {
    const l = beforeLines[i]
    if (!l.trim()) break
    if (isMarkdownTableSeparator(l)) {
      if (i > 0 && isMarkdownTableRow(beforeLines[i - 1])) {
        headerCells = splitMarkdownTableRow(beforeLines[i - 1])
      }
      break
    }
    if (!isMarkdownTableRow(l)) break
  }

  const rowSubject = cleanInlineMarkdown(rowCells[0] ?? '')
  const columnHeader = cleanInlineMarkdown(headerCells[colIdx] ?? '')
  const rawCell = rowCells[colIdx] ?? ''
  const cellClaim = cleanInlineMarkdown(rawCell)

  const rowPairs: string[] = []
  for (let c = 0; c < Math.min(rowCells.length, 6); c++) {
    const val = cleanInlineMarkdown(rowCells[c] ?? '')
    if (!val) continue
    const hdr = cleanInlineMarkdown(headerCells[c] ?? '')
    rowPairs.push(hdr ? `${hdr}: ${val}` : val)
  }

  const parts: string[] = []
  if (rowSubject) parts.push(`Subject: ${rowSubject}`)
  if (columnHeader) parts.push(`Column: ${columnHeader}`)
  parts.push(`Claim: ${cellClaim || rowSubject}`)
  if (rowPairs.length > 1) parts.push(`Row: ${rowPairs.join(' | ')}`)

  return {
    claim: cellClaim || rowSubject,
    claimWithContext: parts.join(' | '),
    rowSubject,
    columnHeader,
  }
}

/** Prose segments plus inner bodies of report/markdown-report fences (citations inside reports must verify). */
export function freeChatCitationScanBodies(answer: string): string[] {
  if (!answer) return []
  const bodies: string[] = []
  const fenceParts = answer.split(/(```[\s\S]*?```)/g)
  fenceParts.forEach((part, pi) => {
    if (pi % 2 === 1) {
      if (/^```(?:report|markdown-report)\b/i.test(part.trim())) {
        const inner = part.replace(/^```[^\n]*\n?/, '').replace(/\n```\s*$/, '')
        if (inner.trim()) bodies.push(inner)
      }
      return
    }
    if (part.length > 0) bodies.push(part)
  })
  return bodies
}

/**
 * Extract every inline markdown web citation occurrence (outside fenced code) in document order,
 * with full semantic context:
 * - For Markdown table cells: includes row first-column subject entity + column header + full row.
 * - For prose/bullets: includes nearest section heading + preceding paragraph context + citing sentence.
 */
export function extractCitationOccurrences(answer: string): CitationOccurrence[] {
  if (!answer) return []
  const occurrences: CitationOccurrence[] = []
  const scanBodies = freeChatCitationScanBodies(answer)
  let occIdx = 0

  for (const part of scanBodies) {
    for (const m of scanMarkdownWebLinks(part)) {
      if (m.image) continue
      const url = m.url.replace(/[),.;\]]+$/, '')
      const normalizedUrl = normalizeEvidenceUrl(url)
      const tableCtx = extractTableContext(part, m.start)
      if (tableCtx) {
        occurrences.push({
          occurrenceIndex: occIdx++,
          url,
          normalizedUrl,
          label: m.label,
          claim: tableCtx.claim,
          claimWithContext: tableCtx.claimWithContext,
          isTableCell: true,
          tableRowSubject: tableCtx.rowSubject || undefined,
          tableColumnHeader: tableCtx.columnHeader || undefined,
        })
        continue
      }

      const claim = paragraphTextForCitation(part, m.start)
      const heading = findPrecedingHeading(part, m.start)

      // Preceding paragraph context (up to 320 chars before the citing sentence) to resolve pronouns
      const paraBreak = part.lastIndexOf('\n\n', Math.max(0, m.start - 1))
      const paraStart = paraBreak >= 0 ? paraBreak + 2 : 0
      const rawParaBefore = cleanInlineMarkdown(part.slice(paraStart, m.start))
      const prevContext =
        rawParaBefore.length > claim.length + 12
          ? rawParaBefore.slice(Math.max(0, rawParaBefore.length - claim.length - 320), rawParaBefore.length - claim.length).trim()
          : ''

      const contextParts: string[] = []
      if (heading) contextParts.push(`Section: ${heading}`)
      if (prevContext) contextParts.push(`Preceding context (pronoun resolution only): ${prevContext}`)
      const context = contextParts.length > 0 ? contextParts.join(' | ') : undefined

      const ctxParts: string[] = []
      if (heading) ctxParts.push(`Section: ${heading}`)
      if (prevContext) ctxParts.push(`Context: ${prevContext}`)
      ctxParts.push(`Claim: ${claim}`)

      occurrences.push({
        occurrenceIndex: occIdx++,
        url,
        normalizedUrl,
        label: m.label,
        claim,
        context,
        claimWithContext: ctxParts.join(' | '),
        isTableCell: false,
      })
    }
  }

  return occurrences
}

const BOILERPLATE_PHRASES = [
  'read the full test',
  'read full review',
  'read the full review',
  'click here',
  'buy now',
  'shop now',
  'view deal',
  'see price',
  'check price',
  'sign up now',
  'subscribe now',
  'learn more',
]

function isDisqualifiedQuote(quote: string, claimText?: string): boolean {
  const q = quote.trim()
  if (q.length < 16) return true
  if (/[↓↑→←▼▲►◄]/.test(q)) return true
  const lower = q.toLowerCase()
  for (const phrase of BOILERPLATE_PHRASES) {
    if (lower.includes(phrase)) return true
  }
  // Reject bare 1-3 word product labels / headings without a numeric fact or predicate
  const words = q.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w))
  const hasMetric = /\d[\d,.]*\s*(?:%|mpg|gb|tb|mhz|ghz|mah|w|wh|kwh|lb|lbs|oz|mm|cm|in|ft|hr|hrs|hours|min|years|yr|l\b)|[$€£]\s*\d/i.test(q)
  if (words.length < 4 && !hasMetric) return true
  if (words.length <= 2) return true
  // Reject question headings when the claim is a declarative statement
  if (q.endsWith('?') && claimText && !claimText.trim().endsWith('?')) return true
  return false
}

const DANGLING_END_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'for', 'so', 'yet',
  'of', 'to', 'in', 'on', 'at', 'by', 'from', 'with', 'into', 'onto',
  'about', 'between', 'through', 'during', 'before', 'after', 'without',
  'that', 'which', 'who', 'whom', 'whose', 'where', 'when', 'while', 'as', 'if',
])

function isTruncatedAtPassageEnd(highlight: string, origEnd: number, passageLen: number): boolean {
  const h = highlight.trim()
  if (!h) return true
  const endsWithTerminal = /[.!?]["'”’)]]*$/.test(h)
  if (endsWithTerminal) return false
  // Check if the highlight hits the hard end of the passage (or within 1 char)
  const atHardEnd = origEnd >= passageLen - 1
  const lastWordMatch = h.match(/([a-zA-Z]+)$/)
  const lastWord = lastWordMatch ? lastWordMatch[1].toLowerCase() : ''
  // Any quote ending on a dangling function word (e.g. "... between Ray J and") is an incomplete fragment
  if (lastWord && DANGLING_END_WORDS.has(lastWord) && (atHardEnd || h.length < 120)) {
    return true
  }
  return false
}

function normalizeForVerbatimIndex(raw: string): { norm: string; map: number[] } {
  let norm = ''
  const map: number[] = []
  let lastWasSpace = true
  for (let i = 0; i < raw.length; i++) {
    let ch = raw[i]
    if (ch === '\u2018' || ch === '\u2019' || ch === '\u02bc') ch = "'"
    else if (ch === '\u201c' || ch === '\u201d') ch = '"'
    else if (ch === '\u2013' || ch === '\u2014' || ch === '\u2212') ch = '-'
    else if (ch === '\u00a0') ch = ' '
    if (/\s/.test(ch)) {
      if (!lastWasSpace) {
        norm += ' '
        map.push(i)
        lastWasSpace = true
      }
      continue
    }
    norm += ch.toLowerCase()
    map.push(i)
    lastWasSpace = false
  }
  if (norm.endsWith(' ')) {
    norm = norm.slice(0, -1)
    map.pop()
  }
  return { norm, map }
}

function buildSurroundingExcerpt(passage: string, start: number, end: number): string {
  const beforeBudget = 160
  const afterBudget = 180
  let s = Math.max(0, start - beforeBudget)
  let e = Math.min(passage.length, end + afterBudget)

  // Snap start forward to a clean sentence or word boundary (never cut mid-word)
  if (s > 0) {
    const windowBefore = passage.slice(s, start)
    const sentMatch = windowBefore.match(/[.!?]\s+(?=[A-Z0-9"'])/)
    if (sentMatch && sentMatch.index !== undefined) {
      s = s + sentMatch.index + sentMatch[0].length
    } else {
      const sp = passage.indexOf(' ', s)
      if (sp >= 0 && sp < start) s = sp + 1
    }
  }

  // Snap end backward/forward to a clean sentence or word boundary
  if (e < passage.length) {
    const windowAfter = passage.slice(end, e)
    let lastSent = -1
    const re = /[.!?](?=\s|$)/g
    let m: RegExpExecArray | null
    while ((m = re.exec(windowAfter)) !== null) lastSent = m.index + 1
    if (lastSent > 0) {
      e = end + lastSent
    } else {
      const sp = passage.lastIndexOf(' ', e)
      if (sp > end) e = sp
    }
  }

  const core = passage.slice(s, e).trim()
  const prefix = s > 0 ? '…' : ''
  const suffix = e < passage.length ? '…' : ''
  return `${prefix}${core}${suffix}`
}

/**
 * Deterministic anti-hallucination gate: verifies that an AI-returned verbatim quote
 * actually exists character-for-character (modulo whitespace/smart-quote normalization)
 * inside THAT exact URL's fetched passages, and extracts the exact verbatim highlight,
 * clean surrounding excerpt, and valid #:~:text= fragmentUrl.
 */
export function verifyVerbatimQuoteInPassages(
  quote: string,
  passages: string[],
  url: string,
  claimText?: string,
): VerbatimVerificationResult | null {
  if (!quote || !passages.length) return null
  const cleanedQuote = cleanPassageText(quote)
  if (isDisqualifiedQuote(cleanedQuote, claimText)) return null
  const { norm: normQuote } = normalizeForVerbatimIndex(cleanedQuote)
  if (normQuote.length < 16) return null

  // Prefer longer (full-page) passages first so excerpts have rich surrounding context
  const ordered = [...passages]
    .map((p) => cleanPassageText(p))
    .filter((p) => p.length >= 16)
    .sort((a, b) => b.length - a.length)

  for (const passage of ordered) {
    const { norm: normPass, map } = normalizeForVerbatimIndex(passage)
    const idx = normPass.indexOf(normQuote)
    if (idx < 0) continue

    const origStart = map[idx]
    const lastNormIdx = idx + normQuote.length - 1
    const origEnd = (map[lastNormIdx] ?? passage.length - 1) + 1
    const highlight = passage.slice(origStart, origEnd).trim()
    if (isDisqualifiedQuote(highlight, claimText)) continue
    // Reject mid-sentence truncated fragments cut off right at the end of a snippet/passage
    // (e.g. "After weeks of tension between Ray J and" with no closing punctuation).
    if (isTruncatedAtPassageEnd(highlight, origEnd, passage.length)) continue

    const excerpt = buildSurroundingExcerpt(passage, origStart, origEnd)
    if (!excerpt.includes(highlight)) continue

    const fragmentUrl = buildTextFragmentUrl(url, highlight)
    if (!fragmentUrl.includes('#:~:text=')) continue

    return {
      highlight,
      excerpt,
      fragmentUrl,
      verified: true,
    }
  }

  return null
}

/**
 * Apply per-occurrence verified citations to an answer and produce:
 * - `text`: markdown with deterministic `[N](#cite-cK)` inline markers (every unverified marker stripped)
 * - `sources`: only sources with >= 1 surviving verified citation, with `claims` keyed by `citationId`
 * - `citations`: top-level `Record<citationId, VerifiedCitation>` for 1:1 Front-End lookup
 */
export function applyVerifiedCitations<T extends StrictCitationSource>(
  answer: string,
  sources: T[],
  verifiedByOccurrence: Map<number, VerbatimVerificationResult>,
  maxSources = Number.POSITIVE_INFINITY,
  maxPerDomain = 2,
): { text: string; sources: T[]; citations: Record<string, VerifiedCitation> } {
  if (!answer) return { text: answer, sources: [], citations: {} }

  const byKey = new Map<string, T>()
  for (const s of sources) {
    const k = normalizeEvidenceUrl(s.url)
    if (!byKey.has(k)) byKey.set(k, s)
  }
  const titles = titlesByUrlKey(sources)

  // Pass 1: align each markdown web link outside fenced code with its occurrenceIndex
  type OccDecision = {
    keep: boolean
    key: string
    evidence?: VerbatimVerificationResult
  }
  const decisions: OccDecision[] = []
  const keptOrder: string[] = []
  type Segment = { body: string; wrap: (inner: string) => string }
  const segments: Segment[] = []
  const fenceParts = answer.split(/(```[\s\S]*?```)/g)
  fenceParts.forEach((part, pi) => {
    if (pi % 2 === 1) {
      if (/^```(?:report|markdown-report)\b/i.test(part.trim())) {
        const open = part.match(/^```[^\n]*\n?/)?.[0] ?? '```\n'
        const inner = part.slice(open.length, part.endsWith('```') ? part.length - 3 : part.length)
        segments.push({
          body: inner,
          wrap: (b) => `${open}${b}\n\`\`\``,
        })
      } else {
        segments.push({ body: part, wrap: (b) => b })
      }
      return
    }
    segments.push({ body: part, wrap: (b) => b })
  })
  let occIdx = 0

  for (const seg of segments) {
    if (/^```/.test(seg.body.trim()) && !/^```(?:report|markdown-report)/i.test(seg.body.trim())) continue
    for (const m of scanMarkdownWebLinks(seg.body)) {
      if (m.image) continue
      const url = m.url.replace(/[),.;\]]+$/, '')
      const key = normalizeEvidenceUrl(url)
      const ev = verifiedByOccurrence.get(occIdx++)
      const src = byKey.get(key)
      const keep = Boolean(src && ev && isVerifiedClaimEvidence(ev))
      decisions.push({ keep, key, evidence: keep ? ev : undefined })
    }
  }

  for (const d of decisions) {
    if (d.keep && !keptOrder.includes(d.key)) keptOrder.push(d.key)
  }

  // Respect maxSources and per-domain diversity cap (relaxing only if unique domains < minFloor)
  const cap = Math.max(0, maxSources)
  const domainLimit = maxPerDomain > 0 ? maxPerDomain : Number.POSITIVE_INFINITY
  const finalKeys: string[] = []
  const skippedForDomain: string[] = []
  const domainCounts = new Map<string, number>()

  for (const key of keptOrder) {
    if (finalKeys.length >= cap) break
    const src = byKey.get(key)
    const regDom = src ? registrableDomain(src.url) : ''
    const used = regDom ? (domainCounts.get(regDom) ?? 0) : 0
    if (regDom && used >= domainLimit) {
      skippedForDomain.push(key)
      continue
    }
    finalKeys.push(key)
    if (regDom) domainCounts.set(regDom, used + 1)
  }

  const minFloor = Math.min(5, cap)
  if (finalKeys.length < minFloor && skippedForDomain.length > 0) {
    for (const key of skippedForDomain) {
      if (finalKeys.length >= minFloor) break
      finalKeys.push(key)
    }
  }

  const numberByKey = new Map(finalKeys.map((k, i) => [k, i + 1]))

  // Track any model-authored numeric labels so stray bare [N] tokens can be stripped cleanly
  const modelNumericLabels = new Set<string>()
  for (const m of scanMarkdownWebLinks(answer)) {
    const label = m.label.trim()
    if (label.length > 0 && label.length <= 2 && isIntegerCitationLabel(label)) {
      modelNumericLabels.add(label)
    }
  }

  // Pass 2: rewrite answer with deterministic [N](#cite-cK) markers & populate citations + per-source claims
  const citations: Record<string, VerifiedCitation> = {}
  const claimsByKey = new Map<string, Record<string, ClaimEvidence>>()
  let di = 0
  let citeSeq = 0

  const outParts = segments.map((seg) => {
    const trimmed = seg.body.trim()
    const isOtherFence = /^```/.test(trimmed) && !/^```(?:report|markdown-report)\b/i.test(trimmed)
    if (isOtherFence) return seg.wrap(seg.body)
    let out = replaceMarkdownWebLinks(seg.body, (m, full) => {
      if (m.image) return full
      const d = decisions[di++]
      const marker = isCitationMarkerLabel(m.label, m.url, titles)
      const prose = marker ? '' : visibleLabel(m.label)
      if (!d || !d.keep || !d.evidence) return prose
      const n = numberByKey.get(d.key)
      if (!n) return prose
      const src = byKey.get(d.key)!
      const citationId = `c${++citeSeq}`
      const citationUrl = d.evidence.url || src.url
      const domain = domainOfUrl(citationUrl) || domainOfUrl(src.url)
      const ytMeta = pickYoutubeMeta(d.evidence, src)
      citations[citationId] = {
        citationId,
        sourceIndex: n,
        url: citationUrl,
        title: src.title || domain,
        domain,
        highlight: d.evidence.highlight,
        excerpt: d.evidence.excerpt,
        fragmentUrl: d.evidence.fragmentUrl,
        verified: true,
        ...ytMeta,
      }
      const perSource = claimsByKey.get(d.key) ?? {}
      perSource[citationId] = {
        excerpt: d.evidence.excerpt,
        highlight: d.evidence.highlight,
        fragmentUrl: d.evidence.fragmentUrl,
        verified: true,
        ...(d.evidence.url ? { url: d.evidence.url } : {}),
        ...ytMeta,
      }
      claimsByKey.set(d.key, perSource)
      return prose ? `${prose} [${n}](#cite-${citationId})` : `[${n}](#cite-${citationId})`
    })

    // Strip any stray bare [N] citation tokens that were not verified inline links
    if (modelNumericLabels.size > 0) {
      out = out.replace(STRICT_BARE, (full, group: string) => {
        const nums = group.split(',').map((x: string) => x.trim())
        if (nums.every((x: string) => modelNumericLabels.has(x))) return ''
        return full
      })
    }
    return seg.wrap(tidyAfterCitationRemoval(out))
  })

  const finalSources: T[] = finalKeys
    .filter((key) => {
      const c = claimsByKey.get(key)
      return c && Object.keys(c).length > 0
    })
    .map((key) => {
      const src = byKey.get(key)!
      const verifiedClaims = claimsByKey.get(key)!
      const first = Object.values(verifiedClaims)[0]
      const ytMeta = pickYoutubeMeta(first, src)
      return {
        ...src,
        url: first.url || src.url,
        excerpt: first.excerpt,
        highlight: first.highlight,
        fragmentUrl: first.fragmentUrl,
        verified: true,
        ...ytMeta,
        claims: verifiedClaims,
      }
    })

  return {
    text: outParts.join('').trimStart(),
    sources: finalSources,
    citations,
  }
}
