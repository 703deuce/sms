import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  addPassage,
  buildSourceEvidence,
  domainOfUrl,
  enforceStrictVerifiedCitations,
  extractSourcesWithSnippets,
  extractTurnEvidence,
  isVerifiedClaimEvidence,
  normalizeEvidenceUrl,
  stripStreamingCitationLinks,
  type SourceEvidenceItem,
} from '@/lib/source-evidence'

type Tool = { tool: string; args?: string; text: string }

function replayB3() {
  const tools: Tool[] = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/b3-tools.json'), 'utf8'))
  const map = new Map<string, string[]>()
  for (const t of tools) {
    if (t.tool !== 'web_search' && t.tool !== 'web_fetch') continue
    const fetched = t.tool === 'web_fetch' && t.args ? (JSON.parse(t.args).url as string) : undefined
    for (const s of extractSourcesWithSnippets(t.text, fetched)) addPassage(map, normalizeEvidenceUrl(s.url), s.passage)
  }
  const answer = tools.find((t) => t.tool === 'answer')!.text
  const candidates: SourceEvidenceItem[] = []
  const seen = new Set<string>()
  for (const m of answer.matchAll(/\[[^\]\n]{0,200}\]\((https?:\/\/[^\s)]+)\)/g)) {
    const url = m[1].replace(/[),.;\]]+$/, '')
    const key = normalizeEvidenceUrl(url)
    if (seen.has(key)) continue
    seen.add(key)
    const domain = domainOfUrl(url)
    candidates.push({ title: domain, url, domain, ...buildSourceEvidence(url, map.get(key) ?? [], answer) })
  }
  return { answer, candidates, map }
}

const LINK = /(!?)\[([^\]\n]{0,200})\]\((https?:\/\/[^\s)]+)\)/g

function assertEveryNumberedCitationVerified(text: string, sources: SourceEvidenceItem[]) {
  const byKey = new Map(sources.map((s, i) => [normalizeEvidenceUrl(s.url), { s, n: i + 1 }]))
  let numbered = 0
  for (const m of text.matchAll(LINK)) {
    if (m[1] === '!') continue
    const label = m[2].trim()
    if (!/^\d+$/.test(label)) continue // unnumbered overflow link labels are not numbered citations
    numbered++
    const hit = byKey.get(normalizeEvidenceUrl(m[3]))
    expect(hit, `numbered citation ${m[0]} must map to a listed source`).toBeTruthy()
    expect(Number(label)).toBe(hit!.n)
    const s = hit!.s
    expect(s.verified).toBe(true)
    expect(s.highlight?.trim()).toBeTruthy()
    expect(s.excerpt?.trim()).toBeTruthy()
    expect(s.fragmentUrl).toContain('#:~:text=')
    const verifiedClaims = Object.values(s.claims ?? {})
    expect(verifiedClaims.length).toBeGreaterThan(0)
    for (const c of verifiedClaims) expect(isVerifiedClaimEvidence(c)).toBe(true)
  }
  return numbered
}

describe('Strict Citation Gate (live-b3 regression)', () => {
  it('replay reproduces the live-b3 verification gaps before the gate', () => {
    const { candidates } = replayB3()
    const stripe = candidates.find((c) => c.url === 'https://stripe.com/pricing')!
    const adyen = candidates.find((c) => normalizeEvidenceUrl(c.url) === normalizeEvidenceUrl('https://www.adyen.com/pricing'))!
    expect(Object.values(stripe.claims ?? {}).filter((c) => c.verified).length).toBe(0)
    const adyenVerified = Object.values(adyen.claims ?? {}).filter((c) => c.verified).length
    expect(adyenVerified).toBeGreaterThan(0)
    expect(adyenVerified).toBeLessThan(Object.values(adyen.claims ?? {}).length)
  })

  it('strips every unverified inline citation, drops zero-verified sources, renumbers [1]..[k]', () => {
    const { answer, candidates } = replayB3()
    const { text, sources } = enforceStrictVerifiedCitations(answer, candidates, 8)

    // stripe.com/pricing had 0/2 verified claims -> omitted entirely, no citation left pointing at it.
    expect(sources.some((s) => normalizeEvidenceUrl(s.url) === normalizeEvidenceUrl('https://stripe.com/pricing'))).toBe(false)
    expect(text).not.toContain('](https://stripe.com/pricing)')

    // Prose is preserved where citations were removed.
    expect(text).toContain('Predictable blended pricing, fast signup, and low volume |')
    expect(text).toContain('region, and payment method.')
    expect(text).toContain('custom pricing for larger businesses.')

    // adyen.com/pricing kept only for its verified claims.
    const adyen = sources.find((s) => normalizeEvidenceUrl(s.url) === normalizeEvidenceUrl('https://www.adyen.com/pricing'))!
    expect(adyen).toBeTruthy()
    expect(text).not.toMatch(/similar listings on its pricing page \[\d+\]/)
    expect(text).toContain('with the pass-through portion varying by card [3]')

    const numbered = assertEveryNumberedCitationVerified(text, sources)
    expect(numbered).toBeGreaterThan(10)

    // Sequential numbering with no gaps, every source referenced by at least one numbered citation.
    const used = new Set([...text.matchAll(/\[(\d+)\]\(https?:/g)].map((m) => Number(m[1])))
    expect([...used].sort((a, b) => a - b)).toEqual(sources.map((_, i) => i + 1))
    expect(sources.length).toBeLessThanOrEqual(8)

    // No leftover spacing / punctuation damage.
    expect(text).not.toMatch(/\S {2,}\S/)
    expect(text).not.toMatch(/\s+[,.;:!?](\s|$)/)
  })

  it('Regular Agent turn evidence applies the same strict gate', () => {
    const { answer, map } = replayB3()
    const items: Array<{ type: string; text: string }> = []
    for (const [key, ps] of map) for (const p of ps) items.push({ type: 'observation', text: `- [x](${key}) — ${p}` })
    const sources = extractTurnEvidence(items, answer)
    for (const s of sources) {
      expect(s.verified).toBe(true)
      for (const c of Object.values(s.claims ?? {})) expect(c.verified).toBe(true)
    }
    expect(sources.some((s) => normalizeEvidenceUrl(s.url) === normalizeEvidenceUrl('https://stripe.com/pricing'))).toBe(false)
  })
})

describe('Strict Citation Gate (unit cases)', () => {
  const url = 'https://example.com/fees'
  const verified = {
    excerpt: 'Before sentence. The fee is $15 per dispute. After sentence.',
    highlight: 'The fee is $15 per dispute.',
    fragmentUrl: `${url}#:~:text=The%20fee%20is%20%2415%20per%20dispute`,
    verified: true,
  }
  const unverified = { excerpt: 'Neutral preview of the page.', verified: false, fragmentUrl: url }

  it('removes an unverified citation cleanly without damaging punctuation', () => {
    const answer = `Disputes cost $15 [1](${url}). Other text.`
    const src: SourceEvidenceItem = {
      title: 'Fees', url, domain: 'example.com', verified: false,
      claims: { 'disputes cost $15': unverified },
    }
    const out = enforceStrictVerifiedCitations(answer, [src])
    expect(out.text).toBe('Disputes cost $15. Other text.')
    expect(out.sources).toEqual([])
  })

  it('keeps a verified citation and numbers it', () => {
    const answer = `Disputes cost $15 [Fees](${url}).`
    const src: SourceEvidenceItem = {
      title: 'Fees', url, domain: 'example.com', verified: true,
      claims: { 'disputes cost $15': verified },
    }
    const out = enforceStrictVerifiedCitations(answer, [src])
    expect(out.text).toBe(`Disputes cost $15 [1](${url}).`)
    expect(out.sources).toHaveLength(1)
    expect(out.sources[0].verified).toBe(true)
  })

  it('treats a claim marked verified but missing highlight/excerpt/fragment as unverified', () => {
    const answer = `Disputes cost $15 [1](${url}).`
    const src: SourceEvidenceItem = {
      title: 'Fees', url, domain: 'example.com', verified: true, highlight: 'x', excerpt: 'y',
      claims: { 'disputes cost $15': { verified: true, highlight: '', excerpt: 'y', fragmentUrl: url } },
    }
    const out = enforceStrictVerifiedCitations(answer, [src])
    expect(out.text).toBe('Disputes cost $15.')
    expect(out.sources).toEqual([])
  })

  it('renumbers remaining sources sequentially when an earlier source is dropped', () => {
    const a = 'https://a.example/p'
    const b = 'https://b.example/p'
    const answer = `Alpha claim one [A](${a}). Beta costs $15 [B](${b}).`
    const sources: SourceEvidenceItem[] = [
      { title: 'A', url: a, domain: 'a.example', claims: { 'alpha claim one': unverified } },
      {
        title: 'B', url: b, domain: 'b.example',
        claims: { 'beta costs $15': { ...verified, fragmentUrl: `${b}#:~:text=Beta` } },
      },
    ]
    const out = enforceStrictVerifiedCitations(answer, sources)
    expect(out.text).toBe(`Alpha claim one. Beta costs $15 [1](${b}).`)
    expect(out.sources.map((s) => s.url)).toEqual([b])
  })

  it('does not touch links inside fenced code blocks or images', () => {
    const answer = 'Text.\n\n```\n[1](https://example.com/fees)\n```\n\n![alt](https://img.example/x.png)'
    const out = enforceStrictVerifiedCitations(answer, [])
    expect(out.text).toContain('[1](https://example.com/fees)')
    expect(out.text).toContain('![alt](https://img.example/x.png)')
  })

  it('streaming text never shows citation links before the strict gate', () => {
    expect(stripStreamingCitationLinks('Fee is $15 [Stripe](https://stripe.com/pricing). Next')).toBe('Fee is $15. Next')
    expect(stripStreamingCitationLinks('Partial sentence [Str')).toBe('Partial sentence ')
    expect(stripStreamingCitationLinks('Partial [Stripe](https://str')).toBe('Partial ')
  })
})
