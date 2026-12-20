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
}

export type ClaimEvidence = {
  excerpt?: string
  highlight?: string
  fragmentUrl?: string
  verified: boolean
}

export function domainOfUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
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

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n)
      return code > 31 && code < 0x10ffff ? String.fromCodePoint(code) : ' '
    })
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
  let s = decodeEntities(raw)
  s = s
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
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
    .replace(/<[^>]+>/g, ' ')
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
    .replace(/(\s\.\s*){2,}/g, ' . ')
    .replace(/^(\s*\.\s*)+/, '')
    .replace(/(\s*\.\s*)+$/, '')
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
      // don't split decimals
      if (ch === '.' && /\d/.test(text[j - 1] ?? '') && /\d/.test(text[j + 1] ?? '')) continue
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
  return /^#{1,6}\s/.test(t) || /^(sources|results|citations|references)\s*:?\s*$/i.test(t) || /^query\s*:/i.test(t) || /^-{3,}$/.test(t)
}

/**
 * Extract URLs with their OWN verbatim text from web_search / web_fetch tool results.
 * Search results: each result block runs from its own "- [Title](url)" line until the next result
 * line (or a heading/blank separator), so text from Result B can never land in Result A.
 * Fetch results: the whole body belongs only to the fetched URL; links inside the page never
 * create passages for other URLs.
 */
export function extractSourcesWithSnippets(rawText: string, fetchedUrl?: string): ExtractedSourceSnippet[] {
  const results: ExtractedSourceSnippet[] = []
  const byNorm = new Map<string, ExtractedSourceSnippet>()

  const upsert = (url: string, title?: string, passage?: string) => {
    const cleanUrl = url.replace(/[),.;\]]+$/, '').trim()
    if (!/^https?:\/\//i.test(cleanUrl)) return
    const dom = domainOfUrl(cleanUrl)
    if (!dom || dom === '127.0.0.1' || dom === 'localhost') return
    const key = normalizeEvidenceUrl(cleanUrl)
    const cleanPass = passage && passage.trim() ? passage.trim().slice(0, 60000) : undefined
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

/** Merge a new passage into a per-URL list of passages (dedupe; never mixes URLs). */
export function addPassage(map: Map<string, string[]>, key: string, passage?: string) {
  if (!passage || passage.trim().length < 12) return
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

// ---------------------------------------------------------------------------
// Client-side: citing claim for one rendered inline citation
// ---------------------------------------------------------------------------

/**
 * Given the rendered text of the block (paragraph / list item / table row) that contains an inline
 * citation, and the citation's position in that text, return the citing claim — the sentence right
 * before the citation, or the sentence right after it when the citation opens the sentence.
 */
export function claimFromRenderedBlock(blockText: string, citeStart: number, citeEnd: number): string {
  const text = blockText
  let i = citeStart - 1
  while (i >= 0 && /[\s"'\u201d\u2019)\]*_]/.test(text[i])) i--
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
      if (ch === '.' && /\d/.test(text[j - 1] ?? '') && /\d/.test(text[j + 1] ?? '')) continue
      start = j + 1
      break
    }
  }
  let seg = text.slice(start, end)
  if (seg.replace(/[^a-z0-9]/gi, '').length < 3) {
    seg = text.slice(citeEnd).split('\n')[0]
  }
  return cleanPassageText(seg)
}

/** Find the per-citation evidence for a rendered claim; falls back to the source default only if it is verified for this claim. */
export function evidenceForRenderedClaim(source: SourceEvidenceItem, claim: string): ClaimEvidence {
  const plain = source.url.split('#')[0]
  const key = claimKey(claim)
  if (source.claims && key && source.claims[key]) return source.claims[key]
  if (source.claims && key) {
    // Loose lookup: the rendered claim may differ slightly (e.g. list numbering); accept a containment match.
    // Loose lookup: pick the closest-length containing claim, so a short table-cell claim
    // (e.g. "2.9% + 30¢") is not captured by an earlier, broader sentence that mentions it.
    let bestK: string | null = null
    let bestV: ClaimEvidence | null = null
    for (const [k, v] of Object.entries(source.claims)) {
      if (k.length >= 12 && (k.includes(key) || key.includes(k))) {
        if (bestK === null || Math.abs(k.length - key.length) < Math.abs(bestK.length - key.length)) {
          bestK = k
          bestV = v
        }
      }
    }
    if (bestV) return bestV
  }
  if (source.verified && source.highlight) {
    // Only reuse the source-level highlight if this claim's key facts are in it.
    const check = matchEvidenceForClaim(claim, source.highlight)
    if (check?.verified) {
      return { excerpt: source.excerpt, highlight: source.highlight, fragmentUrl: source.fragmentUrl, verified: true }
    }
    return { excerpt: source.excerpt, verified: false, fragmentUrl: plain }
  }
  return { excerpt: source.excerpt, verified: false, fragmentUrl: plain }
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
  claims?: Record<string, ClaimEvidence>
  excerpt?: string
  highlight?: string
  fragmentUrl?: string
  verified?: boolean
}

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

const STRICT_LINK = /(!?)\[([^\]\n]{0,200})\]\((https?:\/\/[^\s)]+)\)/g
const STRICT_BARE = /(?<![\]\)!])\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g

/**
 * Prose-label preservation (Gate 1 defect, Dec 19 2026): Muse sometimes writes the fact itself as the
 * link text, e.g. "self-serve at [2.9% + 30¢](url)" or a table cell "| [Interchange++](url) |".
 * Such a label is factual prose, not a citation chip: it must survive as plain text when the citation
 * is unverified (or still streaming), and stay in front of the numbered pill when it is verified.
 *
 * A label is a citation chip (safe to drop / replace by [n]) only when it is clearly a marker:
 * empty, a number, a "source" tag, a bare domain/hostname, a domain + short separator tag, or a
 * source/page title (the "[Title](URL)" form the model is told to cite with). Everything else is prose.
 */
const CHIP_SMALL_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'for', 'to', 'in', 'on', 'at', 'by', 'with', 'vs', 'vs.', 'from', 'per',
  'is', 'are', 'its', 'your', 'you', 'how', 'what', 'who', 'why', 'as', 'into', 'via', '&', '-', '–', '—', '|',
])

function labelHostForms(rawUrl: string): string[] {
  const host = domainOfUrl(rawUrl.replace(/[),.;\]]+$/, '')).toLowerCase()
  if (!host) return []
  const parts = host.split('.')
  const forms = new Set<string>([host])
  if (parts.length >= 2) forms.add(parts.slice(-2).join('.'))
  // registrable name without TLD, e.g. "swipesum" for swipesum.com
  if (parts.length >= 2) forms.add(parts[parts.length - 2])
  return [...forms]
}

function isCitationChipLabel(label: string, rawUrl: string): boolean {
  const t = label.replace(/[*_`]/g, '').trim()
  if (!t) return true
  // "1", "[1]", "(2)", "1, 2"
  if (/^[\[(]?\d{1,3}(?:\s*,\s*\d{1,3})*[\])]?$/.test(t)) return true
  // "source", "Source 1", "sources [2]"
  if (/^sources?(?:\s*[\[(]?\d{1,3}[\])]?)?$/i.test(t)) return true
  const hosts = labelHostForms(rawUrl)
  const bare = t.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '').toLowerCase()
  if (hosts.includes(bare)) return true
  // any bare domain / hostname label (e.g. "chargeflow.io", "docs.stripe.com/pricing")
  if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?$/i.test(bare)) return true
  // domain + short separator tag, e.g. "stripe.com · Pricing" (no sentence prose)
  const tag = bare.match(/^((?:[a-z0-9-]+\.)+[a-z]{2,})\s*[·•—–|-]+\s*(.{1,30})$/i)
  if (tag && tag[2].trim().split(/\s+/).length <= 4) return true

  // Factual signals: rates, money, percentages, "++" pricing models.
  const hasFactSymbol = /\d\s*%|%|¢|\$|€|£|\+\+/.test(t)
  const words = t.split(/\s+/).filter(Boolean)
  const titleSeparators = /\s[|–—-]\s|\||:\s/.test(t)
  if (hasFactSymbol) {
    // Page titles can quote a rate too ("Stripe Fee Calculator (2.9% + 30¢): What You Receive").
    if (titleSeparators || words.length > 8) return true
    return false
  }
  // Lowercase-leading labels are sentence fragments ("instant payouts", "funds within minutes").
  if (/^[a-z]/.test(t)) return false
  // Possessive prose ("Stripe's standard pricing").
  if (/[’']s\s+[a-z]/.test(t) && !titleSeparators) return false
  // Page/source titles: capitalized words (small connector words allowed).
  const significant = words.filter((w) => !CHIP_SMALL_WORDS.has(w.toLowerCase()))
  const capitalized = significant.filter((w) => /^[^a-z]/.test(w.replace(/^["'“‘(\[]+/, '')))
  if (significant.length === 0) return true
  return capitalized.length / significant.length >= 0.6
}

function tidyAfterCitationRemoval(s: string): string {
  return s
    .replace(/(\S)[ \t]+([,.;:!?])(?=\s|$)/g, '$1$2')
    .replace(/(\S)[ \t]+([,.;:!?])(?=[ \t])/g, '$1$2')
    .replace(/([^\s|])[ \t]{2,}(?=\S)/g, '$1 ')
    .replace(/[ \t]+\|/g, ' |')
    .replace(/\|[ \t]+/g, '| ')
}

/**
 * Enforce the strict citation rule on a final answer.
 *
 * `answer` is the answer with inline citation links (model-style [Title](url) or numbered [N](url)).
 * `sources` carry per-claim evidence (claims keyed by claimKey) built from the same answer text.
 * Returns the answer with every unverified inline citation removed, the filtered sources (only
 * sources that keep >= 1 verified inline citation, each verified with only its verified claims),
 * and the text renumbered so [N] equals the 1-based index in the returned sources.
 */
export function enforceStrictVerifiedCitations<T extends StrictCitationSource>(
  answer: string,
  sources: T[],
  maxSources = Number.POSITIVE_INFINITY,
): { text: string; sources: T[] } {
  if (!answer) return { text: answer, sources: [] }
  const byKey = new Map<string, T>()
  for (const s of sources) {
    const k = normalizeEvidenceUrl(s.url)
    if (!byKey.has(k)) byKey.set(k, s)
  }

  // Pass 1: decide each inline citation occurrence (outside fenced code) and record kept URLs in order.
  type Decision = { keep: boolean; key: string }
  const decisions: Decision[] = []
  const keptOrder: string[] = []
  const parts = answer.split(/(```[\s\S]*?```)/g)
  parts.forEach((part, pi) => {
    if (pi % 2 === 1) return
    for (const m of part.matchAll(STRICT_LINK)) {
      if (m[1] === '!') continue // image
      const url = m[3].replace(/[),.;\]]+$/, '')
      const key = normalizeEvidenceUrl(url)
      const src = byKey.get(key)
      let keep = false
      if (src?.claims) {
        const claim = cleanPassageText(stripCitations(segmentClaimBefore(part, m.index ?? 0)))
        const k = claimKey(claim)
        // Exact citing-sentence key only: a missing key means this occurrence was never verified.
        keep = Boolean(k) && isVerifiedClaimEvidence(src.claims[k])
      }
      decisions.push({ keep, key })
      if (keep && !keptOrder.includes(key)) keptOrder.push(key)
    }
  })

  const finalKeys = keptOrder.slice(0, Math.max(0, maxSources))
  const numberByKey = new Map(finalKeys.map((k, i) => [k, i + 1]))

  // Bare [N] groups: map the model's own numbering (numeric link labels) to URLs.
  const modelNumberToKey = new Map<string, string>()
  for (const m of answer.matchAll(STRICT_LINK)) {
    const label = m[2].trim()
    if (/^\d{1,2}$/.test(label)) {
      const key = normalizeEvidenceUrl(m[3].replace(/[),.;\]]+$/, ''))
      if (!modelNumberToKey.has(label)) modelNumberToKey.set(label, key)
    }
  }

  let di = 0
  const outParts = parts.map((part, pi) => {
    if (pi % 2 === 1) return part
    let out = part.replace(STRICT_LINK, (full, bang: string, label: string, rawUrl: string) => {
      if (bang === '!') return full
      const d = decisions[di++]
      const url = rawUrl.replace(/[),.;\]]+$/, '')
      const proseLabel = isCitationChipLabel(label, rawUrl) ? '' : label.trim()
      if (!d || !d.keep) return proseLabel
      const n = numberByKey.get(d.key)
      if (!n) {
        // Verified but beyond the source cap: keep it as an unnumbered plain source link label
        // (never an out-of-range numbered pill, never silently dropped although verified).
        const cleanLabel = label.trim()
        return cleanLabel && !/^\d{1,2}$/.test(cleanLabel) ? `[${cleanLabel}](${url})` : proseLabel
      }
      return proseLabel ? `${proseLabel} [${n}](${url})` : `[${n}](${url})`
    })
    out = out.replace(STRICT_BARE, (full, group: string) => {
      const nums = group.split(',').map((x) => x.trim())
      const mapped = nums.map((n) => modelNumberToKey.get(n)).filter((k): k is string => Boolean(k))
      if (!mapped.length) return full
      const resolved = mapped
        .map((k) => numberByKey.get(k))
        .filter((n): n is number => typeof n === 'number')
      return [...new Set(resolved)].map((n) => `[${n}](${byKey.get(finalKeys[n - 1])!.url})`).join('')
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

  return { text: outParts.join(''), sources: finalSources }
}

/** Remove every inline web citation link from streaming text (citations appear only after the strict gate, in `done`). */
export function stripStreamingCitationLinks(text: string): string {
  if (!text) return text
  const parts = text.split(/(```[\s\S]*?```)/g)
  const out = parts.map((part, pi) => {
    if (pi % 2 === 1) return part
    let s = part.replace(STRICT_LINK, (full, bang: string, label: string, rawUrl: string) =>
      bang === '!' || isCitationChipLabel(label, rawUrl) ? (bang === '!' ? full : '') : label.trim(),
    )
    // Hide a trailing, not-yet-complete citation link while it streams in.
    s = s.replace(/!?\[[^\]\n]{0,200}\](?:\([^)\n]*)?$/, (full) => (full.startsWith('!') ? full : ''))
    s = s.replace(/!?\[[^\]\n]{0,200}$/, (full) => (full.startsWith('!') ? full : ''))
    return tidyAfterCitationRemoval(s)
  })
  return out.join('')
}
