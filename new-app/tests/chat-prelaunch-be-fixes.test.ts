import { describe, expect, it } from 'vitest'
import {
  cleanPassageText,
  extractCitationOccurrences,
  stripHtmlToText,
  verifyVerbatimQuoteInPassages,
} from '@/lib/source-evidence'
import {
  htmlToCleanText,
  selectVerifierPassage,
  verifyFreeChatCitations,
  type CitationVerifierFn,
} from '@/lib/server/citation-verifier'
import {
  formatYoutubeTranscriptForPrompt,
  parseScrapingdogYoutubeTranscript,
} from '@/lib/server/free-chat-videos'
import {
  buildToolDoneActivity,
  formatCalculationActivitySummary,
} from '@/lib/server/free-chat'

describe('Pre-Launch Chat Back-End Fixes (BE-CHAT-01..04)', () => {
  describe('BE-CHAT-01: Multi-citation per-claim separation & truncated quote rejection', () => {
    it('separates claim from preceding paragraph context so multi-citation sources verify each claim independently', () => {
      const url = 'https://wjla.com/news/local/hayfield-investigation'
      const answer =
        `The investigation began after 14 transfers from Freedom and 17 from other schools totaled 31 new players [1](${url}). ` +
        `A judge temporarily paused the postseason ban on Nov. 15, 2024, allowing Hayfield back into the playoffs [1](${url}). ` +
        `Overton denied illegally recruiting any athletes and said every player was cleared by the VHSL [1](${url}).`

      const occs = extractCitationOccurrences(answer)
      expect(occs).toHaveLength(3)
      expect(occs[0].claim).toContain('31 new players')
      expect(occs[1].claim).toContain('Nov. 15, 2024')
      expect(occs[1].claim).not.toContain('31 new players')
      expect(occs[1].context).toContain('31 new players')
      expect(occs[2].claim).toContain('Overton denied illegally recruiting')
      expect(occs[2].claim).not.toContain('Nov. 15, 2024')
    })

    it('selectVerifierPassage includes document-order / embedding-ranked chunks for multi-citation sources', () => {
      const filler = 'Background context sentence about Fairfax County high school athletics and schedule details. '.repeat(45)
      const longDoc = [
        'The complaint stemmed from 14 transfers from Freedom and 17 other players totaling 31 new student-athletes.',
        filler,
        'On Nov. 15, 2024, a Fairfax County judge granted a temporary injunction pausing the VHSL postseason ban.',
        filler,
        'Coach Darryl Overton denied illegally recruiting players and maintained that every athlete was cleared by the VHSL.',
      ].join(' ')

      const selected = selectVerifierPassage([longDoc], [
        '14 transfers from Freedom and 17 from other schools totaled 31 new players',
        'A judge paused the postseason ban on Nov. 15, 2024',
        'Overton denied illegally recruiting and said every player was cleared by the VHSL',
      ])

      expect(selected).toContain('document-order segment')
      expect(selected).not.toContain('embedding rank')
      expect(selected).toContain('31 new student-athletes')
      expect(selected).toContain('temporary injunction pausing the VHSL postseason ban')
      expect(selected).toContain('denied illegally recruiting players')
    })

    it('passes claim and context as separate fields to verifier and strips unverified multi-use claims while keeping verified ones', async () => {
      const url = 'https://wjla.com/news/local/hayfield-investigation'
      const passage =
        'The complaint stemmed from 14 transfers from Freedom and 17 other players totaling 31 new student-athletes. ' +
        'On Nov. 15, 2024, a judge granted a temporary injunction pausing the VHSL postseason ban.'
      const rawPassages = new Map<string, string[]>([[url, [passage]]])
      const answer =
        `31 new football players transferred to Hayfield [1](${url}). ` +
        `A judge paused the postseason ban on Nov. 15, 2024 [1](${url}). ` +
        `Overton denied illegally recruiting any players [1](${url}).`

      const seenClaims: Array<{ id: number; claim: string; context?: string }> = []
      const mockVerifier: CitationVerifierFn = async (input) => {
        for (const c of input.claims) seenClaims.push({ id: c.id, claim: c.claim, context: c.context })
        const map = new Map()
        map.set(0, {
          verified: true,
          verbatimQuote: 'The complaint stemmed from 14 transfers from Freedom and 17 other players totaling 31 new student-athletes.',
        })
        map.set(1, {
          verified: true,
          verbatimQuote: 'On Nov. 15, 2024, a judge granted a temporary injunction pausing the VHSL postseason ban.',
        })
        map.set(2, { verified: false, verbatimQuote: '' })
        return map
      }

      const res = await verifyFreeChatCitations({
        answer,
        candidateSources: [{ title: 'WJLA', url, domain: 'wjla.com' }],
        rawPassagesByUrl: rawPassages,
        maxSources: 8,
        skipBackfill: true,
        verifierFn: mockVerifier,
      })

      expect(seenClaims).toHaveLength(3)
      expect(seenClaims[1].claim).not.toContain('31 new football players')
      expect(Object.keys(res.citations)).toEqual(['c1', 'c2'])
      expect(res.citations.c1.highlight).toContain('31 new student-athletes')
      expect(res.citations.c2.highlight).toContain('temporary injunction')
      expect(res.text).toContain('[1](#cite-c1)')
      expect(res.text).toContain('[1](#cite-c2)')
      expect(res.text).not.toContain('#cite-c3')
    })

    it('rejects mid-sentence truncated snippet fragments like "After weeks of tension between Ray J and"', () => {
      const snippet =
        'Dec 5, 2026 · Ray J and DeenTheGreat FINALLY run into each other after all the previous drama! After weeks of tension between Ray J and'
      const checked = verifyVerbatimQuoteInPassages(
        'After weeks of tension between Ray J and',
        [snippet],
        'https://www.youtube.com/watch?v=S-1xISp_jug',
        'Dec 5, 2026 heated in-person encounter after weeks of tension',
      )
      expect(checked).toBeNull()
    })
  })

  describe('BE-CHAT-02: Scrapingdog YouTube transcript parsing, double-entity decode, and prompt formatting', () => {
    it('parses Scrapingdog /youtube/transcripts JSON and decodes double-encoded HTML entities cleanly', () => {
      const payload = {
        transcripts: [
          { text: '&amp;gt;&amp;gt; Welcome to the keynote &amp;#39;26.', start: 12.4, duration: 3.2, lang: 'en' },
          { text: 'Today we are unveiling Trainium3 UltraServers for AI agents.', start: 75.8, duration: 4.5, lang: 'en' },
        ],
      }
      const segs = parseScrapingdogYoutubeTranscript(payload)
      expect(segs).toHaveLength(2)
      expect(segs[0].text).toBe(">> Welcome to the keynote '26.")
      expect(segs[0].startSec).toBe(12.4)
      expect(segs[1].text).toBe('Today we are unveiling Trainium3 UltraServers for AI agents.')
      expect(segs[1].startSec).toBe(75.8)

      const promptText = formatYoutubeTranscriptForPrompt({
        videoId: 'abc12345678',
        title: 'AI Keynote 2026',
        channel: 'AWS Events',
        thumbnailUrl: 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg',
        watchUrl: 'https://www.youtube.com/watch?v=abc12345678',
        segments: segs,
        plainText: segs.map((s) => s.text).join(' '),
        captionSource: 'scrapingdog',
      })
      expect(promptText).toContain('[00:12]')
      expect(promptText).toContain('[01:15]')
      expect(promptText).toContain('Trainium3 UltraServers')
    })
  })

  describe('BE-CHAT-03: Zero raw HTML/CSS leakage in SOURCE PASSAGE', () => {
    it('strips orphaned mid-tag HTML attributes & inline CSS like govdelivery x_MsoNormal', () => {
      const leaked =
        'class="x_MsoNormal" style="mso-line-height-rule: exactly; line-height: 125%; font-family: arial, helvetica, sans-serif; color: #000000; margin: 0 0 10px;">In June 2024, the Hayfield football scandal erupted in Fairfax County.'
      const cleaned = cleanPassageText(leaked)
      expect(cleaned).not.toContain('x_MsoNormal')
      expect(cleaned).not.toContain('xMsoNormal')
      expect(cleaned).not.toContain('mso-line-height-rule')
      expect(cleaned).not.toContain('font-family')
      expect(cleaned).not.toContain('style=')
      expect(cleaned).not.toContain('class=')
      expect(cleaned).toContain('In June 2024, the Hayfield football scandal erupted in Fairfax County')
    })

    it('cleanly extracts text from full HTML with <style>, <script>, comments, and > inside attributes', () => {
      const html = `
        <html><head><style>.x_MsoNormal { font-family: arial; color: #000; }</style><script>const x = 1 > 0;</script></head>
        <body>
          <nav>Home | About</nav>
          <!-- comment with <p>ignored</p> -->
          <p class="x_MsoNormal" data-expr="a > b" style="margin: 0;">In June 2024, the Hayfield football scandal erupted.</p>
          <p class="unclosed" style="color: red
        </body></html>
      `
      const text = htmlToCleanText(html)
      expect(text).toContain('In June 2024, the Hayfield football scandal erupted')
      expect(text).not.toContain('font-family')
      expect(text).not.toContain('const x')
      expect(text).not.toContain('Home | About')
      expect(text).not.toContain('data-expr')
      expect(text).not.toContain('unclosed')
      expect(stripHtmlToText('<p>Hello &amp;lt;b&amp;gt;world&amp;lt;/b&amp;gt;</p>')).toContain('Hello')
    })
  })

  describe('BE-CHAT-04: Clean plain-English Verified calculation SSE step (no raw JSON)', () => {
    it('formats JSON object/array outputs into plain English with zero braces or quotes', () => {
      expect(formatCalculationActivitySummary('31')).toBe('31')
      const s1 = formatCalculationActivitySummary('{"priceDiff":30,"sonyOz":8.82}')
      expect(s1).toBe('price diff: 30, sony oz: 8.82')
      expect(s1).not.toMatch(/[{}\[\]"]/)

      const s2 = formatCalculationActivitySummary(
        '{"pct":432.9,"nyISO":"2026-12-20T23:19:20.000Z","tokyoString":"Monday, Dec 21, 2026, 8:19 AM JST"}',
      )
      expect(s2).toContain('pct: 432.9')
      expect(s2).not.toMatch(/[{}\[\]"]/)

      const s3 = formatCalculationActivitySummary('{"boseWeightG":254,"weightDiffG":4,"batteryDiffHours":6,"son')
      expect(s3).toContain('bose weight g: 254')
      expect(s3).not.toMatch(/[{}\[\]"]/)

      const doneAct = buildToolDoneActivity(
        { id: 'c1', kind: 'thinking', label: 'Calculating…', done: false },
        { isCalc: true, calcRaw: '{"priceDiff":30,"sonyOz":8.82}', calcOk: true },
      )
      expect(doneAct.label).toBe('Verified calculation: price diff: 30, sony oz: 8.82')
    })
  })
})
