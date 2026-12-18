/**
 * Shared Source Evidence types & pure matching utilities for both Free Chat (/chat)
 * and Regular Agent (/app). Safe for server and client bundles (zero Node-only imports).
 */

export type SourceEvidenceItem = {
  title: string
  url: string
  domain: string
  /** Verbatim surrounding context (typically 1 sentence before + matched sentence + 1 sentence after). */
  excerpt?: string
  /** Exact verbatim matched sentence inside excerpt to highlight visually. */
  highlight?: string
  /** Browser Text Fragment URL (url#:~:text=...) that auto-scrolls & highlights on Chrome/Safari. */
  fragmentUrl?: string
}

export function domainOfUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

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

export function cleanPassageText(raw: string): string {
  if (!raw) return ''
  let s = raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/[*_`~]+/g, '')
    .replace(/\s*\|\s*/g, '. ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  s = s.replace(/^(\.\.\.|…)\s*/, '').trim()
  return s
}

export function splitIntoSentences(text: string): string[] {
  const cleaned = cleanPassageText(text)
  if (!cleaned) return []
  const parts: string[] = []
  let start = 0
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]
    if ((ch === '.' || ch === '!' || ch === '?') && (i + 1 === cleaned.length || cleaned[i + 1] === ' ')) {
      const prev = i > 0 ? cleaned[i - 1] : ''
      const next = i + 2 < cleaned.length ? cleaned[i + 2] : ''
      if (ch === '.' && /\d/.test(prev) && /\d/.test(cleaned[i + 1] ?? '')) continue
      if (ch === '.' && prev.length === 1 && /[A-Z]/.test(prev) && (i < 2 || cleaned[i - 2] === ' ' || cleaned[i - 2] === '.')) continue
      const candidate = cleaned.slice(start, i + 1).trim()
      if (candidate.length >= 16 || i + 1 === cleaned.length) {
        if (candidate.length >= 10) parts.push(candidate)
        start = i + 1
      } else if (next && /[A-Z]/.test(next)) {
        if (candidate.length >= 8) parts.push(candidate)
        start = i + 1
      }
    }
  }
  const tail = cleaned.slice(start).trim()
  if (tail.length >= 12) parts.push(tail)
  if (parts.length === 0 && cleaned.length >= 10) return [cleaned]
  return parts
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'you', 'your', 'our', 'their', 'they', 'them', 'can', 'will', 'would', 'should',
  'could', 'about', 'into', 'over', 'after', 'before', 'between', 'under', 'also', 'more', 'most',
  'than', 'then', 'when', 'where', 'what', 'which', 'who', 'how', 'why', 'all', 'any', 'each',
  'some', 'such', 'only', 'just', 'very', 'been', 'being', 'does', 'did', 'done', 'per', 'use',
  'using', 'used', 'its', 'via', 'may', 'might', 'here', 'there', 'these', 'those', 'other',
])

function tokenizeForMatch(text: string): { words: Set<string>; numbers: Set<string> } {
  const words = new Set<string>()
  const numbers = new Set<string>()
  const lower = text.toLowerCase()
  const tokens = lower.match(/[a-z0-9][a-z0-9.%$¢€£+-]*/g) ?? []
  for (const tok of tokens) {
    const clean = tok.replace(/^[.,;:!?()\[\]]+|[.,;:!?()\[\]]+$/g, '')
    if (!clean) continue
    if (/\d/.test(clean)) {
      numbers.add(clean)
      const digits = clean.replace(/[^0-9.]/g, '')
      if (digits) numbers.add(digits)
    } else if (clean.length >= 3 && !STOPWORDS.has(clean)) {
      words.add(clean)
    }
  }
  return { words, numbers }
}

export function matchEvidenceForClaim(
  claimText: string,
  sourceText: string,
  maxExcerptChars = 650,
): { excerpt: string; highlight: string } | null {
  const sentences = splitIntoSentences(sourceText)
  if (sentences.length === 0) return null

  const claim = tokenizeForMatch(claimText)
  let bestIdx = 0
  let bestScore = -1

  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i]
    if (s.length < 24 && sentences.length > 1) continue
    const tok = tokenizeForMatch(s)
    let score = 0
    for (const n of claim.numbers) {
      if (tok.numbers.has(n)) score += 4
    }
    for (const w of claim.words) {
      if (tok.words.has(w)) score += 1.5
    }
    if (s.length >= 40 && s.length <= 280) score += 0.35
    if (score > bestScore) {
      bestScore = score
      bestIdx = i
    }
  }

  if (bestScore <= 0.5) {
    const firstGood = sentences.findIndex((s) => s.length >= 36)
    bestIdx = firstGood >= 0 ? firstGood : 0
  }

  const highlight = sentences[bestIdx].slice(0, 340).trim()
  const prev = bestIdx > 0 ? sentences[bestIdx - 1] : ''
  const next = bestIdx + 1 < sentences.length ? sentences[bestIdx + 1] : ''

  let excerpt = [prev, highlight, next].filter(Boolean).join(' ')
  if (excerpt.length > maxExcerptChars) {
    const budget = Math.max(0, maxExcerptChars - highlight.length - 6)
    const half = Math.floor(budget / 2)
    const trimPrev = prev ? (prev.length > half ? '…' + prev.slice(prev.length - half).trimStart() : prev) : ''
    const trimNext = next ? (next.length > half ? next.slice(0, half).trimEnd() + '…' : next) : ''
    excerpt = [trimPrev, highlight, trimNext].filter(Boolean).join(' ')
  }

  return { excerpt, highlight }
}

export function extractCitationContextFromAnswer(answerText: string, url: string): string {
  if (!answerText || !url) return ''
  const targetNorm = normalizeEvidenceUrl(url)
  const lines = answerText.split(/\n+/)
  for (const line of lines) {
    if (line.includes(url)) return cleanPassageText(line)
    const links = line.match(/https?:\/\/[^\s)\]>]+/g)
    if (links?.some((l) => normalizeEvidenceUrl(l) === targetNorm)) {
      return cleanPassageText(line)
    }
  }
  return cleanPassageText(answerText.slice(0, 500))
}

export function buildTextFragmentUrl(url: string, highlight?: string): string {
  if (!url || !/^https?:\/\//i.test(url)) return url
  if (!highlight) return url
  const clean = highlight
    .replace(/…|\.\.\./g, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (clean.length < 12) return url

  const words = clean.split(' ').filter(Boolean)
  let phrase = ''
  for (const w of words) {
    const next = phrase ? phrase + ' ' + w : w
    if (next.length > 92 && phrase.length >= 24) break
    phrase = next
    if (phrase.split(' ').length >= 11 && phrase.length >= 45) break
  }
  phrase = phrase.replace(/^[.,;:!?()\[\]"']+|[.,;:!?()\[\]"']+$/g, '').trim()
  if (phrase.length < 12) return url

  const base = url.split('#')[0]
  const encoded = encodeURIComponent(phrase).replace(/-/g, '%2D')
  return base + '#:~:text=' + encoded
}

export type ExtractedSourceSnippet = {
  url: string
  title?: string
  passage?: string
}

export function extractSourcesWithSnippets(rawText: string, fetchedUrl?: string): ExtractedSourceSnippet[] {
  const results: ExtractedSourceSnippet[] = []
  const byNorm = new Map<string, ExtractedSourceSnippet>()

  const upsert = (url: string, title?: string, passage?: string) => {
    const cleanUrl = url.replace(/[),.;\]]+$/, '').trim()
    if (!/^https?:\/\//i.test(cleanUrl)) return
    const dom = domainOfUrl(cleanUrl)
    if (!dom || dom === '127.0.0.1' || dom === 'localhost') return
    const key = normalizeEvidenceUrl(cleanUrl)
    const existing = byNorm.get(key)
    const cleanPass = passage ? cleanPassageText(passage).slice(0, 4000) : undefined
    if (!existing) {
      const entry: ExtractedSourceSnippet = {
        url: cleanUrl,
        title: title?.replace(/\s+/g, ' ').trim().slice(0, 120),
        passage: cleanPass,
      }
      byNorm.set(key, entry)
      results.push(entry)
    } else {
      if (!existing.title && title) existing.title = title.replace(/\s+/g, ' ').trim().slice(0, 120)
      if (cleanPass && (!existing.passage || cleanPass.length > existing.passage.length)) {
        existing.passage = cleanPass
      }
    }
  }

  if (fetchedUrl && /^https?:\/\//i.test(fetchedUrl)) {
    const titleMatch = rawText.match(/^#\s+(.{3,120})$/m) || rawText.match(/^Title:\s*(.{3,120})$/im)
    upsert(fetchedUrl, titleMatch?.[1], rawText)
  }

  try {
    const parsed = JSON.parse(rawText)
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.results)
        ? parsed.results
        : Array.isArray(parsed?.items)
          ? parsed.items
          : []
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

  const lines = rawText.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const mdMatch = line.match(/\[([^\]]{2,140})\]\((https?:\/\/[^\s)]+)\)/)
    if (mdMatch) {
      const label = mdMatch[1].trim()
      const url = mdMatch[2]
      const nextSnippet = [
        line.slice((mdMatch.index ?? 0) + mdMatch[0].length).trim(),
        lines[i + 1]?.trim() ?? '',
        lines[i + 2]?.trim() ?? '',
      ]
        .filter((l) => l && !/^https?:\/\//.test(l) && !/^\d+\.\s*\[/.test(l))
        .join(' ')
      upsert(url, /^\d+$/.test(label) ? undefined : label, nextSnippet || undefined)
      continue
    }
    const bareMatch = line.match(/https?:\/\/[^\s<>"'\])]+/)
    if (bareMatch) {
      const url = bareMatch[0]
      const prevTitle =
        i > 0 &&
        lines[i - 1].trim().length > 4 &&
        lines[i - 1].trim().length < 120 &&
        !lines[i - 1].includes('http')
          ? lines[i - 1].replace(/^[-*#\d.\s]+/, '').trim()
          : undefined
      const nextSnippet = [lines[i + 1]?.trim() ?? '', lines[i + 2]?.trim() ?? '']
        .filter((l) => l && !/^https?:\/\//.test(l))
        .join(' ')
      upsert(url, prevTitle, nextSnippet || undefined)
    }
  }

  return results
}

export function extractTurnEvidence(
  turnItems: Array<{ type: string; tool?: string; title?: string; text: string }>,
  answerText: string,
  maxSources = 8,
): SourceEvidenceItem[] {
  const passagesByNorm = new Map<string, { url: string; title: string; domain: string; passage: string }>()
  let lastFetchedUrl: string | undefined

  for (const item of turnItems) {
    if (item.type === 'action') {
      const urlMatch = item.text.match(/https?:\/\/[^\s<>"'\])]+/)
      if (urlMatch && /fetch|read|browse|open|web|curl/i.test((item.tool ?? '') + ' ' + (item.title ?? ''))) {
        lastFetchedUrl = urlMatch[0].replace(/[),.;\]]+$/, '')
      } else {
        lastFetchedUrl = undefined
      }
      continue
    }
    if (item.type === 'observation' && item.text) {
      const extracted = extractSourcesWithSnippets(item.text, lastFetchedUrl)
      lastFetchedUrl = undefined
      for (const s of extracted) {
        const key = normalizeEvidenceUrl(s.url)
        const domain = domainOfUrl(s.url)
        if (!domain) continue
        const prev = passagesByNorm.get(key)
        if (!prev) {
          passagesByNorm.set(key, {
            url: s.url,
            title: s.title || domain,
            domain,
            passage: s.passage || '',
          })
        } else {
          if (prev.title === prev.domain && s.title) prev.title = s.title
          if (s.passage && s.passage.length > prev.passage.length) prev.passage = s.passage
        }
      }
    }
  }

  const citedNorms = new Set<string>()
  for (const m of answerText.matchAll(/\[([^\]]{1,140})\]\((https?:\/\/[^\s)]+)\)/g)) {
    const label = m[1].trim()
    const url = m[2].replace(/[),.;\]]+$/, '')
    const domain = domainOfUrl(url)
    if (!domain || domain === '127.0.0.1' || domain === 'localhost') continue
    const key = normalizeEvidenceUrl(url)
    citedNorms.add(key)
    if (!passagesByNorm.has(key)) {
      passagesByNorm.set(key, {
        url,
        title: /^\d+$/.test(label) ? domain : label,
        domain,
        passage: '',
      })
    }
  }

  const entries = [...passagesByNorm.entries()]
    .filter(([key, val]) => citedNorms.has(key) || val.passage.length >= 40)
    .sort((a, b) => {
      const aCited = citedNorms.has(a[0]) ? 1 : 0
      const bCited = citedNorms.has(b[0]) ? 1 : 0
      if (aCited !== bCited) return bCited - aCited
      return (b[1].passage.length > 0 ? 1 : 0) - (a[1].passage.length > 0 ? 1 : 0)
    })
    .slice(0, maxSources)

  return entries.map(([, entry]) => {
    const claim = extractCitationContextFromAnswer(answerText, entry.url)
    const matched = entry.passage ? matchEvidenceForClaim(claim, entry.passage) : null
    const highlight = matched?.highlight
    return {
      title: entry.title,
      url: entry.url,
      domain: entry.domain,
      excerpt: matched?.excerpt,
      highlight,
      fragmentUrl: buildTextFragmentUrl(entry.url, highlight),
    }
  })
}
