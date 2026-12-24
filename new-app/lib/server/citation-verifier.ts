/**
 * Server-side Muse Ember 1.1 Structured Citation Verifier (Zero-Drift).
 *
 * Replaces regex / word-overlap / standalone-number heuristics for Free Chat (/chat) with:
 *   1. On-demand full-page backfill for cited URLs that only have a short SERP snippet (RC-6).
 *   2. Fast, parallel batched structured JSON calls (12 claims each) to Muse Ember 1.1 verifying every
 *      (occurrenceId, claimWithSubjectContext, sourceTitle, sourceUrl, passage) pair.
 *   3. Strict deterministic substring anti-hallucination gate verifying the returned
 *      verbatimQuote actually exists inside THAT exact URL's fetched passage.
 *   4. Deterministic [N](#cite-cK) inline markers + citations map + sources[].claims[citationId].
 *
 * Model rule: Muse Ember 1.1 ONLY (never Haiku/Anthropic/OpenAI).
 */

import {
  addPassage,
  applyVerifiedCitations,
  buildTextFragmentUrl,
  buildYoutubeTimestampUrl,
  cleanPassageText,
  extractCitationOccurrences,
  extractYoutubeVideoId,
  formatYoutubeTimestampLabel,
  normalizeEvidenceUrl,
  splitEmbeddingRankedPageChunks,
  stripHtmlToText,
  stripSearchToolTrailerFromPassage,
  verifyVerbatimQuoteInPassages,
  youtubeThumbnailUrl,
  type StrictCitationSource,
  type VerbatimVerificationResult,
  type VerifiedCitation,
} from '@/lib/source-evidence'
import {
  fetchYoutubeTranscript,
  matchQuoteToYoutubeTimestamp,
  type YoutubeTranscriptData,
} from '@/lib/server/free-chat-videos'

const VERIFIER_MODEL = 'muse-ember-1.1'
const VERIFIER_TIMEOUT_MS = 25_000
/** Max claims per Muse Ember 1.1 verifier call so the JSON response stays well under max_tokens: 4096. */
export const VERIFIER_BATCH_SIZE = 12
const BACKFILL_TIMEOUT_MS = 3_500
const BACKFILL_MAX_URLS = 6
const BACKFILL_SNIPPET_THRESHOLD = 600
const BACKFILL_MAX_BYTES = 250_000
const VERIFIER_MAX_PASSAGE_CHARS = 6_000
const VERIFIER_MAX_TOTAL_SOURCE_CHARS = 52_000
/** Neighboring chars around each ranked chunk so the model can place it in the page. */
const VERIFIER_CHUNK_CONTEXT_PAD = 280
/** Fallback window size when a URL has no embedding-delimited chunks (document-order only). */
const VERIFIER_FALLBACK_CHUNK_CHARS = 1_200
const VERIFIER_FALLBACK_CHUNK_STEP = 1_000

export type VerifierPromptSource = {
  title: string
  url: string
  passage: string
}

export type VerifierPromptClaim = {
  id: number
  sourceKey: string
  claim: string
  context?: string
}

export type VerifierBatchInput = {
  sources: Record<string, VerifierPromptSource>
  claims: VerifierPromptClaim[]
}

export type VerifierBatchDecision = {
  verified: boolean
  verbatimQuote: string
}

export type CitationVerifierFn = (
  input: VerifierBatchInput,
  signal?: AbortSignal,
) => Promise<Map<number, VerifierBatchDecision>>

function isPublicHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    const h = u.hostname.toLowerCase()
    if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false
    if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return false
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false
    if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) return false
    return true
  } catch {
    return false
  }
}

export function htmlToCleanText(html: string): string {
  const s = cleanPassageText(stripHtmlToText(html.slice(0, BACKFILL_MAX_BYTES)))
  return s.slice(0, 40_000)
}

async function fetchPageText(url: string, parentSignal?: AbortSignal): Promise<string | null> {
  if (!isPublicHttpUrl(url)) return null
  const ctrl = new AbortController()
  const onParent = () => ctrl.abort()
  parentSignal?.addEventListener('abort', onParent, { once: true })
  const timer = setTimeout(() => ctrl.abort(), BACKFILL_TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,text/plain,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    })
    if (!res.ok) return null
    const ct = (res.headers.get('content-type') || '').toLowerCase()
    if (ct && !ct.includes('text/html') && !ct.includes('text/plain') && !ct.includes('application/xhtml')) {
      return null
    }
    const reader = res.body?.getReader()
    if (!reader) {
      const text = await res.text()
      const cleaned = ct.includes('text/plain') ? cleanPassageText(text) : htmlToCleanText(text)
      return cleaned.length >= 200 ? cleaned : null
    }
    const chunks: Uint8Array[] = []
    let total = 0
    while (total < BACKFILL_MAX_BYTES) {
      const { done, value } = await reader.read()
      if (done || !value) break
      chunks.push(value)
      total += value.byteLength
    }
    void reader.cancel().catch(() => {})
    const raw = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8')
    const cleaned = ct.includes('text/plain') ? cleanPassageText(raw) : htmlToCleanText(raw)
    if (cleaned.length < 200) return null
    const headLower = cleaned.slice(0, 400).toLowerCase()
    if (
      headLower.includes('access denied') ||
      headLower.includes('just a moment...') ||
      headLower.includes('enable javascript and cookies') ||
      headLower.includes('captcha')
    ) {
      return null
    }
    return cleaned
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    parentSignal?.removeEventListener('abort', onParent)
  }
}

/**
 * RC-6 fix: for cited URLs that only have a short SERP snippet (< 600 chars) in rawPassagesByUrl,
 * perform a fast bounded parallel HTTP fetch so the AI verifier checks against the real page text.
 */
export async function backfillSnippetOnlyPassages(
  citedUrls: string[],
  rawPassagesByUrl: Map<string, string[]>,
  signal?: AbortSignal,
): Promise<number> {
  const needsFetch: Array<{ key: string; url: string }> = []
  const seen = new Set<string>()
  for (const url of citedUrls) {
    if (extractYoutubeVideoId(url)) continue
    const key = normalizeEvidenceUrl(url)
    if (seen.has(key)) continue
    seen.add(key)
    const passages = rawPassagesByUrl.get(key) ?? []
    const longest = passages.reduce((m, p) => Math.max(m, p.length), 0)
    if (longest < BACKFILL_SNIPPET_THRESHOLD && isPublicHttpUrl(url)) {
      needsFetch.push({ key, url })
      if (needsFetch.length >= BACKFILL_MAX_URLS) break
    }
  }
  if (!needsFetch.length || signal?.aborted) return 0

  let fetched = 0
  await Promise.all(
    needsFetch.map(async ({ key, url }) => {
      const text = await fetchPageText(url, signal)
      if (text) {
        for (const ch of splitEmbeddingRankedPageChunks(text)) {
          addPassage(rawPassagesByUrl, key, ch)
        }
        if (!rawPassagesByUrl.get(key)?.length) addPassage(rawPassagesByUrl, key, text)
        fetched++
      }
    }),
  )
  return fetched
}

function sequentialDocumentChunks(combined: string): string[] {
  const out: string[] = []
  for (let start = 0; start < combined.length; start += VERIFIER_FALLBACK_CHUNK_STEP) {
    const slice = combined.slice(start, Math.min(combined.length, start + VERIFIER_FALLBACK_CHUNK_CHARS)).trim()
    if (slice.length >= 16) out.push(slice)
  }
  return out.length ? out : combined.trim() ? [combined.trim()] : []
}

function locateChunkInCombined(combined: string, chunk: string, searchFrom: number): number {
  const exact = combined.indexOf(chunk, searchFrom)
  if (exact >= 0) return exact
  const head = chunk.slice(0, Math.min(80, chunk.length))
  if (head.length >= 20) {
    const approx = combined.indexOf(head, searchFrom)
    if (approx >= 0) return approx
  }
  return searchFrom
}

function expandChunkWithNeighborContext(
  combined: string,
  coreStart: number,
  coreEnd: number,
): { start: number; end: number; text: string } {
  let padStart = Math.max(0, coreStart - VERIFIER_CHUNK_CONTEXT_PAD)
  let padEnd = Math.min(combined.length, coreEnd + VERIFIER_CHUNK_CONTEXT_PAD)
  if (padStart > 0) {
    const sp = combined.lastIndexOf(' ', padStart)
    if (sp >= 0 && coreStart - sp < VERIFIER_CHUNK_CONTEXT_PAD + 48) padStart = sp + 1
  }
  if (padEnd < combined.length) {
    const sp = combined.indexOf(' ', padEnd)
    if (sp >= 0 && sp - coreEnd < VERIFIER_CHUNK_CONTEXT_PAD + 48) padEnd = sp
  }
  return { start: padStart, end: padEnd, text: combined.slice(padStart, padEnd).trim() }
}

/**
 * Build the verifier prompt passage for one URL: embedding-ranked chunks (harness /rank_chunks order)
 * with neighbor context. No keyword overlap — chunks are included in rank order until maxChars.
 */
export function selectVerifierPassage(
  passages: string[],
  _claimsForUrl: string[],
  maxChars = VERIFIER_MAX_PASSAGE_CHARS,
): string {
  const cleaned = [...passages]
    .map((p) => stripSearchToolTrailerFromPassage(cleanPassageText(p)))
    .filter((p) => p.length >= 16)

  if (!cleaned.length) return ''

  let rankedChunks: string[] = []
  if (cleaned.length > 1) {
    rankedChunks = cleaned
  } else {
    const split = splitEmbeddingRankedPageChunks(cleaned[0]!)
    rankedChunks = split.length > 1 ? split : sequentialDocumentChunks(cleaned[0]!)
  }

  const fullCombined = cleaned.join('\n\n')

  if (fullCombined.length <= maxChars) {
    return `[Passage chunk 1/1 | embedding rank 1 | character offset 0-${fullCombined.length} of ${fullCombined.length} in this source]\n${fullCombined}`
  }

  const parts: string[] = []
  let budget = maxChars
  let searchFrom = 0
  const total = rankedChunks.length

  for (let i = 0; i < rankedChunks.length; i++) {
    const chunk = rankedChunks[i]!
    const coreStart = locateChunkInCombined(fullCombined, chunk, searchFrom)
    const coreEnd = Math.min(fullCombined.length, coreStart + chunk.length)
    searchFrom = coreEnd
    const expanded = expandChunkWithNeighborContext(fullCombined, coreStart, coreEnd)
    const header = `[Passage chunk ${i + 1}/${total} | embedding rank ${i + 1} | character offset ${expanded.start}-${expanded.end} of ${fullCombined.length} in this source]`
    const block = `${header}\n${expanded.text}`
    const reserve = 110
    if (block.length + reserve > budget && parts.length > 0) break
    if (block.length > budget && parts.length === 0) {
      parts.push(`${header}\n${expanded.text.slice(0, Math.max(200, budget - header.length - 2))}`)
      break
    }
    parts.push(block)
    budget -= block.length + 8
  }

  if (!parts.length && rankedChunks[0]) {
    const chunk = rankedChunks[0]
    const expanded = expandChunkWithNeighborContext(fullCombined, 0, Math.min(fullCombined.length, chunk.length))
    parts.push(
      `[Passage chunk 1/${total} | embedding rank 1 | character offset ${expanded.start}-${expanded.end} of ${fullCombined.length} in this source]\n${expanded.text.slice(0, maxChars - 120)}`,
    )
  }

  return parts.join('\n\n---\n\n')
}

const VERIFIER_SYSTEM_PROMPT = [
  'You are a strict, zero-drift factual citation verifier.',
  'You receive a JSON object containing:',
  '- "sources": map of sourceKey -> { title, url, passage } (exact text fetched from that URL)',
  '- "claims": array of { id, sourceKey, claim, context? } where "claim" is the EXACT sentence or table-cell fact being verified and optional "context" is ONLY for resolving pronouns (e.g. "he", "it", "the team") or identifying the subject.',
  '',
  'For EVERY item in "claims", decide whether sources[sourceKey].passage GENUINELY PROVES that exact "claim" for that exact subject entity.',
  '',
  'Return strictly valid JSON in this exact shape:',
  '{"results":[{"id":0,"verified":true,"verbatimQuote":"exact contiguous substring from passage"},{"id":1,"verified":false,"verbatimQuote":""}]}',
  '',
  'STRICT RULES:',
  '0. PASSAGE CHUNKS: sources[sourceKey].passage may contain several labeled chunks from the SAME URL (headers like "[Passage chunk 2/5 | embedding rank 2 | character offset …]"). Chunks are in embedding relevance order. Every chunk belongs to that source only. Use offsets and neighboring context to judge where a fact appears; pick verbatimQuote from the matching chunk.',
  '1. VERIFY ONLY "claim" — NEVER verify a fact from "context". If "context" mentions Fact A (e.g. 31 transfers) and "claim" states Fact B (e.g. a judge paused a ban on Nov 15), you MUST verify Fact B ONLY. If the passage only proves Fact A and not Fact B, set verified: false.',
  '2. MULTI-CITATION INDEPENDENCE: When multiple claim IDs cite the same sourceKey for different claims, verify EACH claim ID independently against its OWN specific fact. NEVER reuse a quote that proves one claim to verify a different claim from the same source unless that exact quote explicitly states the second claim too.',
  '3. ENTITY & FACT MATCH: verified MUST be true ONLY when sources[sourceKey].passage explicitly states the specific fact/claim (entity name, product/model, date/year, number/metric, event, outcome, direction) for the EXACT SAME subject entity. NEVER verify Entity A using a sentence about Entity B.',
  '4. COMPLETE NON-TRUNCATED QUOTE: When verified is true, verbatimQuote MUST be copied CHARACTER-FOR-CHARACTER as a single contiguous substring from sources[sourceKey].passage forming a COMPLETE readable sentence or self-contained factual clause that proves "claim". NEVER return a truncated snippet fragment cut off mid-sentence (e.g. "After weeks of tension between Ray J and") — if the passage cuts off before completing the core fact, set verified: false and verbatimQuote: "".',
  '5. NO BOILERPLATE / HEADINGS: NEVER verify a claim using a generic page title, date header, vague meta-description that omits the specific claim, FAQ question heading ending in "?", bare product name, or UI/CTA button.',
  '6. FAIL CLOSED: When in doubt, or if the passage does not directly and completely prove "claim", set verified: false and verbatimQuote: "".',
].join('\n')

type ParsedVerifierJson = {
  decisions: Map<number, VerifierBatchDecision>
  /** Non-null when the payload could not be parsed as the expected {"results":[...]} JSON. */
  parseError: string | null
}

function parseVerifierJson(raw: string): ParsedVerifierJson {
  const out = new Map<number, VerifierBatchDecision>()
  if (!raw || !raw.trim()) return { decisions: out, parseError: 'empty content' }
  let text = raw.trim()
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) text = fence[1].trim()
  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    text = text.slice(firstBrace, lastBrace + 1)
  }
  try {
    const parsed = JSON.parse(text) as { results?: Array<{ id?: unknown; verified?: unknown; verbatimQuote?: unknown }> }
    if (!Array.isArray(parsed?.results)) return { decisions: out, parseError: 'missing "results" array' }
    for (const item of parsed.results) {
      const id = typeof item?.id === 'number' ? item.id : Number(item?.id)
      if (!Number.isInteger(id) || id < 0) continue
      const verified = item?.verified === true
      const verbatimQuote = typeof item?.verbatimQuote === 'string' ? item.verbatimQuote.trim() : ''
      out.set(id, { verified: verified && verbatimQuote.length > 0, verbatimQuote })
    }
  } catch (err) {
    return { decisions: out, parseError: err instanceof Error ? err.message : String(err) }
  }
  return { decisions: out, parseError: null }
}

export function splitVerifierBatches(
  input: VerifierBatchInput,
  batchSize = VERIFIER_BATCH_SIZE,
): VerifierBatchInput[] {
  const size = Math.max(1, Math.floor(batchSize))
  const batches: VerifierBatchInput[] = []
  for (let i = 0; i < input.claims.length; i += size) {
    const claims = input.claims.slice(i, i + size)
    const sources: Record<string, VerifierPromptSource> = {}
    for (const c of claims) {
      const src = input.sources[c.sourceKey]
      if (src && !(c.sourceKey in sources)) sources[c.sourceKey] = src
    }
    batches.push({ sources, claims })
  }
  return batches
}

type VerifierTransport = {
  url: string
  headers: Record<string, string>
}

async function callMuseEmberVerifierBatch(
  input: VerifierBatchInput,
  transport: VerifierTransport,
  batchIndex: number,
  batchCount: number,
  signal?: AbortSignal,
): Promise<Map<number, VerifierBatchDecision>> {
  const tag = `[free-chat] citation-verifier batch ${batchIndex + 1}/${batchCount} (${input.claims.length} claims)`
  const ctrl = new AbortController()
  const onParent = () => ctrl.abort()
  signal?.addEventListener('abort', onParent, { once: true })
  const timer = setTimeout(() => ctrl.abort(), VERIFIER_TIMEOUT_MS)

  try {
    const res = await fetch(transport.url, {
      method: 'POST',
      headers: transport.headers,
      signal: ctrl.signal,
      body: JSON.stringify({
        model: VERIFIER_MODEL,
        reasoning_effort: 'low',
        temperature: 0,
        max_tokens: 4096,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: VERIFIER_SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify(input) },
        ],
      }),
    })
    if (!res.ok) {
      console.warn(`${tag} HTTP ${res.status}`)
      return new Map()
    }
    const data = (await res.json()) as {
      choices?: Array<{ finish_reason?: string | null; message?: { content?: string | null } }>
    }
    const choice = data.choices?.[0]
    const finishReason = choice?.finish_reason ?? null
    const content = choice?.message?.content ?? ''
    if (finishReason === 'length') {
      console.warn(
        `${tag} response truncated by max_tokens`,
        JSON.stringify({ finishReason, contentChars: content.length }),
      )
    }
    const parsed = parseVerifierJson(content)
    if (parsed.parseError) {
      console.warn(
        `${tag} JSON parse failed`,
        JSON.stringify({ finishReason, parseError: parsed.parseError, contentChars: content.length }),
      )
    } else if (finishReason && finishReason !== 'stop' && finishReason !== 'length') {
      console.warn(`${tag} unexpected finish_reason`, JSON.stringify({ finishReason }))
    }
    return parsed.decisions
  } catch (err) {
    if (!signal?.aborted) {
      const timedOut = ctrl.signal.aborted
      console.warn(
        `${tag} failed${timedOut ? ` (timeout after ${VERIFIER_TIMEOUT_MS}ms)` : ''}:`,
        err instanceof Error ? err.message : String(err),
      )
    }
    return new Map()
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onParent)
  }
}

export async function callMuseEmberCitationVerifier(
  input: VerifierBatchInput,
  signal?: AbortSignal,
): Promise<Map<number, VerifierBatchDecision>> {
  const apiKey = process.env.MUSE_EMBER_API_KEY?.trim()
  if (!apiKey || input.claims.length === 0) return new Map()

  const agentLabUrl = process.env.AGENT_LAB_URL?.trim()
  const relayBase = agentLabUrl ? `http://${new URL(agentLabUrl).hostname}:6295` : 'https://api.meta.ai'
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }
  const relayToken = process.env.AGENT_LAB_TOKEN?.trim()
  if (relayToken && relayBase.includes(':6295')) {
    headers['X-Relay-Token'] = relayToken
  }
  const transport: VerifierTransport = { url: `${relayBase}/v1/chat/completions`, headers }

  const batches = splitVerifierBatches(input)
  const settled = await Promise.allSettled(
    batches.map((batch, i) => callMuseEmberVerifierBatch(batch, transport, i, batches.length, signal)),
  )

  const merged = new Map<number, VerifierBatchDecision>()
  settled.forEach((result, i) => {
    if (result.status === 'rejected') {
      console.warn(
        `[free-chat] citation-verifier batch ${i + 1}/${batches.length} rejected:`,
        result.reason instanceof Error ? result.reason.message : String(result.reason),
      )
      return
    }
    const allowed = new Set(batches[i].claims.map((c) => c.id))
    for (const [id, decision] of result.value) {
      if (allowed.has(id)) merged.set(id, decision)
    }
  })
  return merged
}

export type YoutubeTranscriptFetchCallback = (event: {
  videoId: string
  url: string
  stage: 'start' | 'done'
  title?: string
  found?: boolean
}) => void

export function attachYoutubeTranscriptMetadata(
  checked: VerbatimVerificationResult,
  transcript: YoutubeTranscriptData,
): VerbatimVerificationResult {
  const matched = matchQuoteToYoutubeTimestamp(checked.highlight, transcript.segments)
  if (!matched) return checked
  const timestampSec = matched.startSec
  const timestampLabel = matched.timestampLabel
  const deepLinkUrl = buildYoutubeTimestampUrl(transcript.videoId, timestampSec)
  const fragmentUrl = buildTextFragmentUrl(deepLinkUrl, checked.highlight)
  return {
    ...checked,
    url: deepLinkUrl,
    fragmentUrl,
    sourceType: 'youtube_transcript',
    videoId: transcript.videoId,
    channel: transcript.channel,
    timestampSec,
    timestampLabel,
    thumbnailUrl: transcript.thumbnailUrl || youtubeThumbnailUrl(transcript.videoId),
  }
}

export async function verifyFreeChatCitations<T extends StrictCitationSource>(opts: {
  answer: string
  candidateSources: T[]
  rawPassagesByUrl: Map<string, string[]>
  maxSources: number
  maxPerDomain?: number
  signal?: AbortSignal
  verifierFn?: CitationVerifierFn
  skipBackfill?: boolean
  youtubeTranscriptsByVideoId?: Map<string, YoutubeTranscriptData>
  fetchYoutubeTranscriptFn?: (videoId: string, signal?: AbortSignal) => Promise<YoutubeTranscriptData | null>
  onYoutubeTranscriptFetch?: YoutubeTranscriptFetchCallback
}): Promise<{ text: string; sources: T[]; citations: Record<string, VerifiedCitation> }> {
  const startedAt = Date.now()
  const occurrences = extractCitationOccurrences(opts.answer)
  if (!occurrences.length || !opts.candidateSources.length) {
    return {
      text: opts.answer,
      sources: [],
      citations: {},
    }
  }

  const sourceByKey = new Map<string, T>()
  for (const s of opts.candidateSources) {
    const k = normalizeEvidenceUrl(s.url)
    if (!sourceByKey.has(k)) sourceByKey.set(k, s)
  }

  const youtubeTranscripts = new Map<string, YoutubeTranscriptData>(opts.youtubeTranscriptsByVideoId ?? [])
  const ytUrlKeysByVideoId = new Map<string, { url: string; keys: Set<string> }>()
  for (const occ of occurrences) {
    const videoId = extractYoutubeVideoId(occ.url)
    if (!videoId) continue
    let entry = ytUrlKeysByVideoId.get(videoId)
    if (!entry) {
      entry = { url: occ.url, keys: new Set<string>() }
      ytUrlKeysByVideoId.set(videoId, entry)
    }
    entry.keys.add(occ.normalizedUrl)
  }

  let ytBackfilled = 0
  const shouldFetchYt = !opts.skipBackfill || Boolean(opts.fetchYoutubeTranscriptFn)
  if (ytUrlKeysByVideoId.size > 0) {
    const ytFetcher =
      opts.fetchYoutubeTranscriptFn ??
      ((videoId: string, signal?: AbortSignal) => fetchYoutubeTranscript(videoId, { signal }))
    const toFetch = [...ytUrlKeysByVideoId.entries()].slice(0, BACKFILL_MAX_URLS)
    await Promise.all(
      toFetch.map(async ([videoId, info]) => {
        let tr = youtubeTranscripts.get(videoId) ?? null
        if (!tr && shouldFetchYt && !opts.signal?.aborted) {
          opts.onYoutubeTranscriptFetch?.({ videoId, url: info.url, stage: 'start' })
          try {
            tr = await ytFetcher(videoId, opts.signal)
          } catch {
            tr = null
          }
          if (tr && tr.segments.length > 0 && tr.plainText) {
            youtubeTranscripts.set(videoId, tr)
            ytBackfilled++
          }
        }
        if (tr && tr.plainText) {
          for (const key of info.keys) {
            addPassage(opts.rawPassagesByUrl, key, tr.plainText)
            const src = sourceByKey.get(key)
            if (src) {
              const updated = { ...src }
              if ((!updated.title || updated.title === 'youtube.com' || updated.title === 'youtu.be') && tr.title) {
                updated.title = tr.title
              }
              if (!updated.channel && tr.channel) updated.channel = tr.channel
              if (!updated.thumbnailUrl && tr.thumbnailUrl) updated.thumbnailUrl = tr.thumbnailUrl
              sourceByKey.set(key, updated)
            }
          }
        }
      }),
    )
  }

  let backfilled = ytBackfilled
  if (!opts.skipBackfill) {
    backfilled += await backfillSnippetOnlyPassages(
      occurrences.map((o) => o.url),
      opts.rawPassagesByUrl,
      opts.signal,
    )
  }

  if (opts.onYoutubeTranscriptFetch) {
    for (const [videoId, info] of ytUrlKeysByVideoId) {
      const tr = youtubeTranscripts.get(videoId)
      const found = Boolean(tr && tr.segments.length > 0 && tr.plainText)
      opts.onYoutubeTranscriptFetch({ videoId, url: info.url, stage: 'done', title: found ? tr?.title : undefined, found })
    }
  }

  const claimsByUrlKey = new Map<string, string[]>()
  for (const occ of occurrences) {
    const list = claimsByUrlKey.get(occ.normalizedUrl) ?? []
    list.push(occ.isTableCell ? occ.claimWithContext : occ.claim)
    claimsByUrlKey.set(occ.normalizedUrl, list)
  }

  const sourceKeyMap = new Map<string, string>()
  const promptSources: Record<string, VerifierPromptSource> = {}
  const promptClaims: VerifierPromptClaim[] = []
  let sourceSeq = 0
  let totalSourceChars = 0

  const uniqueKeys = [...claimsByUrlKey.keys()]
  const perSourceBudget = Math.max(
    1800,
    Math.min(VERIFIER_MAX_PASSAGE_CHARS, Math.floor(VERIFIER_MAX_TOTAL_SOURCE_CHARS / Math.max(1, uniqueKeys.length))),
  )

  let keysLeft = uniqueKeys.length
  for (const urlKey of uniqueKeys) {
    keysLeft -= 1
    const src = sourceByKey.get(urlKey)
    const passages = opts.rawPassagesByUrl.get(urlKey) ?? []
    if (!src || !passages.length) continue
    const budgetLeft = VERIFIER_MAX_TOTAL_SOURCE_CHARS - totalSourceChars
    const sourcesRemaining = keysLeft + 1
    const thisBudget = Math.max(
      900,
      Math.min(perSourceBudget, Math.floor(budgetLeft / Math.max(1, sourcesRemaining))),
    )
    let passage = selectVerifierPassage(passages, claimsByUrlKey.get(urlKey) ?? [], thisBudget)
    if (!passage) continue
    if (passage.length > budgetLeft && budgetLeft > 400) {
      passage = passage.slice(0, budgetLeft)
    }
    const sKey = `s${++sourceSeq}`
    sourceKeyMap.set(urlKey, sKey)
    promptSources[sKey] = {
      title: src.title || src.url,
      url: src.url,
      passage,
    }
    totalSourceChars += passage.length
  }

  for (const occ of occurrences) {
    const sKey = sourceKeyMap.get(occ.normalizedUrl)
    if (!sKey) continue
    promptClaims.push({
      id: occ.occurrenceIndex,
      sourceKey: sKey,
      claim: occ.isTableCell ? occ.claimWithContext : occ.claim,
      ...(!occ.isTableCell && occ.context ? { context: occ.context } : {}),
    })
  }

  const verifier = opts.verifierFn ?? callMuseEmberCitationVerifier
  const aiDecisions =
    promptClaims.length > 0 ? await verifier({ sources: promptSources, claims: promptClaims }, opts.signal) : new Map()

  const verifiedByOccurrence = new Map<number, VerbatimVerificationResult>()
  let aiVerifiedCount = 0
  for (const occ of occurrences) {
    const decision = aiDecisions.get(occ.occurrenceIndex)
    if (!decision?.verified || !decision.verbatimQuote) continue
    aiVerifiedCount++
    const passages = opts.rawPassagesByUrl.get(occ.normalizedUrl) ?? []
    const checked = verifyVerbatimQuoteInPassages(decision.verbatimQuote, passages, occ.url, occ.claim)
    if (checked) {
      const videoId = extractYoutubeVideoId(occ.url)
      const ytTranscript = videoId ? youtubeTranscripts.get(videoId) : undefined
      const finalChecked =
        ytTranscript && ytTranscript.segments.length > 0
          ? attachYoutubeTranscriptMetadata(checked, ytTranscript)
          : checked
      verifiedByOccurrence.set(occ.occurrenceIndex, finalChecked)
    }
  }

  const enrichedCandidateSources = opts.candidateSources.map(
    (s) => sourceByKey.get(normalizeEvidenceUrl(s.url)) ?? s,
  )

  const applied = applyVerifiedCitations(
    opts.answer,
    enrichedCandidateSources,
    verifiedByOccurrence,
    opts.maxSources,
    opts.maxPerDomain ?? 2,
  )

  console.info(
    '[free-chat] citation-verifier',
    JSON.stringify({
      occurrences: occurrences.length,
      backfilled,
      aiVerified: aiVerifiedCount,
      verbatimVerified: verifiedByOccurrence.size,
      emittedCitations: Object.keys(applied.citations).length,
      finalSources: applied.sources.length,
      elapsedMs: Date.now() - startedAt,
    }),
  )

  return applied
}