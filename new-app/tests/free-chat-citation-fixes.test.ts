import { describe, expect, it } from 'vitest'
import {
  addPassage,
  applyVerifiedCitations,
  buildTextFragmentUrl,
  extractCitationOccurrences,
  freeChatCitationScanBodies,
  normalizeEvidenceUrl,
  paragraphTextForCitation,
  splitEmbeddingRankedPageChunks,
  stripSearchToolTrailerFromPassage,
  type StrictCitationSource,
  type VerbatimVerificationResult,
} from '@/lib/source-evidence'
import {
  buildVerifierPassageParts,
  selectVerifierPassage,
  splitVerifierPassageSlices,
  verifyFreeChatCitations,
  type VerifierBatchDecision,
} from '@/lib/server/citation-verifier'

describe('Free Chat citation fixes (Perplexity-style)', () => {
  it('paragraph claims keep U.S. abbreviations and decimals (no punctuation sentence split)', () => {
    const text =
      'The U.S. EPA set the 2026 limit at 3.5 µg/m³ for fine particles [1](https://example.com/epa).'
    const linkStart = text.indexOf('[1]')
    const claim = paragraphTextForCitation(text, linkStart)
    expect(claim).toContain('U.S.')
    expect(claim).toContain('3.5')
    expect(claim).toContain('µg/m³')
  })

  it('stripSearchToolTrailerFromPassage removes harness search trailers from passages', () => {
    const raw =
      'Nobel laureates listed for 2025. (Showing the first 10 sources. Refine the query for more.) Draw across multiple diverse sources above.'
    expect(stripSearchToolTrailerFromPassage(raw)).toBe('Nobel laureates listed for 2025.')
  })

  it('splitEmbeddingRankedPageChunks preserves harness rank order', () => {
    const body = 'Top ranked chunk about Tokyo population.\n\nSecond ranked chunk about wards count.'
    expect(splitEmbeddingRankedPageChunks(body)).toEqual([
      'Top ranked chunk about Tokyo population.',
      'Second ranked chunk about wards count.',
    ])
  })

  it('buildVerifierPassageParts labels backfilled page splits as document-order, not embedding rank', () => {
    const page = 'Intro paragraph about policy.\n\nSecond paragraph with unique claim text.\n\nThird closing paragraph.'
    const built = buildVerifierPassageParts([page], { embeddingRankOrder: false })
    expect(built.isEmbeddingRankOrder).toBe(false)
    expect(built.passage).toContain('document-order segment')
    expect(built.passage).not.toContain('embedding rank')
  })

  it('buildVerifierPassageParts never drops embedding-ranked chunks', () => {
    const ranked = Array.from({ length: 8 }, (_, i) => `Ranked chunk ${i + 1} unique token ${i}.`)
    const built = buildVerifierPassageParts(ranked, { embeddingRankOrder: true })
    expect(built.isEmbeddingRankOrder).toBe(true)
    expect(built.chunkCount).toBe(8)
    for (let i = 1; i <= 8; i++) {
      expect(built.passage).toContain(`Ranked chunk ${i} unique token`)
      expect(built.passage).toContain(`embedding rank ${i}`)
    }
    expect(splitVerifierPassageSlices(built.passage).join('')).toContain('Ranked chunk 8')
  })

  it('selectVerifierPassage includes embedding-ranked chunks in order (no keyword window scoring)', () => {
    const ranked = [
      'Chunk rank 1: opening census overview.',
      'Chunk rank 2: metro population was 14.27 million on Oct 1, 2025.',
      'Chunk rank 3: wards held 9.95 million residents.',
    ]
    const selected = selectVerifierPassage(ranked, ['9.95 million in wards'], true)
    expect(selected).toContain('embedding rank 1')
    expect(selected).toContain('embedding rank 3')
    expect(selected).toContain('14.27 million')
    expect(selected).toContain('9.95 million')
  })

  it('verifier can match a fact worded differently in a later embedding-ranked chunk', async () => {
    const url = 'https://tokyo.example/bureau'
    const passages = new Map<string, string[]>()
    addPassage(passages, normalizeEvidenceUrl(url), 'Intro and methodology for the annual survey.')
    addPassage(
      passages,
      normalizeEvidenceUrl(url),
      'The capital district counted roughly nine point nine five million people inside the twenty-three wards.',
    )
    const answer =
      'The 23 wards held about 9.95 million residents [1](https://tokyo.example/bureau).'
    const sources: StrictCitationSource[] = [{ title: 'Tokyo Bureau', url }]
    const out = await verifyFreeChatCitations({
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
              verbatimQuote: 'nine point nine five million people inside the twenty-three wards',
            },
          ],
        ]),
    })
    expect(out.sources).toHaveLength(1)
    expect(Object.keys(out.citations)).toHaveLength(1)
    expect(out.text).toContain('#cite-c')
  })

  it('applyVerifiedCitations stores every verified quote under one source claims map', () => {
    const url = 'https://tokyo.example/bureau'
    const answer =
      'Tokyo-to has 14.27 million residents [1](https://tokyo.example/bureau). The 23 wards count 9.95 million [1](https://tokyo.example/bureau).'
    const sources: StrictCitationSource[] = [{ title: 'Bureau', url }]
    const verified = new Map<number, VerbatimVerificationResult>([
      [
        0,
        {
          verified: true,
          highlight: '14.27 million residents',
          excerpt: 'Tokyo-to has 14.27 million residents versus other figures.',
          fragmentUrl: buildTextFragmentUrl(url, '14.27 million residents'),
          url,
        },
      ],
      [
        1,
        {
          verified: true,
          highlight: '9.95 million',
          excerpt: 'The 23 wards count 9.95 million within the prefecture.',
          fragmentUrl: buildTextFragmentUrl(url, '9.95 million'),
          url,
        },
      ],
    ])
    const applied = applyVerifiedCitations(answer, sources, verified, 12, 2)
    expect(applied.sources).toHaveLength(1)
    const claims = applied.sources[0]!.claims
    expect(claims && Object.keys(claims).length).toBe(2)
    expect(Object.values(claims!)[0]!.highlight).toBeTruthy()
    expect(Object.values(claims!)[1]!.highlight).toBeTruthy()
  })

  it('extractCitationOccurrences scans citations inside report fences', () => {
    const answer = [
      '```report',
      '# Canal History',
      'Construction began in 1904 [1](https://history.example/panama).',
      '```',
    ].join('\n')
    expect(freeChatCitationScanBodies(answer)).toHaveLength(1)
    const occs = extractCitationOccurrences(answer)
    expect(occs).toHaveLength(1)
    expect(occs[0]!.url).toContain('history.example')
    const applied = applyVerifiedCitations(
      answer,
      [{ title: 'History', url: occs[0]!.url }],
      new Map([
        [
          0,
          {
            verified: true,
            highlight: 'Construction began in 1904',
            excerpt: 'Construction began in 1904 under U.S. direction.',
            fragmentUrl: buildTextFragmentUrl(occs[0]!.url, 'Construction began in 1904'),
            url: occs[0]!.url,
          },
        ],
      ]),
      12,
      2,
    )
    expect(applied.text).toContain('#cite-c')
    expect(applied.text).toContain('```report')
    expect(applied.sources).toHaveLength(1)
  })
})