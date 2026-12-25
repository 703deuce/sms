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
const VERIFIER_TIMEOUT_MS = 45_000
/** Max claims per Muse Ember 1.1 verifier call (parallel batches when exceeded). */
export const VERIFIER_BATCH_SIZE = 12
/**
 * Muse Ember 1.1 bills reasoning tokens against max_tokens. A 4096 cap can yield finish_reason=length
 * with zero message content (all budget spent on reasoning). Citation accuracy > speed — use a large cap.
 */
export const VERIFIER_MAX_COMPLETION_TOKENS = 32_768
const BACKFILL_TIMEOUT_MS = 3_500
const BACKFILL_SNIPPET_THRESHOLD = 600
const BACKFILL_MAX_BYTES = 250_000
/** Neighboring chars around each chunk so the model can place it in the page. */
const VERIFIER_CHUNK_CONTEXT_PAD = 280
/** Fallback segment size when a URL has no embedding-delimited chunks (document order, overlapping). */
const VERIFIER_FALLBACK_SEGMENT_CHARS = 1_200
/**
 * Soft limit per verifier HTTP payload passage field — split only on chunk boundaries (`---`),
 * never drop text; oversized single chunks are sent whole.
 */
const VERIFIER_PASSAGE_SLICE_CHARS = 120_000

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
    }
  }
  if (!needsFetch.length || signal?.aborted) return 0

  let fetched = 0
  await Promise.all(
    needsFetch.map(async ({ key, url }) => {
      const text = await fetchPageText(url, signal)
      if (text) {
        addPassage(rawPassagesByUrl, key, text)
        fetched++
      }
    }),
  )
  return fetched
}

/** Overlapping document-order segments when harness embedding chunks are unavailable. */
function sequentialDocumentChunks(combined: string): string[] {
  if (!combined.trim()) return []
  const size = VERIFIER_FALLBACK_SEGMENT_CHARS
  const overlap = VERIFIER_CHUNK_CONTEXT_PAD * 2
  const step = Math.max(400, size - overlap)
  const out: string[] = []
  for (let start = 0; start < combined.length; start += step) {
    const end = Math.min(combined.length, start + size)
    const slice = combined.slice(start, end).trim()
    if (slice.length >= 16) out.push(slice)
    if (end >= combined.length) break
  }
  return out.length ? out : [combined.trim()]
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

export type VerifierPassageBuild = {
  passage: string
  /** Split at chunk boundaries for multiple verifier HTTP calls when needed (no text dropped). */
  passageSlices: string[]
  chunkCount: number
  /** True only when chunks come from harness embedding-ranked storage or blank-line rejoin. */
  isEmbeddingRankOrder: boolean
}

function chunkHeader(
  index1: number,
  total: number,
  isEmbeddingRank: boolean,
  expanded: { start: number; end: number },
  fullLen: number,
): string {
  const rankLabel = isEmbeddingRank
    ? `embedding rank ${index1}`
    : `document-order segment ${index1}`
  return `[Passage chunk ${index1}/${total} | ${rankLabel} | character offset ${expanded.start}-${expanded.end} of ${fullLen} in this source]`
}

/** All chunks for one cited URL with neighbor context — never truncated for token budget. */
export function buildVerifierPassageParts(
  passages: string[],
  opts?: { embeddingRankOrder?: boolean },
): VerifierPassageBuild {
  const cleaned = [...passages]
    .map((p) => stripSearchToolTrailerFromPassage(cleanPassageText(p)))
    .filter((p) => p.length >= 16)

  if (!cleaned.length) {
    return { passage: '', passageSlices: [], chunkCount: 0, isEmbeddingRankOrder: false }
  }

  const harnessEmbeddingRank = Boolean(opts?.embeddingRankOrder)
  let rankedChunks: string[] = []
  let isEmbeddingRankOrder = false
  if (cleaned.length > 1) {
    rankedChunks = cleaned
    isEmbeddingRankOrder = harnessEmbeddingRank
  } else {
    const split = splitEmbeddingRankedPageChunks(cleaned[0]!)
    if (split.length > 1) {
      rankedChunks = split
      isEmbeddingRankOrder = harnessEmbeddingRank
    } else {
      rankedChunks = sequentialDocumentChunks(cleaned[0]!)
      isEmbeddingRankOrder = false
    }
  }

  const fullCombined = cleaned.join('\n\n')
  const parts: string[] = []
  let searchFrom = 0
  const total = rankedChunks.length

  for (let i = 0; i < rankedChunks.length; i++) {
    const chunk = rankedChunks[i]!
    const coreStart = locateChunkInCombined(fullCombined, chunk, searchFrom)
    const coreEnd = Math.min(fullCombined.length, coreStart + chunk.length)
    searchFrom = coreEnd
    const expanded = expandChunkWithNeighborContext(fullCombined, coreStart, coreEnd)
    const header = chunkHeader(i + 1, total, isEmbeddingRankOrder, expanded, fullCombined.length)
    parts.push(`${header}\n${expanded.text}`)
  }

  const passage = parts.join('\n\n---\n\n')
  const passageSlices = splitVerifierPassageSlices(passage)
  return { passage, passageSlices, chunkCount: total, isEmbeddingRankOrder }
}

/** Split a full verifier passage at chunk `---` boundaries for multiple API calls; never drops a block. */
export function splitVerifierPassageSlices(passage: string, maxSliceChars = VERIFIER_PASSAGE_SLICE_CHARS): string[] {
  if (!passage) return []
  if (passage.length <= maxSliceChars) return [passage]
  const blocks = passage.split('\n\n---\n\n')
  const slices: string[] = []
  let current = ''
  for (const block of blocks) {
    const next = current ? `${current}\n\n---\n\n${block}` : block
    if (next.length > maxSliceChars && current) {
      slices.push(current)
      current = block
    } else if (next.length > maxSliceChars) {
      slices.push(block)
      current = ''
    } else {
      current = next
    }
  }
  if (current) slices.push(current)
  return slices.length ? slices : [passage]
}

export function selectVerifierPassage(
  passages: string[],
  _claimsForUrl: string[] = [],
  embeddingRankOrder?: boolean,
): string {
  return buildVerifierPassageParts(passages, { embeddingRankOrder }).passage
}

function mergeVerifierDecisions(
  merged: Map<number, VerifierBatchDecision>,
  incoming: Map<number, VerifierBatchDecision>,
): void {
  for (const [id, d] of incoming) {
    const prev = merged.get(id)
    if (d.verified && d.verbatimQuote) {
      merged.set(id, d)
    } else if (!prev) {
      merged.set(id, d)
    }
  }
}

async function verifyClaimsAcrossPassageSlices(
  promptClaims: VerifierPromptClaim[],
  promptSourcesMeta: Record<string, Pick<VerifierPromptSource, 'title' | 'url'>>,
  passageSlicesBySourceKey: Map<string, string[]>,
  verifier: CitationVerifierFn,
  signal?: AbortSignal,
): Promise<Map<number, VerifierBatchDecision>> {
  const merged = new Map<number, VerifierBatchDecision>()
  if (!promptClaims.length) return merged

  const maxRounds = Math.max(
    1,
    ...[...passageSlicesBySourceKey.values()].map((s) => s.length),
  )

  for (let round = 0; round < maxRounds; round++) {
    const sources: Record<string, VerifierPromptSource> = {}
    for (const [sKey, meta] of Object.entries(promptSourcesMeta)) {
      const slices = passageSlicesBySourceKey.get(sKey) ?? []
      const passage = slices[round]
      if (!passage) continue
      sources[sKey] = { title: meta.title, url: meta.url, passage }
    }
    if (!Object.keys(sources).length) continue
    const claims = promptClaims.filter((c) => sources[c.sourceKey])
    if (!claims.length) continue
    const roundDecisions = await verifier({ sources, claims }, signal)
    mergeVerifierDecisions(merged, roundDecisions)
  }
  return merged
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
  '0. PASSAGE CHUNKS: sources[sourceKey].passage may contain several labeled chunks from the SAME URL. Headers say "embedding rank N" only when chunks were ranked by the harness embedding pruner; otherwise they say "document-order segment N". Every chunk belongs to that source only. Neighbor padding may appear before/after the core segment. Use offsets and read the full passage; pick verbatimQuote from the matching chunk.',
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

type VerifierHttpOutcome = {
  decisions: Map<number, VerifierBatchDecision>
  finishReason: string | null
  contentChars: number
  parseError: string | null
  truncated: boolean
}

async function postMuseEmberVerifierJson(
  input: VerifierBatchInput,
  transport: VerifierTransport,
  tag: string,
  signal?: AbortSignal,
): Promise<VerifierHttpOutcome> {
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
        temperature: 0,
        max_tokens: VERIFIER_MAX_COMPLETION_TOKENS,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: VERIFIER_SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify(input) },
        ],
      }),
    })
    if (!res.ok) {
      console.warn(`${tag} HTTP ${res.status}`)
      return {
        decisions: new Map(),
        finishReason: null,
        contentChars: 0,
        parseError: `HTTP ${res.status}`,
        truncated: false,
      }
    }
    const data = (await res.json()) as {
      choices?: Array<{ finish_reason?: string | null; message?: { content?: string | null } }>
    }
    const choice = data.choices?.[0]
    const finishReason = choice?.finish_reason ?? null
    const content = choice?.message?.content ?? ''
    const truncated = finishReason === 'length'
    if (truncated) {
      console.warn(
        `${tag} response truncated by max_tokens`,
        JSON.stringify({ finishReason, contentChars: content.length, maxTokens: VERIFIER_MAX_COMPLETION_TOKENS }),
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
    return {
      decisions: parsed.decisions,
      finishReason,
      contentChars: content.length,
      parseError: parsed.parseError,
      truncated,
    }
  } catch (err) {
    if (!signal?.aborted) {
      const timedOut = ctrl.signal.aborted
      console.warn(
        `${tag} failed${timedOut ? ` (timeout after ${VERIFIER_TIMEOUT_MS}ms)` : ''}:`,
        err instanceof Error ? err.message : String(err),
      )
    }
    return {
      decisions: new Map(),
      finishReason: null,
      contentChars: 0,
      parseError: 'transport_error',
      truncated: false,
    }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onParent)
  }
}

function verifierBatchNeedsRecovery(outcome: VerifierHttpOutcome): boolean {
  return outcome.truncated && (outcome.contentChars === 0 || outcome.parseError != null)
}

async function callMuseEmberVerifierBatch(
  input: VerifierBatchInput,
  transport: VerifierTransport,
  batchIndex: number,
  batchCount: number,
  signal?: AbortSignal,
): Promise<Map<number, VerifierBatchDecision>> {
  const tag = `[free-chat] citation-verifier batch ${batchIndex + 1}/${batchCount} (${input.claims.length} claims)`
  const outcome = await postMuseEmberVerifierJson(input, transport, tag, signal)
  if (
    !verifierBatchNeedsRecovery(outcome) ||
    input.claims.length <= 1 ||
    signal?.aborted
  ) {
    return outcome.decisions
  }
  const mid = Math.ceil(input.claims.length / 2)
  const leftClaims = input.claims.slice(0, mid)
  const rightClaims = input.claims.slice(mid)
  const subsetSources = (claims: VerifierPromptClaim[]) => {
    const sources: Record<string, VerifierPromptSource> = {}
    for (const c of claims) {
      const src = input.sources[c.sourceKey]
      if (src) sources[c.sourceKey] = src
    }
    return sources
  }
  console.warn(
    `${tag} recovering from truncated empty verifier output by splitting ${input.claims.length} claims -> ${leftClaims.length}+${rightClaims.length}`,
  )
  const [left, right] = await Promise.all([
    callMuseEmberVerifierBatch(
      { sources: subsetSources(leftClaims), claims: leftClaims },
      transport,
      batchIndex,
      batchCount,
      signal,
    ),
    callMuseEmberVerifierBatch(
      { sources: subsetSources(rightClaims), claims: rightClaims },
      transport,
      batchIndex,
      batchCount,
      signal,
    ),
  ])
  const merged = new Map<number, VerifierBatchDecision>()
  mergeVerifierDecisions(merged, left)
  mergeVerifierDecisions(merged, right)
  return merged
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
  /** URLs whose passage list order is harness embedding rank (not multi-fetch / backfill page order). */
  passageEmbeddingRankKeys?: ReadonlySet<string>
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
    await Promise.all(
      [...ytUrlKeysByVideoId.entries()].map(async ([videoId, info]) => {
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
  const promptSourcesMeta: Record<string, Pick<VerifierPromptSource, 'title' | 'url'>> = {}
  const passageSlicesBySourceKey = new Map<string, string[]>()
  const promptClaims: VerifierPromptClaim[] = []
  let sourceSeq = 0

  const uniqueKeys = [...claimsByUrlKey.keys()]
  for (const urlKey of uniqueKeys) {
    const src = sourceByKey.get(urlKey)
    const passages = opts.rawPassagesByUrl.get(urlKey) ?? []
    if (!src || !passages.length) continue
    const built = buildVerifierPassageParts(passages, {
      embeddingRankOrder: opts.passageEmbeddingRankKeys?.has(urlKey) ?? false,
    })
    if (!built.passage) continue
    const sKey = `s${++sourceSeq}`
    sourceKeyMap.set(urlKey, sKey)
    promptSourcesMeta[sKey] = {
      title: src.title || src.url,
      url: src.url,
    }
    passageSlicesBySourceKey.set(sKey, built.passageSlices.length ? built.passageSlices : [built.passage])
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
    promptClaims.length > 0
      ? await verifyClaimsAcrossPassageSlices(
          promptClaims,
          promptSourcesMeta,
          passageSlicesBySourceKey,
          verifier,
          opts.signal,
        )
      : new Map()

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