import { describe, expect, it } from 'vitest'
import {
  buildYoutubeTimestampUrl,
  extractYoutubeVideoId,
  formatYoutubeTimestampLabel,
  youtubeThumbnailUrl,
} from '@/lib/source-evidence'
import { resolveVerifiedCitation } from '@/lib/citation-binding'
import {
  extractYoutubeCaptionTracksFromHtml,
  matchQuoteToYoutubeTimestamp,
  parseYoutubeJson3Transcript,
  extractYoutubeCaptionTracksFromPlayerResponse,
  fetchYoutubeTranscript,
  parseYoutubeTimedTextBody,
  parseYoutubeXmlTranscript,
  pickBestCaptionTrack,
  type YoutubeTranscriptData,
} from '@/lib/server/free-chat-videos'
import { attachYoutubeTranscriptMetadata, verifyFreeChatCitations, type CitationVerifierFn } from '@/lib/server/citation-verifier'
import {
  buildToolDoneActivity,
  buildToolStartActivity,
  buildVerifyActivity,
  buildYoutubeTranscriptDoneLabel,
  compactActivityText,
  type FreeChatSource,
} from '@/lib/server/free-chat'

describe('UX-005: YouTube URL, timestamp formatting & transcript parsing', () => {
  it('extracts 11-char video IDs structurally across YouTube URL shapes and rejects invalid URLs', () => {
    expect(extractYoutubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(extractYoutubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=42')).toBe('dQw4w9WgXcQ')
    expect(extractYoutubeVideoId('https://m.youtube.com/watch?v=abcDEF_12-9&feature=share')).toBe('abcDEF_12-9')
    expect(extractYoutubeVideoId('https://www.youtube.com/embed/abcDEF_12-9')).toBe('abcDEF_12-9')
    expect(extractYoutubeVideoId('https://www.youtube.com/live/abcDEF_12-9')).toBe('abcDEF_12-9')
    expect(extractYoutubeVideoId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(extractYoutubeVideoId('https://www.youtube.com/watch?v=short')).toBeNull()
    expect(extractYoutubeVideoId('not-a-url')).toBeNull()
  })

  it('formats timestamps cleanly as MM:SS and H:MM:SS and builds &t=<sec>s deep links', () => {
    expect(formatYoutubeTimestampLabel(0)).toBe('00:00')
    expect(formatYoutubeTimestampLabel(45.9)).toBe('00:45')
    expect(formatYoutubeTimestampLabel(252)).toBe('04:12')
    expect(formatYoutubeTimestampLabel(3852)).toBe('1:04:12')
    expect(buildYoutubeTimestampUrl('dQw4w9WgXcQ', 252)).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=252s')
    expect(buildYoutubeTimestampUrl('dQw4w9WgXcQ')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    expect(youtubeThumbnailUrl('dQw4w9WgXcQ')).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')
  })

  it('extracts captionTracks from ytInitialPlayerResponse and prefers manual English tracks', () => {
    const html = `<html><script>var ytInitialPlayerResponse = {"videoDetails":{"title":"Sony WH-1000XM5 vs Bose QC Ultra","author":"Tech Lab"},"captions":{"playerCaptionsTracklistRenderer":{"captionTracks":[{"baseUrl":"https://www.youtube.com/api/timedtext?v=1&lang=es","languageCode":"es"},{"baseUrl":"https://www.youtube.com/api/timedtext?v=1&lang=en&kind=asr","languageCode":"en","kind":"asr"},{"baseUrl":"https://www.youtube.com/api/timedtext?v=1&lang=en","languageCode":"en"}]}}};</script></html>`
    const extracted = extractYoutubeCaptionTracksFromHtml(html)
    expect(extracted.title).toBe('Sony WH-1000XM5 vs Bose QC Ultra')
    expect(extracted.channel).toBe('Tech Lab')
    expect(extracted.tracks).toHaveLength(3)
    const best = pickBestCaptionTrack(extracted.tracks)
    expect(best?.languageCode).toBe('en')
    expect(best?.kind).toBeUndefined()
  })

  it('parses JSON3 and XML timedtext payloads and maps verbatim quotes to exact timestamps', () => {
    const json3Segments = parseYoutubeJson3Transcript({
      events: [
        { tStartMs: 84_000, dDurationMs: 4_000, segs: [{ utf8: 'The Sony WH-1000XM5 lasts 30 hours with ANC turned on.' }] },
        { tStartMs: 252_000, dDurationMs: 5_000, segs: [{ utf8: 'Bose QuietComfort Ultra delivers 24 hours of battery life in our lab test.' }] },
      ],
    })
    expect(json3Segments).toHaveLength(2)
    expect(json3Segments[0].startSec).toBe(84)
    expect(json3Segments[1].startSec).toBe(252)

    const xmlSegments = parseYoutubeXmlTranscript(
      '<transcript><text start="12.4" dur="3.1">Welcome back &amp; thanks for watching.</text><text start="95.8" dur="4.0">Battery hits 30 hours at 50% volume.</text></transcript>',
    )
    expect(xmlSegments).toHaveLength(2)
    expect(xmlSegments[0].text).toBe('Welcome back & thanks for watching.')
    expect(xmlSegments[1].startSec).toBe(95.8)

    const hit = matchQuoteToYoutubeTimestamp(
      'Bose QuietComfort Ultra delivers 24 hours of battery life in our lab test.',
      json3Segments,
    )
    expect(hit).not.toBeNull()
    expect(hit?.startSec).toBe(252)
    expect(hit?.timestampLabel).toBe('04:12')

    const miss = matchQuoteToYoutubeTimestamp('This quote was never spoken in the video.', json3Segments)
    expect(miss).toBeNull()
  })
})

describe('UX-005: End-to-end YouTube timestamp citation verification (Strict Citation Rule)', () => {
  const sampleTranscript: YoutubeTranscriptData = {
    videoId: 'abcDEF_12-9',
    title: 'Sony WH-1000XM5 vs Bose QC Ultra Review',
    channel: 'SoundGuys',
    thumbnailUrl: 'https://i.ytimg.com/vi/abcDEF_12-9/hqdefault.jpg',
    watchUrl: 'https://www.youtube.com/watch?v=abcDEF_12-9',
    segments: [
      { startSec: 15, durationSec: 5, text: 'Today we are comparing two flagship travel headphones side by side.' },
      { startSec: 84, durationSec: 6, text: 'The Sony WH-1000XM5 reaches 30 hours of continuous playback with active noise cancelling enabled.' },
      { startSec: 150, durationSec: 5, text: 'Both pairs support multipoint Bluetooth and USB-C fast charging.' },
      { startSec: 252, durationSec: 6, text: 'The Bose QuietComfort Ultra measures 24 hours of battery life with ANC on in our standardized test.' },
      { startSec: 310, durationSec: 5, text: 'Overall comfort leans slightly toward Bose on long-haul flights.' },
    ],
    plainText:
      'Today we are comparing two flagship travel headphones side by side. The Sony WH-1000XM5 reaches 30 hours of continuous playback with active noise cancelling enabled. Both pairs support multipoint Bluetooth and USB-C fast charging. The Bose QuietComfort Ultra measures 24 hours of battery life with ANC on in our standardized test. Overall comfort leans slightly toward Bose on long-haul flights.',
  }

  it('emits verified YouTube transcript citations with distinct t=<sec>s deep links for multiple timestamps in one video', async () => {
    const ytUrl = 'https://www.youtube.com/watch?v=abcDEF_12-9'
    const answer =
      `Sony WH-1000XM5 delivers 30 hours of ANC battery life [1](${ytUrl}). Meanwhile, the Bose QuietComfort Ultra lasts 24 hours with ANC on [1](${ytUrl}).`

    const fetchEvents: Array<{ stage: string; videoId: string; found?: boolean }> = []
    const fakeVerifier: CitationVerifierFn = async () =>
      new Map([
        [
          0,
          {
            verified: true,
            verbatimQuote:
              'The Sony WH-1000XM5 reaches 30 hours of continuous playback with active noise cancelling enabled.',
          },
        ],
        [
          1,
          {
            verified: true,
            verbatimQuote:
              'The Bose QuietComfort Ultra measures 24 hours of battery life with ANC on in our standardized test.',
          },
        ],
      ])

    const result = await verifyFreeChatCitations({
      answer,
      candidateSources: [{ title: 'youtube.com', url: ytUrl, domain: 'youtube.com' }] as FreeChatSource[],
      rawPassagesByUrl: new Map(),
      maxSources: 8,
      skipBackfill: true,
      verifierFn: fakeVerifier,
      fetchYoutubeTranscriptFn: async (videoId) => (videoId === 'abcDEF_12-9' ? sampleTranscript : null),
      onYoutubeTranscriptFetch: (ev) => fetchEvents.push({ stage: ev.stage, videoId: ev.videoId, found: ev.found }),
    })

    expect(fetchEvents).toEqual([
      { stage: 'start', videoId: 'abcDEF_12-9', found: undefined },
      { stage: 'done', videoId: 'abcDEF_12-9', found: true },
    ])

    expect(result.text).toContain('[1](#cite-c1)')
    expect(result.text).toContain('[1](#cite-c2)')
    expect(result.sources).toHaveLength(1)

    const src = result.sources[0]
    expect(src.sourceType).toBe('youtube_transcript')
    expect(src.videoId).toBe('abcDEF_12-9')
    expect(src.channel).toBe('SoundGuys')
    expect(src.title).toBe('Sony WH-1000XM5 vs Bose QC Ultra Review')
    expect(src.thumbnailUrl).toBe('https://i.ytimg.com/vi/abcDEF_12-9/hqdefault.jpg')
    expect(src.timestampSec).toBe(84)
    expect(src.timestampLabel).toBe('01:24')
    expect(src.url).toBe('https://www.youtube.com/watch?v=abcDEF_12-9&t=84s')

    const c1 = result.citations.c1
    const c2 = result.citations.c2
    expect(c1.sourceType).toBe('youtube_transcript')
    expect(c1.timestampSec).toBe(84)
    expect(c1.timestampLabel).toBe('01:24')
    expect(c1.url).toBe('https://www.youtube.com/watch?v=abcDEF_12-9&t=84s')
    expect(c1.fragmentUrl).toContain('watch?v=abcDEF_12-9&t=84s#:~:text=')
    expect(c1.excerpt).toContain(c1.highlight)

    expect(c2.sourceType).toBe('youtube_transcript')
    expect(c2.timestampSec).toBe(252)
    expect(c2.timestampLabel).toBe('04:12')
    expect(c2.url).toBe('https://www.youtube.com/watch?v=abcDEF_12-9&t=252s')
    expect(c2.fragmentUrl).toContain('watch?v=abcDEF_12-9&t=252s#:~:text=')
    expect(c2.excerpt).toContain(c2.highlight)

    // Verify FE citation-binding resolves both from live citations map AND persisted sources[].claims
    const liveC2 = resolveVerifiedCitation('c2', result.citations, result.sources)
    expect(liveC2?.timestampSec).toBe(252)
    expect(liveC2?.timestampLabel).toBe('04:12')
    expect(liveC2?.channel).toBe('SoundGuys')

    const persistedC2 = resolveVerifiedCitation('c2', undefined, result.sources)
    expect(persistedC2?.timestampSec).toBe(252)
    expect(persistedC2?.timestampLabel).toBe('04:12')
    expect(persistedC2?.fragmentUrl).toContain('&t=252s#:~:text=')
  })

  it('enforces Strict Citation Rule: strips unverified or hallucinated YouTube transcript quotes and omits the source', async () => {
    const ytUrl = 'https://www.youtube.com/watch?v=abcDEF_12-9'
    const answer = `The headphones last 99 hours on a single charge [1](${ytUrl}).`

    const hallucinatingVerifier: CitationVerifierFn = async () =>
      new Map([[0, { verified: true, verbatimQuote: 'These headphones last 99 hours on a single charge.' }]])

    const result = await verifyFreeChatCitations({
      answer,
      candidateSources: [{ title: 'SoundGuys', url: ytUrl, domain: 'youtube.com' }] as FreeChatSource[],
      rawPassagesByUrl: new Map(),
      maxSources: 8,
      skipBackfill: true,
      verifierFn: hallucinatingVerifier,
      youtubeTranscriptsByVideoId: new Map([['abcDEF_12-9', sampleTranscript]]),
    })

    expect(result.sources).toHaveLength(0)
    expect(Object.keys(result.citations)).toHaveLength(0)
    expect(result.text).not.toContain('#cite-')
    expect(result.text).not.toContain('[1]')
    expect(result.text).toContain('99 hours on a single charge')
  })

  it('keeps web sources clean (no YouTube fields leaked) alongside verified YouTube sources', async () => {
    const webUrl = 'https://example.com/headphones-review'
    const ytUrl = 'https://www.youtube.com/watch?v=abcDEF_12-9'
    const answer = `The retail price is $399 [1](${webUrl}), and battery life hits 30 hours with ANC [2](${ytUrl}).`

    const rawPassagesByUrl = new Map<string, string[]>([
      [
        'https://example.com/headphones-review',
        ['Launch pricing was announced in May. The retail price is $399 in the United States. Shipping begins next week.'],
      ],
    ])

    const fakeVerifier: CitationVerifierFn = async () =>
      new Map([
        [0, { verified: true, verbatimQuote: 'The retail price is $399 in the United States.' }],
        [
          1,
          {
            verified: true,
            verbatimQuote:
              'The Sony WH-1000XM5 reaches 30 hours of continuous playback with active noise cancelling enabled.',
          },
        ],
      ])

    const result = await verifyFreeChatCitations({
      answer,
      candidateSources: [
        { title: 'Headphones Review', url: webUrl, domain: 'example.com' },
        { title: 'youtube.com', url: ytUrl, domain: 'youtube.com' },
      ] as FreeChatSource[],
      rawPassagesByUrl,
      maxSources: 8,
      skipBackfill: true,
      verifierFn: fakeVerifier,
      youtubeTranscriptsByVideoId: new Map([['abcDEF_12-9', sampleTranscript]]),
    })

    expect(result.sources).toHaveLength(2)
    expect(result.sources[0].sourceType).toBeUndefined()
    expect(result.sources[0].videoId).toBeUndefined()
    expect(result.sources[1].sourceType).toBe('youtube_transcript')
    expect(result.sources[1].timestampLabel).toBe('01:24')
  })
})

describe('UX-006: Query-aware SSE progress steps from live structured tool signals', () => {
  it('emits structured query-aware search start and completed steps (zero generic repetition)', () => {
    const start = buildToolStartActivity('s1', 'web_search', { query: 'Sony WH-1000XM5 vs Bose QC Ultra 2026' })
    expect(start).toEqual({
      id: 's1',
      kind: 'search',
      label: 'Searching "Sony WH-1000XM5 vs Bose QC Ultra 2026"…',
      detail: 'Sony WH-1000XM5 vs Bose QC Ultra 2026',
      query: 'Sony WH-1000XM5 vs Bose QC Ultra 2026',
      done: false,
    })

    const done = buildToolDoneActivity(start)
    expect(done).toEqual({
      id: 's1',
      kind: 'search',
      label: 'Searched "Sony WH-1000XM5 vs Bose QC Ultra 2026"',
      detail: 'Sony WH-1000XM5 vs Bose QC Ultra 2026',
      query: 'Sony WH-1000XM5 vs Bose QC Ultra 2026',
      done: true,
    })

    // Supports array queries arg and clean 72-char truncation
    const longQ = 'a'.repeat(90)
    const startLong = buildToolStartActivity('s2', 'search', { queries: [longQ] })
    expect(startLong.query).toBe(longQ)
    expect(startLong.label).toBe(`Searching "${compactActivityText(longQ, 72)}"…`)
  })

  it('emits domain-aware web fetch and YouTube transcript fetch steps', () => {
    const webStart = buildToolStartActivity('f1', 'web_fetch', { url: 'https://docs.stripe.com/payments/pricing' })
    expect(webStart.label).toBe('Reading docs.stripe.com…')
    expect(webStart.domain).toBe('docs.stripe.com')
    expect(buildToolDoneActivity(webStart).label).toBe('Read docs.stripe.com')

    const ytStart = buildToolStartActivity('f2', 'web_fetch', { url: 'https://www.youtube.com/watch?v=abcDEF_12-9' })
    expect(ytStart.label).toBe('Reading YouTube transcript…')
    expect(ytStart.domain).toBe('youtube.com')
    expect(buildToolDoneActivity(ytStart, { videoTitle: 'Sony WH-1000XM5 vs Bose QC Ultra', transcriptFound: true }).label).toBe(
      'Read YouTube transcript: Sony WH-1000XM5 vs Bose QC Ultra',
    )
  })

  it('humanizes server calculation and citation verification progress steps', () => {
    const calcStart = buildToolStartActivity('c1', 'calculate', { code: '19 + 12' })
    expect(calcStart.label).toBe('Verifying calculation…')
    expect(calcStart.done).toBe(false)

    const calcDone = buildToolDoneActivity(calcStart, { isCalc: true, calcRaw: '31', calcOk: true })
    expect(calcDone.label).toBe('Verified calculation: 31')
    expect(calcDone.done).toBe(true)

    const calcErr = buildToolDoneActivity(calcStart, { isCalc: true, calcRaw: 'Calculation error: div0', calcOk: false })
    expect(calcErr.label).toBe('Calculation tool returned an error')

    expect(buildVerifyActivity('start')).toEqual({
      id: 'verify',
      kind: 'thinking',
      label: 'Verifying citations…',
      done: false,
    })
    expect(buildVerifyActivity('done', 1).label).toBe('Verified 1 citation')
    expect(buildVerifyActivity('done', 4).label).toBe('Verified 4 citations')
    expect(buildVerifyActivity('done', 0).label).toBe('Checked citations')
  })
})

describe('Build Verifier fixes (0cd4be11 HOLD)', () => {
  const iosPlayerResponse = {
    playabilityStatus: { status: 'OK' },
    videoDetails: { videoId: 'jNQXAC9IVRw', title: 'Me at the zoo', author: 'jawed' },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [
          { baseUrl: 'https://www.youtube.com/api/timedtext?v=jNQXAC9IVRw&lang=de', languageCode: 'de' },
          { baseUrl: 'https://www.youtube.com/api/timedtext?v=jNQXAC9IVRw&lang=en', languageCode: 'en' },
        ],
      },
    },
  }

  it('Defect 1: extracts caption tracks, title and channel from an InnerTube iOS player response and parses JSON3/XML/srv3 bodies', () => {
    const info = extractYoutubeCaptionTracksFromPlayerResponse(iosPlayerResponse)
    expect(info.title).toBe('Me at the zoo')
    expect(info.channel).toBe('jawed')
    expect(info.playable).toBe(true)
    expect(info.tracks).toHaveLength(2)
    expect(pickBestCaptionTrack(info.tracks)?.languageCode).toBe('en')

    const json3 = parseYoutubeTimedTextBody(
      JSON.stringify({ events: [{ tStartMs: 1200, dDurationMs: 2160, segs: [{ utf8: 'All right, so here we are, in front of the elephants' }] }] }),
    )
    expect(json3).toEqual([{ startSec: 1.2, durationSec: 2.16, text: 'All right, so here we are, in front of the elephants' }])

    const xml = parseYoutubeTimedTextBody('<transcript><text start="12.616" dur="1.751">and that&#8217;s cool</text></transcript>')
    expect(xml[0].startSec).toBe(12.616)
    expect(xml[0].text).toBe('and that’s cool')

    const srv3 = parseYoutubeTimedTextBody('<timedtext><body><p t="4220" d="1180">This is a 3.</p><p t="6060" d="900">It<s t="10">&#39;s</s> sloppy</p></body></timedtext>')
    expect(srv3).toEqual([
      { startSec: 4.22, durationSec: 1.18, text: 'This is a 3.' },
      { startSec: 6.06, durationSec: 0.9, text: "It's sloppy" },
    ])
    expect(parseYoutubeTimedTextBody('')).toEqual([])
    expect(extractYoutubeCaptionTracksFromPlayerResponse({ playabilityStatus: { status: 'LOGIN_REQUIRED' } }).tracks).toEqual([])
  })

  it('Defect 1: fetchYoutubeTranscript uses InnerTube iOS player first and fetches the timedtext from its baseUrl', async () => {
    const calls: Array<{ url: string; method: string; ua: string }> = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const headers = (init?.headers ?? {}) as Record<string, string>
      calls.push({ url, method: init?.method ?? 'GET', ua: headers['User-Agent'] ?? '' })
      if (url.includes('/youtubei/v1/player')) {
        return new Response(JSON.stringify(iosPlayerResponse), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (url.includes('/api/timedtext') && url.includes('lang=en')) {
        return new Response(
          JSON.stringify({ events: [{ tStartMs: 1200, dDurationMs: 2000, segs: [{ utf8: 'All right, so here we are, in front of the elephants' }] }] }),
          { status: 200 },
        )
      }
      return new Response('', { status: 200 })
    }) as typeof fetch
    try {
      const tr = await fetchYoutubeTranscript('jNQXAC9IVRw')
      expect(tr).not.toBeNull()
      expect(tr?.captionSource).toBe('innertube_ios')
      expect(tr?.title).toBe('Me at the zoo')
      expect(tr?.channel).toBe('jawed')
      expect(tr?.segments).toHaveLength(1)
      expect(calls[0].url).toContain('/youtubei/v1/player')
      expect(calls[0].method).toBe('POST')
      expect(calls[0].ua.startsWith('com.google.ios.youtube/')).toBe(true)
      expect(calls.some((c) => c.url.includes('watch?v='))).toBe(false)
    } finally {
      globalThis.fetch = realFetch
    }
  })

  const transcript: YoutubeTranscriptData = {
    videoId: 'abcDEF_12-9',
    title: 'Headphone Review',
    channel: 'SoundGuys',
    thumbnailUrl: 'https://i.ytimg.com/vi/abcDEF_12-9/hqdefault.jpg',
    watchUrl: 'https://www.youtube.com/watch?v=abcDEF_12-9',
    segments: [
      { startSec: 84, durationSec: 6, text: 'The Sony WH-1000XM5 reaches 30 hours of continuous playback with active noise cancelling enabled.' },
    ],
    plainText: 'The Sony WH-1000XM5 reaches 30 hours of continuous playback with active noise cancelling enabled.',
  }

  it('Defect 2: a verified YouTube quote from snippet/description text stays a web citation (no youtube_transcript, no fake 00:00)', async () => {
    const ytUrl = 'https://www.youtube.com/watch?v=abcDEF_12-9'
    const key = 'https://youtube.com/watch?v=abcDEF_12-9'
    const snippet = 'Product description: this video covers the carrying case and the included USB-C charging cable in detail.'
    const answer = 'The video covers the carrying case and the included USB-C charging cable [1](' + ytUrl + ').'
    const verifier: CitationVerifierFn = async () =>
      new Map([[0, { verified: true, verbatimQuote: 'covers the carrying case and the included USB-C charging cable' }]])
    const result = await verifyFreeChatCitations({
      answer,
      candidateSources: [{ title: 'Headphone Review', url: ytUrl, domain: 'youtube.com' }] as FreeChatSource[],
      rawPassagesByUrl: new Map([[key, [snippet]]]),
      maxSources: 8,
      skipBackfill: true,
      verifierFn: verifier,
      youtubeTranscriptsByVideoId: new Map([['abcDEF_12-9', transcript]]),
    })
    expect(result.sources).toHaveLength(1)
    const c1 = result.citations.c1
    expect(c1.verified).toBe(true)
    expect(c1.highlight).toContain('carrying case')
    expect(c1.sourceType).toBeUndefined()
    expect(c1.timestampSec).toBeUndefined()
    expect(c1.timestampLabel).toBeUndefined()
    expect(c1.url).not.toContain('t=0s')
    expect(result.sources[0].sourceType).toBeUndefined()
    expect(result.sources[0].url).not.toContain('t=0s')

    const direct = attachYoutubeTranscriptMetadata(
      { highlight: 'covers the carrying case', excerpt: snippet, fragmentUrl: ytUrl + '#:~:text=covers', verified: true },
      transcript,
    )
    expect(direct.sourceType).toBeUndefined()
    expect(direct.url).toBeUndefined()
  })

  it('Defect 2: a quote that is genuinely in a transcript cue still gets the timestamped transcript citation', async () => {
    const ytUrl = 'https://www.youtube.com/watch?v=abcDEF_12-9'
    const answer = 'Sony lasts 30 hours with ANC enabled [1](' + ytUrl + ').'
    const verifier: CitationVerifierFn = async () =>
      new Map([[0, { verified: true, verbatimQuote: 'reaches 30 hours of continuous playback with active noise cancelling enabled' }]])
    const result = await verifyFreeChatCitations({
      answer,
      candidateSources: [{ title: 'youtube.com', url: ytUrl, domain: 'youtube.com' }] as FreeChatSource[],
      rawPassagesByUrl: new Map(),
      maxSources: 8,
      skipBackfill: true,
      verifierFn: verifier,
      youtubeTranscriptsByVideoId: new Map([['abcDEF_12-9', transcript]]),
    })
    expect(result.citations.c1.sourceType).toBe('youtube_transcript')
    expect(result.citations.c1.timestampSec).toBe(84)
    expect(result.citations.c1.url).toBe('https://www.youtube.com/watch?v=abcDEF_12-9&t=84s')
  })

  it('Defect 3: failed YouTube transcript fetch never reports "Read YouTube transcript"', () => {
    const start = buildToolStartActivity('f9', 'web_fetch', { url: 'https://www.youtube.com/watch?v=abcDEF_12-9' })
    expect(start.label).toBe('Reading YouTube transcript…')
    const failed = buildToolDoneActivity(start, { transcriptFound: false, videoTitle: 'Headphone Review' })
    expect(failed.label).toBe('No YouTube transcript available')
    expect(failed.done).toBe(true)
    const unknown = buildToolDoneActivity(start)
    expect(unknown.label).not.toContain('Read YouTube transcript')
    const ok = buildToolDoneActivity(start, { transcriptFound: true, videoTitle: 'Headphone Review' })
    expect(ok.label).toBe('Read YouTube transcript: Headphone Review')
    expect(buildYoutubeTranscriptDoneLabel(false)).toBe('No YouTube transcript available')
    expect(buildYoutubeTranscriptDoneLabel(true)).toBe('Read YouTube transcript')
  })

  it('Defect 3: verifier reports found:false for a cited YouTube video whose transcript is unavailable', async () => {
    const ytUrl = 'https://www.youtube.com/watch?v=abcDEF_12-9'
    const events: Array<{ stage: string; found?: boolean }> = []
    await verifyFreeChatCitations({
      answer: 'Something was said [1](' + ytUrl + ').',
      candidateSources: [{ title: 'youtube.com', url: ytUrl, domain: 'youtube.com' }] as FreeChatSource[],
      rawPassagesByUrl: new Map(),
      maxSources: 8,
      skipBackfill: true,
      verifierFn: async () => new Map(),
      fetchYoutubeTranscriptFn: async () => null,
      onYoutubeTranscriptFetch: (ev) => events.push({ stage: ev.stage, found: ev.found }),
    })
    expect(events).toContainEqual({ stage: 'done', found: false })
  })

  it('Defect 4: decimal, hex and named HTML entities decode so verbatim matching survives curly quotes', () => {
    const segs = parseYoutubeXmlTranscript(
      '<transcript><text start="5" dur="2">It&#8217;s a &#8220;test&#8221; &amp; more &#x2014; ok &quot;q&quot; &apos;a&apos; &lt;b&gt; &nbsp;c</text></transcript>',
    )
    expect(segs[0].text).toBe('It’s a “test” & more — ok "q" \'a\' <b> c')
    const m = matchQuoteToYoutubeTimestamp('It’s a “test” & more', segs)
    expect(m?.startSec).toBe(5)
    const dbl = parseYoutubeXmlTranscript('<transcript><text start="1" dur="1">It&amp;#39;s fine</text></transcript>')
    expect(dbl[0].text).toBe("It's fine")
  })
})
