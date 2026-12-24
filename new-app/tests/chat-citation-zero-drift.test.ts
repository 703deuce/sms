import { describe, expect, it } from 'vitest'
import {
  addPassage,
  applyVerifiedCitations,
  cleanPassageText,
  extractCitationOccurrences,
  normalizeEvidenceUrl,
  verifyVerbatimQuoteInPassages,
  type StrictCitationSource,
} from '@/lib/source-evidence'
import {
  selectVerifierPassage,
  verifyFreeChatCitations,
  type VerifierBatchDecision,
  type VerifierBatchInput,
} from '@/lib/server/citation-verifier'

describe('Chat Citations Zero-Drift (RC-1..RC-6 + deterministic citationId contract)', () => {
  it('RC-2: extracts table-cell row subject entity + column header + full row context', () => {
    const md = [
      '## 3-Row Hybrid SUV Comparison',
      '',
      '| Model | Starting Price | Fuel Economy |',
      '| --- | --- | --- |',
      '| **2026 Hyundai Santa Fe Hybrid** | $36,400 [1](https://cars.example/santafe) | 34 MPG combined [2](https://cars.example/santafe) |',
      '| **2026 Kia Sorento Hybrid** | $38,690 | 34 MPG combined [3](https://cars.example/sorento) |',
    ].join('\n')

    const occs = extractCitationOccurrences(md)
    expect(occs).toHaveLength(3)

    expect(occs[0].isTableCell).toBe(true)
    expect(occs[0].tableRowSubject).toBe('2026 Hyundai Santa Fe Hybrid')
    expect(occs[0].tableColumnHeader).toBe('Starting Price')
    expect(occs[0].claimWithContext).toContain('Subject: 2026 Hyundai Santa Fe Hybrid')
    expect(occs[0].claimWithContext).toContain('Column: Starting Price')
    expect(occs[0].claimWithContext).toContain('$36,400')

    expect(occs[1].isTableCell).toBe(true)
    expect(occs[1].tableRowSubject).toBe('2026 Hyundai Santa Fe Hybrid')
    expect(occs[1].tableColumnHeader).toBe('Fuel Economy')
    expect(occs[1].claimWithContext).toContain('Subject: 2026 Hyundai Santa Fe Hybrid')
    expect(occs[1].claimWithContext).toContain('34 MPG combined')

    expect(occs[2].isTableCell).toBe(true)
    expect(occs[2].tableRowSubject).toBe('2026 Kia Sorento Hybrid')
    expect(occs[2].tableColumnHeader).toBe('Fuel Economy')
    expect(occs[2].claimWithContext).toContain('Subject: 2026 Kia Sorento Hybrid')
  })

  it('RC-1 & RC-5: deterministically rejects CTA buttons, bare product headings, and FAQ questions', () => {
    const url = 'https://reviews.example/vacuums'
    const passage =
      'Roborock Q10 S5+ . $369Read the full test ↓ . Is Wi-Fi 7 backward compatible with older devices? Yes, Wi-Fi 7 routers work with older Wi-Fi 6 and Wi-Fi 5 clients without replacing them.'

    expect(verifyVerbatimQuoteInPassages('Roborock Q10 S5+ .', [passage], url, 'The Roborock Q10 S5+ costs $300.')).toBeNull()
    expect(verifyVerbatimQuoteInPassages('$369Read the full test ↓ .', [passage], url, 'The desk costs $369.')).toBeNull()
    expect(
      verifyVerbatimQuoteInPassages(
        'Is Wi-Fi 7 backward compatible with older devices?',
        [passage],
        url,
        'Wi-Fi 7 routers remain backward compatible with older devices.',
      ),
    ).toBeNull()

    const ok = verifyVerbatimQuoteInPassages(
      'Yes, Wi-Fi 7 routers work with older Wi-Fi 6 and Wi-Fi 5 clients without replacing them.',
      [passage],
      url,
      'Wi-Fi 7 routers remain backward compatible with older devices.',
    )
    expect(ok).not.toBeNull()
    expect(ok!.verified).toBe(true)
    expect(ok!.excerpt).toContain(ok!.highlight)
    expect(ok!.fragmentUrl).toContain('#:~:text=')
  })

  it('Anti-hallucination gate: rejects paraphrased or fabricated quotes even if AI returns verified:true', async () => {
    const url = 'https://finance.example/roth-ira'
    const answer = 'For 2026, the Roth IRA contribution limit is $7,500 for individuals under 50 [1](https://finance.example/roth-ira).'
    const passages = new Map<string, string[]>()
    addPassage(
      passages,
      normalizeEvidenceUrl(url),
      'The IRS announced that for tax year 2026, the annual IRA contribution limit rises to $7,500 for savers under age 50, with an additional $1,100 catch-up contribution for those 50 and older.',
    )

    const sources: StrictCitationSource[] = [{ title: '2026 IRA Limits', url, domain: 'finance.example' }]

    const hallucinated = await verifyFreeChatCitations({
      answer,
      candidateSources: sources,
      rawPassagesByUrl: passages,
      maxSources: 8,
      skipBackfill: true,
      verifierFn: async () =>
        new Map<number, VerifierBatchDecision>([
          [0, { verified: true, verbatimQuote: 'In 2026 you can contribute up to $7,500 to a Roth IRA if under 50.' }],
        ]),
    })
    expect(hallucinated.sources).toHaveLength(0)
    expect(Object.keys(hallucinated.citations)).toHaveLength(0)
    expect(hallucinated.text).toBe('For 2026, the Roth IRA contribution limit is $7,500 for individuals under 50.')
    expect(hallucinated.text).not.toContain('#cite-')

    const verified = await verifyFreeChatCitations({
      answer,
      candidateSources: sources,
      rawPassagesByUrl: passages,
      maxSources: 8,
      skipBackfill: true,
      verifierFn: async () =>
        new Map<number, VerifierBatchDecision>([
          [
            0,
            {
              verified: true,
              verbatimQuote: 'for tax year 2026, the annual IRA contribution limit rises to $7,500 for savers under age 50',
            },
          ],
        ]),
    })
    expect(verified.text).toBe(
      'For 2026, the Roth IRA contribution limit is $7,500 for individuals under 50 [1](#cite-c1).',
    )
    expect(verified.sources).toHaveLength(1)
    expect(verified.citations.c1).toBeDefined()
    expect(verified.citations.c1.citationId).toBe('c1')
    expect(verified.citations.c1.sourceIndex).toBe(1)
    expect(verified.citations.c1.verified).toBe(true)
    expect(verified.citations.c1.excerpt).toContain(verified.citations.c1.highlight)
    expect(verified.citations.c1.fragmentUrl).toContain('#:~:text=')
    expect(verified.sources[0].claims?.c1?.verified).toBe(true)
    expect(verified.sources[0].claims?.c1?.highlight).toBe(verified.citations.c1.highlight)
  })

  it('RC-4 & RC-6: multiple citations to the same source get unique c1/c2 IDs; unverified snippet-only sources are dropped & remaining renumbered', async () => {
    const urlA = 'https://tech.example/wifi7'
    const urlB = 'https://meta-only.example/generic'
    const urlC = 'https://lab.example/benchmarks'

    const answer = [
      'Wi-Fi 7 adds 320 MHz channels on the 6 GHz band [1](https://tech.example/wifi7).',
      'Some vague claim from a meta-only snippet [2](https://meta-only.example/generic).',
      'Multi-Link Operation lets devices send traffic across 5 GHz and 6 GHz simultaneously [1](https://tech.example/wifi7).',
      'Real-world throughput reached 4.2 Gbps in lab testing [3](https://lab.example/benchmarks).',
    ].join(' ')

    const passages = new Map<string, string[]>()
    addPassage(
      passages,
      normalizeEvidenceUrl(urlA),
      'Wi-Fi 7 doubles channel width to 320 MHz in the 6 GHz spectrum for higher peak speed. Multi-Link Operation (MLO) enables compatible clients to transmit and receive across 5 GHz and 6 GHz links at the same time.',
    )
    addPassage(
      passages,
      normalizeEvidenceUrl(urlB),
      'Welcome to our 2026 buying guide covering routers, laptops, and smart home gear.',
    )
    addPassage(
      passages,
      normalizeEvidenceUrl(urlC),
      'In our controlled lab benchmark at 15 feet, the Wi-Fi 7 router sustained 4.2 Gbps real-world throughput.',
    )

    const sources: StrictCitationSource[] = [
      { title: 'Wi-Fi 7 Explained', url: urlA, domain: 'tech.example' },
      { title: '2026 Buying Guide', url: urlB, domain: 'meta-only.example' },
      { title: 'Lab Benchmarks', url: urlC, domain: 'lab.example' },
    ]

    let capturedInput: VerifierBatchInput | null = null
    const res = await verifyFreeChatCitations({
      answer,
      candidateSources: sources,
      rawPassagesByUrl: passages,
      maxSources: 8,
      skipBackfill: true,
      verifierFn: async (input) => {
        capturedInput = input
        return new Map<number, VerifierBatchDecision>([
          [0, { verified: true, verbatimQuote: 'Wi-Fi 7 doubles channel width to 320 MHz in the 6 GHz spectrum for higher peak speed.' }],
          [1, { verified: false, verbatimQuote: '' }],
          [
            2,
            {
              verified: true,
              verbatimQuote:
                'Multi-Link Operation (MLO) enables compatible clients to transmit and receive across 5 GHz and 6 GHz links at the same time.',
            },
          ],
          [3, { verified: true, verbatimQuote: 'In our controlled lab benchmark at 15 feet, the Wi-Fi 7 router sustained 4.2 Gbps real-world throughput.' }],
        ])
      },
    })

    expect(capturedInput).not.toBeNull()
    expect(Object.keys(capturedInput!.sources)).toHaveLength(3)
    expect(capturedInput!.claims).toHaveLength(4)

    expect(res.sources.map((s) => s.url)).toEqual([urlA, urlC])
    expect(res.text).toContain('[1](#cite-c1)')
    expect(res.text).toContain('[1](#cite-c2)')
    expect(res.text).toContain('[2](#cite-c3)')
    expect(res.text).not.toContain('meta-only.example')
    expect(res.text).toContain('Some vague claim from a meta-only snippet.')

    expect(res.citations.c1.sourceIndex).toBe(1)
    expect(res.citations.c2.sourceIndex).toBe(1)
    expect(res.citations.c1.highlight).not.toBe(res.citations.c2.highlight)
    expect(res.citations.c3.sourceIndex).toBe(2)

    expect(Object.keys(res.sources[0].claims ?? {})).toEqual(['c1', 'c2'])
    expect(Object.keys(res.sources[1].claims ?? {})).toEqual(['c3'])
  })

  it('selectVerifierPassage includes embedding-ranked chunks from long pages (rank order, not keywords)', () => {
    const filler = 'General background paragraph about automotive manufacturing and dealership networks. '.repeat(8)
    const needle =
      'The 2026 Hyundai Santa Fe Hybrid achieves an EPA-estimated 34 MPG combined with front-wheel drive.'
    const rankedChunks = [filler, needle, filler]
    const selected = selectVerifierPassage(rankedChunks, ['Subject: 2026 Hyundai Santa Fe Hybrid | Claim: 34 MPG combined'], 3500)
    expect(selected.length).toBeLessThanOrEqual(3600)
    expect(selected).toContain('34 MPG combined')
    expect(selected).toContain('embedding rank 1')
  })

  it('preserves fenced code blocks and strips unverified citations cleanly when verifier fails closed', async () => {
    const url = 'https://docs.example/api'
    const fence = '```'
    const answer = 'Use the endpoint [1](https://docs.example/api).\n\n' + fence + 'ts\nconst x = "[1](https://docs.example/api)"\n' + fence
    const passages = new Map<string, string[]>()
    addPassage(passages, normalizeEvidenceUrl(url), 'API documentation overview for developers.')

    const res = await verifyFreeChatCitations({
      answer,
      candidateSources: [{ title: 'API Docs', url, domain: 'docs.example' }],
      rawPassagesByUrl: passages,
      maxSources: 8,
      skipBackfill: true,
      verifierFn: async () => new Map(),
    })
    expect(res.sources).toHaveLength(0)
    expect(Object.keys(res.citations)).toHaveLength(0)
    expect(res.text).toContain('Use the endpoint.')
    expect(res.text).toContain('const x = "[1](https://docs.example/api)"')
  })

  it('applyVerifiedCitations respects maxSources and per-domain caps cleanly', () => {
    const answer =
      'Fact 1 [1](https://a.example/1). Fact 2 [2](https://a.example/2). Fact 3 [3](https://a.example/3). Fact 4 [4](https://b.example/1).'
    const sources: StrictCitationSource[] = [
      { title: 'A1', url: 'https://a.example/1', domain: 'a.example' },
      { title: 'A2', url: 'https://a.example/2', domain: 'a.example' },
      { title: 'A3', url: 'https://a.example/3', domain: 'a.example' },
      { title: 'B1', url: 'https://b.example/1', domain: 'b.example' },
    ]
    const ev = (url: string, h: string) => ({
      highlight: h,
      excerpt: h,
      fragmentUrl: url + '#:~:text=' + encodeURIComponent(h),
      verified: true as const,
    })
    const map = new Map([
      [0, ev('https://a.example/1', 'Verified fact one from source A1.')],
      [1, ev('https://a.example/2', 'Verified fact two from source A2.')],
      [2, ev('https://a.example/3', 'Verified fact three from source A3.')],
      [3, ev('https://b.example/1', 'Verified fact four from source B1.')],
    ])
    const out = applyVerifiedCitations(answer, sources, map, 2, 2)
    expect(out.sources).toHaveLength(2)
    expect(Object.keys(out.citations)).toEqual(['c1', 'c2'])
    expect(out.text).toContain('[1](#cite-c1)')
    expect(out.text).toContain('[2](#cite-c2)')
    expect(out.text).not.toContain('#cite-c3')
  })

  it('ReDoS guard: cleanPassageText handles 500+ consecutive dot/newline boundaries in < 50ms', () => {
    const t0 = Date.now()
    const nasty = 'Intro ' + ' . '.repeat(500) + '\n'.repeat(300) + 'Final sentence.'
    const out = cleanPassageText(nasty)
    expect(Date.now() - t0).toBeLessThan(50)
    expect(out).toContain('Intro')
    expect(out).toContain('Final sentence')
  })
})
