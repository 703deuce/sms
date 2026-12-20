/**
 * Deterministic per-citation binding for inline citation pills (Front-End).
 *
 * Back-End contract (locked Dec 20 2026):
 * - Every verified inline citation is emitted as `[N](#cite-cK)`.
 * - SSE `sources` & `done` events carry top-level
 *   `citations: Record<citationId, { citationId, sourceIndex, url, title, domain, highlight, excerpt, fragmentUrl, verified: true }>`.
 * - Persisted chats store the same evidence at `sources[i].claims[citationId]`
 *   (`{ excerpt, highlight, fragmentUrl, verified: true }`).
 *
 * The pill is bound to its citationId only — never to surrounding rendered text.
 * Lookups are plain string/property access (no free-text regex).
 */

import { domainOfUrl, type ClaimEvidence, type SourceEvidenceItem } from '@/lib/source-evidence'

export const CITATION_HREF_PREFIX = '#cite-'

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
}

export type CitationMap = Record<string, VerifiedCitation>

/** Source as persisted: `claims` may be keyed by citationId (new) or by legacy claim text. */
export type CitationSource = SourceEvidenceItem & {
  claims?: Record<string, ClaimEvidence>
}

/** `cK` from `#cite-cK`, or null when the href is not a deterministic citation anchor. */
export function citationIdFromHref(href: unknown): string | null {
  if (typeof href !== 'string') return null
  if (!href.startsWith(CITATION_HREF_PREFIX)) return null
  const id = href.slice(CITATION_HREF_PREFIX.length).trim()
  return id.length > 0 ? id : null
}

function nonEmpty(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0
}

/** A citation may be shown only when verified with a non-empty verbatim highlight. */
function isShowable(c: { verified?: boolean; highlight?: string } | undefined | null): boolean {
  return Boolean(c && c.verified === true && nonEmpty(c.highlight))
}

function plainUrl(url: string): string {
  const hash = url.indexOf('#')
  return hash >= 0 ? url.slice(0, hash) : url
}

/**
 * O(1) lookup: top-level `citations[citationId]` first, then `sources[i].claims[citationId]`.
 * Returns null when the id is unknown or not verified with a highlight (caller hides the pill).
 */
export function resolveVerifiedCitation(
  citationId: string,
  citations: CitationMap | undefined,
  sources: CitationSource[] | undefined,
): VerifiedCitation | null {
  const list = sources ?? []

  if (citations && Object.prototype.hasOwnProperty.call(citations, citationId)) {
    const top = citations[citationId] as Partial<VerifiedCitation> | undefined
    if (!isShowable(top) || !top) return null
    let idx = typeof top.sourceIndex === 'number' && top.sourceIndex >= 1 ? Math.floor(top.sourceIndex) : 0
    const url = nonEmpty(top.url) ? top.url : idx ? list[idx - 1]?.url ?? '' : ''
    if (!idx && url) {
      const found = list.findIndex((s) => s.url === url || plainUrl(s.url) === plainUrl(url))
      if (found >= 0) idx = found + 1
    }
    const src = idx ? list[idx - 1] : undefined
    const highlight = top.highlight as string
    return {
      citationId,
      sourceIndex: idx || 1,
      url: url || src?.url || '',
      title: nonEmpty(top.title) ? top.title : src?.title ?? '',
      domain: nonEmpty(top.domain) ? top.domain : src?.domain || domainOfUrl(url || src?.url || ''),
      highlight,
      excerpt: nonEmpty(top.excerpt) ? top.excerpt : highlight,
      fragmentUrl: nonEmpty(top.fragmentUrl) ? top.fragmentUrl : plainUrl(url || src?.url || ''),
      verified: true,
    }
  }

  for (let i = 0; i < list.length; i++) {
    const claims = list[i].claims
    if (!claims || !Object.prototype.hasOwnProperty.call(claims, citationId)) continue
    const claim = claims[citationId]
    if (!isShowable(claim)) return null
    const src = list[i]
    const highlight = claim.highlight as string
    return {
      citationId,
      sourceIndex: i + 1,
      url: src.url,
      title: src.title,
      domain: src.domain || domainOfUrl(src.url),
      highlight,
      excerpt: nonEmpty(claim.excerpt) ? claim.excerpt : highlight,
      fragmentUrl: nonEmpty(claim.fragmentUrl) ? claim.fragmentUrl : plainUrl(src.url),
      verified: true,
    }
  }

  return null
}

/** The popover/rail evidence item for one verified citation occurrence. */
export function citationToEvidenceItem(c: VerifiedCitation): SourceEvidenceItem {
  const highlight = c.highlight
  // The yellow <mark> needs the highlight to sit verbatim inside the excerpt.
  const excerpt = c.excerpt.includes(highlight) ? c.excerpt : highlight
  return {
    title: c.title || c.domain,
    url: c.url,
    domain: c.domain,
    excerpt,
    highlight,
    fragmentUrl: c.fragmentUrl,
    verified: true,
  }
}

/** Accept a citations payload only when it is a plain object. */
export function asCitationMap(value: unknown): CitationMap | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  return value as CitationMap
}
