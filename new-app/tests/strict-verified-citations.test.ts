import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildFollowUps, extractInlineFollowUps, maxSourcesForDepth } from '../lib/server/free-chat'
import { normalizeFreeChatDepth } from '../lib/free-chat-types'
import { videoMatchesQuery } from '../lib/server/free-chat-videos'
import {
  addPassage,
  buildSourceEvidence,
  claimKey,
  domainOfUrl,
  enforceStrictVerifiedCitations,
  extractSourcesWithSnippets,
  extractTurnEvidence,
  findMarkdownWebLinks,
  isSyntheticToolControlText,
  isVerifiedClaimEvidence,
  normalizeEvidenceUrl,
  registrableDomain,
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
  const titles = new Map<string, string>()
  for (const t of tools) {
    if (t.tool !== 'web_search') continue
    for (const s of extractSourcesWithSnippets(t.text)) {
      const k = normalizeEvidenceUrl(s.url)
      if (s.title && !titles.has(k)) titles.set(k, s.title)
    }
  }
  const candidates: SourceEvidenceItem[] = []
  const seen = new Set<string>()
  for (const m of answer.matchAll(/\[[^\]\n]{0,200}\]\((https?:\/\/[^\s)]+)\)/g)) {
    const url = m[1].replace(/[),.;\]]+$/, '')
    const key = normalizeEvidenceUrl(url)
    if (seen.has(key)) continue
    seen.add(key)
    const domain = domainOfUrl(url)
    candidates.push({ title: titles.get(key) ?? domain, url, domain, ...buildSourceEvidence(url, map.get(key) ?? [], answer) })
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
    // Structural rule: '[Stripe Pricing]' is not this URL's fetched title, so the label stays as plain text.
    expect(text).toContain('Predictable blended pricing, fast signup, and low volume Stripe Pricing |')
    expect(text).not.toContain('](https://stripe.com/pricing)')
    expect(text).toContain('region, and payment method Adyen Pricing.')
    expect(text).toContain('custom pricing for larger businesses Stripe Pricing Adyen Pricing.')

    // adyen.com/pricing kept only for its verified claims.
    const adyen = sources.find((s) => normalizeEvidenceUrl(s.url) === normalizeEvidenceUrl('https://www.adyen.com/pricing'))!
    expect(adyen).toBeTruthy()
    expect(text).not.toMatch(/similar listings on its pricing page \[\d+\]/)
    expect(text).toContain('with the pass-through portion varying by card Adyen Pricing [3]')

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
    // '[Stripe]' is a citation marker only when it equals that URL's source title metadata.
    const stripeTitle = [{ url: 'https://stripe.com/pricing', title: 'Stripe' }]
    expect(stripStreamingCitationLinks('Fee is $15 [Stripe](https://stripe.com/pricing). Next', stripeTitle)).toBe('Fee is $15. Next')
    // Without title metadata a word label is visible text and stays as plain text (never deleted).
    expect(stripStreamingCitationLinks('Fee is $15 [Stripe](https://stripe.com/pricing). Next')).toBe('Fee is $15 Stripe. Next')
    expect(stripStreamingCitationLinks('Partial sentence [Str')).toBe('Partial sentence ')
    expect(stripStreamingCitationLinks('Partial [Stripe](https://str')).toBe('Partial ')
  })
})

/** Sentence right before the link at linkStart (same segmentation the gate uses for the citing claim). */
function claimBefore(text: string, linkStart: number): string {
  let i = linkStart - 1
  while (i >= 0 && /[\s"'\u201d\u2019)\]*_`]/.test(text[i])) i--
  if (i >= 0 && /[.!?]/.test(text[i])) i--
  let start = 0
  for (let j = i; j >= 0; j--) {
    const ch = text[j]
    if (ch === '\n') { start = j + 1; break }
    if ((ch === '.' || ch === '!' || ch === '?') && (j + 1 >= text.length || /\s/.test(text[j + 1] ?? ''))) {
      if (ch === '.' && /\d/.test(text[j - 1] ?? '') && /\d/.test(text[j + 1] ?? '')) continue
      start = j + 1
      break
    }
  }
  let seg = text.slice(start, i + 1).replace(/\[[^\]\n]*\]\([^)]*\)/g, ' ')
  seg = seg.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
  if (seg.replace(/[^a-z0-9]/gi, '').length < 3) {
    // citation opens the cell/sentence: gate falls back to following text; include the label itself
    seg = text.slice(linkStart).split('\n')[0].replace(/\[([^\]\n]*)\]\([^)]*\)/g, ' $1 ')
  }
  return seg
}

describe('Strict Citation Gate (prose link labels are preserved)', () => {
  const vUrl = 'https://verified.example/pricing'
  const uUrl = 'https://unverified.example/pricing'
  const ver = (u: string) => ({
    excerpt: 'Before sentence. Standard pricing applies to domestic cards. After sentence.',
    highlight: 'Standard pricing applies to domestic cards.',
    fragmentUrl: `${u}#:~:text=Standard%20pricing%20applies`,
    verified: true,
  })
  const unver = { excerpt: 'Neutral preview of the page.', verified: false }

  // Sources whose claim keys mirror the citing sentence the gate derives for each occurrence.
  function keyed(answer: string, url: string, ok: boolean): SourceEvidenceItem {
    const claims: Record<string, ReturnType<typeof ver> | typeof unver> = {}
    const re = /\[([^\]\n]{0,200})\]\((https?:\/\/[^\s)]+)\)/g
    for (const m of answer.matchAll(re)) {
      if (normalizeEvidenceUrl(m[2]) !== normalizeEvidenceUrl(url)) continue
      const claim = claimBefore(answer, m.index ?? 0)
      claims[claimKey(claim)] = ok ? ver(url) : unver
    }
    return { title: 'Pricing', url, domain: domainOfUrl(url), verified: ok, claims }
  }

  it('keeps a verified prose-labeled link as prose followed by its numbered citation', () => {
    const answer = `Stripe is predictable and self-serve at [2.9% + 30¢](${vUrl}), while others vary.`
    const out = enforceStrictVerifiedCitations(answer, [keyed(answer, vUrl, true)])
    expect(out.text).toBe(`Stripe is predictable and self-serve at 2.9% + 30¢ [1](${vUrl}), while others vary.`)
    expect(out.sources).toHaveLength(1)
    expect(out.sources[0].fragmentUrl).toContain('#:~:text=')
  })

  it('keeps an unverified prose-labeled link as plain prose with zero dropped words', () => {
    const answer = `Adyen is cheaper at scale because it charges [Interchange++](${uUrl}) instead of a blended flat rate.`
    const out = enforceStrictVerifiedCitations(answer, [keyed(answer, uUrl, false)])
    expect(out.text).toBe('Adyen is cheaper at scale because it charges Interchange++ instead of a blended flat rate.')
    expect(out.text).not.toContain('](')
    expect(out.sources).toEqual([])
  })

  it('never blanks or pill-onlys table cells that hold prose-labeled links', () => {
    const answer = [
      '|  | Stripe | Adyen |',
      '| :--- | :--- | :--- |',
      `| Standard online card pricing (US) | [2.9% + 30¢](${vUrl}) | [Interchange++](${uUrl}) |`,
    ].join('\n')
    const out = enforceStrictVerifiedCitations(answer, [keyed(answer, vUrl, true), keyed(answer, uUrl, false)])
    const row = out.text.split('\n')[2]
    expect(row).toBe(`| Standard online card pricing (US) | 2.9% + 30¢ [1](${vUrl}) | Interchange++ |`)
    for (const cell of row.split('|').slice(1, -1)) expect(cell.trim()).not.toBe('')
    expect(out.sources.map((s) => s.url)).toEqual([vUrl])
  })

  it('preserves prose labels with longer factual text and lowercase fragments', () => {
    const a1 = `Self-serve at [2.9% + 30¢ per successful domestic card transaction](${vUrl}), while Adyen charges [Interchange++ + 0.60% + $0.13 on Visa/Mastercard](${uUrl}) — varies.`
    const out = enforceStrictVerifiedCitations(a1, [keyed(a1, vUrl, true), keyed(a1, uUrl, false)])
    expect(out.text).toBe(
      `Self-serve at 2.9% + 30¢ per successful domestic card transaction [1](${vUrl}), while Adyen charges Interchange++ + 0.60% + $0.13 on Visa/Mastercard — varies.`,
    )
    const a2 = `Funds arrive via [instant payouts](${uUrl}) for eligible accounts.`
    expect(enforceStrictVerifiedCitations(a2, [keyed(a2, uUrl, false)]).text).toBe(
      'Funds arrive via instant payouts for eligible accounts.',
    )
  })

  it('strips empty / integer citation markers and title-metadata labels, and keeps every other label as plain text', () => {
    for (const chip of ['1', '']) {
      const a = `Disputes cost $15 [${chip}](https://stripe.com/pricing). Other text.`
      const out = enforceStrictVerifiedCitations(a, [keyed(a, 'https://stripe.com/pricing', false)])
      expect(out.text, `unverified marker [${chip}]`).toBe('Disputes cost $15. Other text.')
      expect(out.sources).toEqual([])
    }
    const titled = (a: string, url: string, ok: boolean, title: string) => ({ ...keyed(a, url, ok), title })
    for (const title of ['Stripe Pricing', 'Stripe Pricing & Fees | Simple, Transparent Pricing']) {
      const uv = `Disputes cost $15 [${title}](https://stripe.com/pricing). Other text.`
      expect(enforceStrictVerifiedCitations(uv, [titled(uv, 'https://stripe.com/pricing', false, title)]).text).toBe(
        'Disputes cost $15. Other text.',
      )
      const ok = `Disputes cost $15 [${title}](https://stripe.com/pricing).`
      expect(enforceStrictVerifiedCitations(ok, [titled(ok, 'https://stripe.com/pricing', true, title)]).text).toBe(
        'Disputes cost $15 [1](https://stripe.com/pricing).',
      )
    }
    const a3 = 'Disputes cost $15 [3](https://stripe.com/pricing).'
    expect(enforceStrictVerifiedCitations(a3, [keyed(a3, 'https://stripe.com/pricing', true)]).text).toBe(
      'Disputes cost $15 [1](https://stripe.com/pricing).',
    )
    // Domain / name labels are visible text, not markers: kept as plain text (no dangling sentences).
    for (const label of ['stripe.com', 'www.stripe.com', 'Source 1', 'source']) {
      const a = `Disputes cost $15 [${label}](https://stripe.com/pricing). Other text.`
      const out = enforceStrictVerifiedCitations(a, [keyed(a, 'https://stripe.com/pricing', false)])
      expect(out.text, `unverified label [${label}]`).toBe(`Disputes cost $15 ${label}. Other text.`)
    }
  })

  it('streaming keeps prose link labels as plain text while hiding citation chips', () => {
    expect(stripStreamingCitationLinks(`Stripe is self-serve at [2.9% + 30¢](${vUrl}), while Adyen charges [Interchange++](${uUrl}) instead.`)).toBe(
      'Stripe is self-serve at 2.9% + 30¢, while Adyen charges Interchange++ instead.',
    )
    expect(stripStreamingCitationLinks(`| [2.9% + 30¢](${vUrl}) | [Interchange++](${uUrl}) |`)).toBe('| 2.9% + 30¢ | Interchange++ |')
    expect(stripStreamingCitationLinks('Fee is $15 [stripe.com](https://stripe.com/pricing) [1](https://stripe.com/pricing). Next')).toBe(
      'Fee is $15 stripe.com. Next',
    )
  })

  it('leaves prose labels inside fenced code blocks untouched', () => {
    const a = 'Text.\n\n```\n[2.9% + 30¢](https://verified.example/pricing)\n```'
    expect(enforceStrictVerifiedCitations(a, []).text).toContain('[2.9% + 30¢](https://verified.example/pricing)')
    expect(stripStreamingCitationLinks(a)).toContain('[2.9% + 30¢](https://verified.example/pricing)')
  })

  it('never leaks sentence-case or headline source titles into the prose when they match the source title metadata', () => {
    const titles = [
      'Pricing for supported payment methods - Adyen',
      'Dispute timeframes',
      'Receive payouts from Stripe',
      'Adyen vs Stripe: Features, cost, pricing & more - Wise',
      'Stripe vs Adyen: At what exact volume does Stripe become an irresponsible choice? : r/fintechdev',
      'Does anyone here use Adyen? We use Stripe but are starting to consider options t... | Hacker News',
      'Stripe Fee Calculator (2.9% + 30¢): What You Receive',
    ]
    for (const title of titles) {
      const unver = `Adyen lists fees by payment method [${title}](${uUrl}). Next sentence.`
      const uSrc = { ...keyed(unver, uUrl, false), title }
      expect(enforceStrictVerifiedCitations(unver, [uSrc]).text, `unverified title [${title}]`).toBe(
        'Adyen lists fees by payment method. Next sentence.',
      )
      const ok = `Adyen lists fees by payment method [${title}](${vUrl}).`
      const vSrc = { ...keyed(ok, vUrl, true), title }
      expect(enforceStrictVerifiedCitations(ok, [vSrc]).text, `verified title [${title}]`).toBe(
        `Adyen lists fees by payment method [1](${vUrl}).`,
      )
      expect(stripStreamingCitationLinks(unver, [{ url: uUrl, title }]), `streaming title [${title}]`).toBe(
        'Adyen lists fees by payment method. Next sentence.',
      )
    }
  })
})

describe('Strict Citation Gate (structural marker rule: cf0fa932 live edge cases)', () => {
  const ver = (u: string) => ({
    excerpt: 'Before sentence. Defense material can be uploaded. After sentence.',
    highlight: 'Defense material can be uploaded.',
    fragmentUrl: `${u}#:~:text=Defense%20material`,
    verified: true,
  })
  const unver = { excerpt: 'Neutral preview of the page.', verified: false }

  function srcFor(answer: string, url: string, ok: boolean, title: string): SourceEvidenceItem {
    const claims: Record<string, ReturnType<typeof ver> | typeof unver> = {}
    for (const link of findMarkdownWebLinks(answer)) {
      if (link.image || normalizeEvidenceUrl(link.url) !== normalizeEvidenceUrl(url)) continue
      const at = answer.indexOf(`[${link.label}](${link.url}`)
      claims[claimKey(claimBefore(answer, at))] = ok ? ver(url) : unver
    }
    return { title, url, domain: domainOfUrl(url), verified: ok, claims }
  }

  const adyenDisputes = 'https://docs.adyen.com/risk-management/manage-disputes/'

  it('strips an unverified escaped-pipe title link inside a markdown table cell', () => {
    const answer = [
      '|  | Stripe | Adyen |',
      '| :--- | :--- | :--- |',
      `| **Process** | Guided response flow. | Upload defense material using the Handle chargeback button [Manage disputes \\| Adyen Docs](${adyenDisputes}). |`,
    ].join('\n')
    expect(answer).toContain('[Manage disputes \\| Adyen Docs](https://docs.adyen.com/risk-management/manage-disputes/)')
    const out = enforceStrictVerifiedCitations(answer, [srcFor(answer, adyenDisputes, false, 'Manage disputes | Adyen Docs')], 8)
    expect(out.text.split('\n')[2]).toBe(
      '| **Process** | Guided response flow. | Upload defense material using the Handle chargeback button. |',
    )
    expect(out.text).not.toContain('](')
    expect(out.sources).toEqual([])
  })

  it('turns a verified escaped-pipe title link inside a markdown table into its numbered citation', () => {
    const answer = `| **Process** | Upload defense material [Manage disputes \\| Adyen Docs](${adyenDisputes}). |`
    const out = enforceStrictVerifiedCitations(answer, [srcFor(answer, adyenDisputes, true, 'Manage disputes | Adyen Docs')], 8)
    expect(out.text).toBe(`| **Process** | Upload defense material [1](${adyenDisputes}). |`)
  })

  it('handles an escaped closing bracket inside a link label', () => {
    const answer = `See the guide [Disputes \\] overview \\| Adyen Docs](${adyenDisputes}). Next.`
    const out = enforceStrictVerifiedCitations(answer, [srcFor(answer, adyenDisputes, false, 'Disputes ] overview | Adyen Docs')])
    expect(out.text).toBe('See the guide. Next.')
  })

  it('keeps an inline domain mention as plain text (zero dangling "published at.")', () => {
    const pp = 'https://unverified.paypal.com'
    const answer = `PayPal charges 1.75%, and its consumer fee disclosures are published at [paypal.com](${pp}).`
    const out = enforceStrictVerifiedCitations(answer, [srcFor(answer, pp, false, 'paypal.com')])
    expect(out.text).toBe('PayPal charges 1.75%, and its consumer fee disclosures are published at paypal.com.')
    expect(stripStreamingCitationLinks(answer, [{ url: pp, title: 'paypal.com' }])).toBe(
      'PayPal charges 1.75%, and its consumer fee disclosures are published at paypal.com.',
    )
    const live = 'https://www.paypal.com/us/business/paypal-business-fees'
    const a2 = `Its consumer fee disclosures are published at [paypal.com](${live}).`
    expect(enforceStrictVerifiedCitations(a2, [srcFor(a2, live, false, 'PayPal Business Fees | PayPal US')]).text).toBe(
      'Its consumer fee disclosures are published at paypal.com.',
    )
  })

  it('never leaves a raw unnumbered markdown link to a verified source beyond the 8-source cap', () => {
    const urls = Array.from({ length: 10 }, (_, i) => `https://src${i + 1}.example/page`)
    const lines = urls.map(
      (u, i) => `Verified claim number ${i + 1} holds [${i < 8 ? i + 1 : 'Overflow title ' + (i + 1)}](${u}).`,
    )
    const answer = [...lines, `Overflow prose rate is [2.9% + 30¢](${urls[9]}).`, `| cell | [10](${urls[8]}) |`].join('\n')
    const sources = urls.map((u, i) => ({ ...srcFor(answer, u, true, i >= 8 ? `Overflow title ${i + 1}` : `Title ${i + 1}`) }))
    const out = enforceStrictVerifiedCitations(answer, sources, 8)
    expect(out.sources).toHaveLength(8)
    const listed = new Set(out.sources.map((x) => normalizeEvidenceUrl(x.url)))
    for (const m of out.text.matchAll(/\[[^\]\n]*\]\((https?:\/\/[^\s)]+)\)/g)) {
      expect(listed.has(normalizeEvidenceUrl(m[1])), `link ${m[0]} must point to a listed source`).toBe(true)
    }
    expect(out.text).not.toContain(urls[8])
    expect(out.text).not.toContain(urls[9])
    expect(out.text).toContain('Overflow prose rate is 2.9% + 30¢.')
    expect(out.text).toContain('Verified claim number 9 holds.')
    expect(assertEveryNumberedCitationVerified(out.text, out.sources)).toBe(8)
  })

  it('source-evidence.ts has no free-text chip/prose classification heuristic', () => {
    const code = fs.readFileSync(path.join(__dirname, '../lib/source-evidence.ts'), 'utf8')
    expect(code).not.toContain('isCitationChipLabel')
    expect(code).not.toContain('labelHostForms')
    expect(code).not.toContain('headline')
    expect(code).not.toContain('factSymbol')
  })

  it('enforces 2-tier source caps (speed/standard/balanced=12, deep=20) and retains >8 verified sources', () => {
    expect(normalizeFreeChatDepth('speed')).toBe('balanced')
    expect(normalizeFreeChatDepth('standard')).toBe('balanced')
    expect(normalizeFreeChatDepth('balanced')).toBe('balanced')
    expect(normalizeFreeChatDepth('deep')).toBe('deep')
    expect(maxSourcesForDepth('speed')).toBe(12)
    expect(maxSourcesForDepth('standard')).toBe(12)
    expect(maxSourcesForDepth('balanced')).toBe(12)
    expect(maxSourcesForDepth('deep')).toBe(20)

    const sources = Array.from({ length: 14 }, (_, idx) => {
      const n = idx + 1
      const url = `https://provider${n}.com/fees`
      const sentence = `Provider ${n} charges exactly ${(2 + n * 0.1).toFixed(1)}% plus ${10 + n} cents per domestic card transaction.`
      const ev = buildSourceEvidence(url, [sentence], `${sentence} [${n}](${url})`)
      return {
        title: `Provider ${n} Fees`,
        url,
        domain: `provider${n}.com`,
        ...ev,
      }
    })
    const answer = sources
      .map((s, idx) => `Provider ${idx + 1} charges exactly ${(2 + (idx + 1) * 0.1).toFixed(1)}% plus ${10 + (idx + 1)} cents per domestic card transaction. [${idx + 1}](${s.url})`)
      .join(' ')

    const balancedRes = enforceStrictVerifiedCitations(answer, sources, maxSourcesForDepth('balanced'))
    expect(balancedRes.sources).toHaveLength(12)
    expect(balancedRes.text).toContain('[12]')
    expect(balancedRes.text).not.toContain('[13]')

    const deepRes = enforceStrictVerifiedCitations(answer, sources, maxSourcesForDepth('deep'))
    expect(deepRes.sources).toHaveLength(14)
    expect(deepRes.text).toContain('[14]')
  })

  it('never stores synthetic harness control messages as URL passage evidence', () => {
    const msgs = [
      '[RESEARCH_BUDGET_REACHED] You have collected sufficient sources (8 sources). Stop calling web_search/web_fetch.',
      '[SEARCH_DEGRADED_STOP_RETRYING] Upstream search returned no additional results.',
      '[DOMAIN_FETCH_CAP] You already fetched 2 pages from stripe.com.',
      '[FETCH_SKIPPED_TRY_NEXT_URL] Could not retrieve usable text from https://paypal.com/fees.',
    ]
    for (const msg of msgs) {
      expect(isSyntheticToolControlText(msg)).toBe(true)
      expect(extractSourcesWithSnippets(msg, 'https://stripe.com/pricing')).toHaveLength(0)
      const map = new Map<string, string[]>()
      addPassage(map, 'https://stripe.com/pricing', msg)
      expect(map.size).toBe(0)
    }
  })
  it('enforces max 2 verified sources per registrable domain and cleanly strips the 3rd same-domain citation', () => {
    expect(registrableDomain('https://docs.stripe.com/payments')).toBe('stripe.com')
    expect(registrableDomain('https://support.stripe.com/questions/fees')).toBe('stripe.com')
    expect(registrableDomain('https://www.stripe.com/pricing')).toBe('stripe.com')
    expect(registrableDomain('https://news.bbc.co.uk/tech/article')).toBe('bbc.co.uk')
    expect(registrableDomain('https://squareup.com/us/en/payments/our-fees')).toBe('squareup.com')

    const defs = [
      { url: 'https://stripe.com/pricing', title: 'Stripe Pricing', sentence: 'Stripe standard online card processing costs 2.9% plus 30 cents.' },
      { url: 'https://docs.stripe.com/disputes', title: 'Stripe Disputes', sentence: 'Stripe charges a $15 dispute fee on lost chargebacks.' },
      { url: 'https://support.stripe.com/payouts', title: 'Stripe Payouts', sentence: 'Stripe Instant Payouts carry a 1% fee for eligible accounts.' },
      { url: 'https://www.adyen.com/pricing', title: 'Adyen Pricing', sentence: 'Adyen uses Interchange++ pricing with a $0.13 processing fee.' },
      { url: 'https://www.paypal.com/us/business/fees', title: 'PayPal Fees', sentence: 'PayPal standard online checkout costs 3.49% plus $0.49.' },
      { url: 'https://squareup.com/us/en/payments/our-fees', title: 'Square Fees', sentence: 'Square charges 2.6% plus 15 cents for in-person card taps.' },
      { url: 'https://www.nerdwallet.com/best/credit-card-processing', title: 'NerdWallet Review', sentence: 'NerdWallet compares merchant processing rates across providers.' },
      { url: 'https://www.forbes.com/advisor/business/payment-processors', title: 'Forbes Advisor', sentence: 'Forbes Advisor highlights transparent pricing for small businesses.' },
    ]

    const answer = defs.map((d, i) => `${d.sentence} [${i + 1}](${d.url})`).join(' ')
    const sources = defs.map((d) => {
      const ev = buildSourceEvidence(d.url, [d.sentence], answer)
      return { title: d.title, url: d.url, domain: domainOfUrl(d.url), ...ev }
    })

    const out = enforceStrictVerifiedCitations(answer, sources, 12, 2)
    // 8 inputs, 3 on stripe.com -> 3rd stripe.com URL (support.stripe.com) dropped, leaving 7 sources across 6 registrable domains
    expect(out.sources).toHaveLength(7)
    const regCounts = new Map<string, number>()
    for (const s of out.sources) {
      const rd = registrableDomain(s.url)
      regCounts.set(rd, (regCounts.get(rd) ?? 0) + 1)
    }
    expect(regCounts.get('stripe.com')).toBe(2)
    for (const [, count] of regCounts) expect(count).toBeLessThanOrEqual(2)
    // Dropped 3rd URL must not appear anywhere in final markdown, while its prose sentence stays intact
    expect(out.text).not.toContain('https://support.stripe.com/payouts')
    expect(out.text).toContain('Stripe Instant Payouts carry a 1% fee for eligible accounts.')
    expect(assertEveryNumberedCitationVerified(out.text, out.sources)).toBe(7)
  })
  it('filters unrelated foreign/off-topic videos and Shorts via structural rules', () => {
    expect(videoMatchesQuery('best carry-on suitcase under $300 Delta United', 'Två sekunder från att betala för mycket | Bästa.nu', 'Bästa.nu')).toBe(false)
    expect(videoMatchesQuery('best neighborhoods to stay in Lisbon for a first-time 4-day trip', 'Padhai karne ke liye Time hi kaha hai 🤧🤣 #shorts #funny #comedy #time', 'ShortsFun', 'https://www.youtube.com/shorts/abc12345678')).toBe(false)
    expect(videoMatchesQuery('best neighborhoods to stay in Lisbon for a first-time 4-day trip', 'Where to Stay in Lisbon: Best Neighborhoods for First-Time Visitors', 'Portugal Guide', 'https://www.youtube.com/watch?v=abc12345678')).toBe(true)
    expect(videoMatchesQuery('best carry-on suitcase under $300 Delta United', 'Best Carry-On Suitcase for Delta & United: Travelpro vs Monos', 'Pack Hacker', 'https://www.youtube.com/watch?v=def12345678')).toBe(true)
  })

  it('extracts contextual inline follow-ups and never emits generic product-review templates', () => {
    const raw = '## Alfama vs Baixa\nAlfama is historic.\n\n<!-- followups: ["Which Lisbon neighborhood is quietest at night?", "How much is a metro pass in Lisbon?", "Best day trips from Lisbon by train?"] -->'
    const extracted = extractInlineFollowUps(raw)
    expect(extracted.cleanAnswer).toBe('## Alfama vs Baixa\nAlfama is historic.')
    expect(extracted.followUps).toHaveLength(3)
    const chips = buildFollowUps('best neighborhoods to stay in Lisbon', extracted.cleanAnswer, [{ title: 'Lisbon', url: 'https://example.com', domain: 'example.com' }], 'web', null, extracted.followUps)
    expect(chips[0]).toBe('Which Lisbon neighborhood is quietest at night?')
    // Fallback without inline follow-ups uses headings only — never "latest pricing, specs, or release details"
    const fallbackChips = buildFollowUps('best neighborhoods to stay in Lisbon', '## Alfama vs Baixa\nAlfama is historic.', [{ title: 'Lisbon', url: 'https://example.com', domain: 'example.com' }], 'web', null)
    expect(fallbackChips).toEqual(['Tell me more about Alfama vs Baixa'])
    expect(fallbackChips.join(' ')).not.toContain('latest pricing, specs')
  })
})
