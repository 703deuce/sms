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
  stripHtmlToText,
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
        addPassage(rawPassagesByUrl, key, text)
        fetched++
      }
    }),
  )
  return fetched
}

/**
 * Select the most relevant verbatim contiguous windows of a source's passage(s) for the verifier
 * prompt so long 40KB+ pages stay fast and within token budget without breaking verbatim sentences.
 */
export function selectVerifierPassage(
  passages: string[],
  claimsForUrl: string[],
  maxChars = VERIFIER_MAX_PASSAGE_CHARS,
): string {
  const cleaned = [...passages]
    .map((p) => cleanPassageText(p))
    .filter((p) => p.length >= 16)
    .sort((a, b) => b.length - a.length)

  if (!cleaned.length) return ''
  const combined = cleaned.join('\n\n')
  if (combined.length <= maxChars) return combined

  const perClaimTokens: Array<Set<string>> = claimsForUrl.map((c) => {
    const set = new Set<string>()
    for (const t of c.toLowerCase().match(/[a-z0-9][a-z0-9.%$-]{1,}/g) ?? []) {
      if (t.length >= 3 || /\d/.test(t)) set.add(t)
    }
    return set
  })
  const allTokens = new Set<string>()
  for (const set of perClaimTokens) for (const t of set) allTokens.add(t)

  const winSize = 950
  const step = 750
  const windows: Array<{ idx: number; start: number; text: string; lower: string; globalScore: number }> = []
  for (let start = 0; start < combined.length; start += step) {
    let end = Math.min(combined.length, start + winSize)
    if (end < combined.length) {
      const sp = combined.indexOf(' ', end)
      if (sp >= 0 && sp - end < 80) end = sp
    }
    let s = start
    if (s > 0) {
      const sp = combined.lastIndexOf(' ', s)
      if (sp >= 0 && s - sp < 80) s = sp + 1
    }
    const text = combined.slice(s, end).trim()
    if (!text) continue
    const lower = text.toLowerCase()
    let globalScore = start === 0 ? 1.5 : 0
    for (const tok of allTokens) {
      if (lower.includes(tok)) globalScore += /\d/.test(tok) ? 3 : 1
    }
    windows.push({ idx: windows.length, start: s, text, lower, globalScore })
  }

  const picked: typeof windows = []
  const pickedIdx = new Set<number>()
  let budget = maxChars

  const tryPick = (w: (typeof windows)[number]): boolean => {
    if (pickedIdx.has(w.idx)) return false
    if (w.text.length + 6 > budget && picked.length > 0) return false
    picked.push(w)
    pickedIdx.add(w.idx)
    budget -= w.text.length + 6
    return true
  }

  // Round-robin per-claim window selection so multi-citation sources (e.g. [3] cited for 3 distinct claims)
  // always get passage coverage for EVERY individual claim rather than one numeric-heavy claim crowding out others.
  if (perClaimTokens.length > 1) {
    const rankedPerClaim = perClaimTokens.map((toks) =>
      [...windows]
        .map((w) => {
          let sc = 0
          for (const tok of toks) {
            if (w.lower.includes(tok)) sc += /\d/.test(tok) ? 3 : 1
          }
          return { w, sc }
        })
        .sort((a, b) => b.sc - a.sc),
    )
    const maxRounds = Math.min(3, windows.length)
    for (let round = 0; round < maxRounds && budget >= 300; round++) {
      for (const ranked of rankedPerClaim) {
        if (budget < 300) break
        const candidate = ranked.find((r) => r.sc > 0 && !pickedIdx.has(r.w.idx))
        if (candidate) tryPick(candidate.w)
      }
    }
  }

  const rankedGlobal = [...windows].sort((a, b) => b.globalScore - a.globalScore)
  for (const w of rankedGlobal) {
    if (budget < 300) break
    tryPick(w)
  }

  picked.sort((a, b) => a.start - b.start)
  return picked.map((w) => w.text).join('\n...\n')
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
    // Fail-closed on malformed / truncated JSON, but never silently.
    return { decisions: out, parseError: err instanceof Error ? err.message : String(err) }
  }
  return { decisions: out, parseError: null }
}

/**
 * Split a verifier input into parallel batches of at most VERIFIER_BATCH_SIZE claims.
 * Each batch carries ONLY the sources referenced by its own claims, so every prompt and
 * every JSON response stays small (well under max_tokens: 4096) and fast.
 */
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

/**
 * One structured JSON verification call to Muse Ember 1.1 for a single (<= 12 claim) batch.
 * Fail-closed per batch: on HTTP error, timeout, truncation or malformed JSON it logs a warning
 * and returns an empty map for THIS batch only; other batches keep their verified results.
 */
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

/**
 * Batched structured JSON verification via Muse Ember 1.1.
 *
 * Claims are split into parallel batches of VERIFIER_BATCH_SIZE (12), each sent with only the
 * sources its claims reference, and the per-batch decisions are merged by claim id. A batch that
 * errors, times out, or returns truncated JSON drops only its own claims; verified claims from
 * every other batch are preserved. Fail-closed per batch: if the API key is missing, or a batch
 * fails, that batch contributes nothing, so zero unverified citations can ever slip through.
 */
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
      // Only accept ids that belong to this batch so a stray id can never overwrite another batch.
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

/**
 * Attach verified YouTube timestamp metadata & ?v=<id>&t=<sec>s deep-link URL to an
 * already-verified verbatim highlight (Strict Citation Rule: only called after
 * verifyVerbatimQuoteInPassages succeeds).
 */
export function attachYoutubeTranscriptMetadata(
  checked: VerbatimVerificationResult,
  transcript: YoutubeTranscriptData,
): VerbatimVerificationResult {
  const matched = matchQuoteToYoutubeTimestamp(checked.highlight, transcript.segments)
  // Only a highlight that is actually located in a real transcript cue may be presented as a
  // timestamped transcript citation. A quote verified against snippet/page text stays a web citation
  // (never a fabricated 00:00 / &t=0s timestamp).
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

  // UX-005: resolve timed YouTube transcripts for any cited YouTube video URLs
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

  // UX-006: report the real outcome of every cited YouTube transcript lookup (cached warm fetch or
  // on-demand fetch); "found" is true only when timestamped cues were actually obtained.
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

  for (const urlKey of uniqueKeys) {
    const src = sourceByKey.get(urlKey)
    const passages = opts.rawPassagesByUrl.get(urlKey) ?? []
    if (!src || !passages.length) continue
    const passage = selectVerifierPassage(passages, claimsByUrlKey.get(urlKey) ?? [], perSourceBudget)
    if (!passage) continue
    if (totalSourceChars + passage.length > VERIFIER_MAX_TOTAL_SOURCE_CHARS && sourceSeq > 0) continue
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
