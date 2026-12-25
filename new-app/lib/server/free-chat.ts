import { setMaxListeners } from 'node:events'
import type { PromptImage } from '@/lib/server/agent-lab-harness'
import crypto from 'node:crypto'
import type { NextRequest, NextResponse } from 'next/server'
import { harness, HISTORY_TYPES } from '@/lib/server/agent-lab-harness'
import { sessionLog } from '@/lib/server/agent-lab-read'
import { redactSecrets } from '@/lib/server/agent-lab'
import {
  addPassage,
  extractCitationOccurrences,
  extractSourcesWithSnippets,
  isSyntheticToolControlText,
  splitEmbeddingRankedPageChunks,
  extractYoutubeVideoId,
  stripStreamingCitationLinks,
  findMarkdownWebLinks,
  normalizeEvidenceUrl,
  type VerifiedCitation,
  type YouTubeCitationMetadata,
} from '@/lib/source-evidence'
import { verifyFreeChatCitations } from '@/lib/server/citation-verifier'
import { fetchRelatedImages, filterValidMedia, type FreeChatImage } from '@/lib/server/free-chat-images'
import {
  fetchRelatedVideos,
  fetchYoutubeTranscript,
  formatYoutubeTranscriptForPrompt,
  searchYoutubeVideoIds,
  type YoutubeTranscriptData,
} from '@/lib/server/free-chat-videos'
import {
  buildClockLine,
  CALCULATE_TOOL_DESCRIPTION,
  NO_MENTAL_MATH_RULE,
  calculatorWidgetFromHarnessRecord,
  runCalculation,
  type CalculationRecord,
} from '@/lib/server/free-chat-calc'
import { classifyCalculatorIntent, resolveInstantWidget } from '@/lib/server/free-chat-widgets'
import {
  normalizeFreeChatDepth,
  sanitizeSiteDomain,
  type FreeChatDepth,
  type FreeChatFocus,
  type FreeChatVideo,
  type FreeChatWidget,
} from '@/lib/free-chat-types'
import {
  PARTIAL_PRESERVE_MIN_CHARS as TURN_PARTIAL_PRESERVE_MIN_CHARS,
  buildAttachmentUserPromptPrefix,
  buildAttachedFilePromptBlocks,
  assistantTextAfterLastUserMessage,
  recoverWaitShouldContinue,
  resolveFreeChatFollowTurnEnd,
  sessionRecoverAwaitingAnswer,
  sessionTurnStillAwaitingAssistant,
  shouldRunSilentAnswerFallback,
  type FreeChatSessionLogEvent,
  type FreeChatTextAttachment,
} from '@/lib/free-chat-turn-policy'
import { shouldUseMultimodalFreeChatPath } from '@/lib/free-chat-turn-routing'

export type { FreeChatDepth, FreeChatFocus, FreeChatImage, FreeChatVideo, FreeChatWidget }

export const FREE_CHAT_DAILY_LIMIT = 5
export const FREE_CHAT_MAX_CHARS = 2000
export const FREE_CHAT_COOKIE = 'tv_fc_v1'
export const FREE_CHAT_CUSTOMER = 'free-chat'

const HOST_JOBS = '/opt/agent/workspace/jobs/'
export interface LayeredTimeouts {
  researchSoftCapMs: number
  streamIdleTimeoutMs: number
  turnCeilingMs: number
}

export const PARTIAL_PRESERVE_MIN_CHARS = TURN_PARTIAL_PRESERVE_MIN_CHARS
export const SSE_KEEPALIVE_INTERVAL_MS = 10_000

export type { FreeChatTextAttachment }
export {
  assistantTextAfterLastUserMessage,
  buildAttachedFilePromptBlocks,
  buildAttachmentUserPromptPrefix,
  lastCustomerUserMessageSeq,
  recoverWaitShouldContinue,
  resolveFreeChatFollowTurnEnd,
  sessionRecoverAwaitingAnswer,
  sessionTurnStillAwaitingAssistant,
  shouldRunSilentAnswerFallback,
} from '@/lib/free-chat-turn-policy'

const pendingHarnessCancelChatIds = new Set<string>()
const FREE_CHAT_RECOVER_WAIT_MS = 180_000
const FREE_CHAT_RECOVER_POLL_MS = 200

export function markFreeChatHarnessCancel(chatId: string): void {
  pendingHarnessCancelChatIds.add(chatId)
}

function isFreeChatHarnessCancelPending(chatId: string): boolean {
  return pendingHarnessCancelChatIds.has(chatId)
}

async function sleepMs(ms: number, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new DOMException('Aborted', 'AbortError'))
      },
      { once: true },
    )
  })
}

async function readHarnessSessionRunning(
  c: Awaited<ReturnType<typeof harness>>,
  sessionId: string,
): Promise<boolean> {
  const st = await c.remote.session.state({ sessionId }).catch(() => null)
  return Boolean(st?.ok && st.value.running)
}

export const EVIDENCE_CAPS: Record<FreeChatDepth, number> = {
  speed: 48_000,
  standard: 48_000,
  balanced: 48_000,
  deep: 80_000,
}

const RESEARCH_SOFT_CAP_BALANCED_MS = 34_000
const RESEARCH_SOFT_CAP_DEEP_MS = 55_000
const STREAM_IDLE_TIMEOUT_MS = 25_000
const TURN_TIMEOUT_BALANCED_MS = 110_000
const TURN_TIMEOUT_DEEP_MS = 155_000

export function resolveLayeredTimeouts(focus: FreeChatFocus, depth: FreeChatDepth): LayeredTimeouts {
  const norm = normalizeFreeChatDepth(depth)
  if (norm === 'deep' || focus === 'discussions') {
    return {
      researchSoftCapMs: RESEARCH_SOFT_CAP_DEEP_MS,
      streamIdleTimeoutMs: STREAM_IDLE_TIMEOUT_MS,
      turnCeilingMs: TURN_TIMEOUT_DEEP_MS,
    }
  }
  return {
    researchSoftCapMs: RESEARCH_SOFT_CAP_BALANCED_MS,
    streamIdleTimeoutMs: STREAM_IDLE_TIMEOUT_MS,
    turnCeilingMs: TURN_TIMEOUT_BALANCED_MS,
  }
}

export function resolveTurnTimeoutMs(focus: FreeChatFocus, depth: FreeChatDepth): number {
  return resolveLayeredTimeouts(focus, depth).turnCeilingMs
}

/** Trim a partial streamed response cleanly at the last complete sentence/paragraph boundary without discarding >= 80 chars. */
export function finalizePartialText(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.length < PARTIAL_PRESERVE_MIN_CHARS) return ''
  // Already ends cleanly on terminal punctuation or code block
  if (/[.!?]["'\)\]]*$|```$/.test(trimmed)) return trimmed
  const lastBreak = Math.max(
    trimmed.lastIndexOf('\n\n'),
    trimmed.lastIndexOf('. '),
    trimmed.lastIndexOf('! '),
    trimmed.lastIndexOf('? '),
  )
  if (lastBreak >= Math.floor(trimmed.length * 0.55)) {
    const cut = trimmed.slice(0, lastBreak + 1).trim()
    if (cut.length >= PARTIAL_PRESERVE_MIN_CHARS) return cut
  }
  return trimmed
}

/** Section 7 sentence-boundary chunker (1,200 chars with 150-char overlap). */
export function chunkEvidenceText(text: string, maxChars = 1200, overlapChars = 150): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  if (clean.length <= maxChars) return [clean]
  const out: string[] = []
  let start = 0
  while (start < clean.length) {
    let end = Math.min(clean.length, start + maxChars)
    if (end < clean.length) {
      const slice = clean.slice(start, end)
      const boundary = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '))
      if (boundary > Math.floor(maxChars * 0.5)) {
        end = start + boundary + 1
      }
    }
    const piece = clean.slice(start, end).trim()
    if (piece) out.push(piece)
    if (end >= clean.length) break
    start = Math.max(start + 1, end - overlapChars)
  }
  return out
}

/** Section 7 3-strike / 60s circuit breaker for /rank_chunks silent fallback to lead truncation. */
export function createRankCircuitBreaker(maxFailures = 3, openMs = 60_000, nowFn: () => number = () => Date.now()) {
  let failures = 0
  let openUntil = 0
  return {
    isOpen(): boolean {
      const now = nowFn()
      if (openUntil > now) return true
      if (openUntil !== 0 && openUntil <= now) {
        openUntil = 0
        failures = 0
      }
      return false
    },
    recordSuccess(): void {
      failures = 0
      openUntil = 0
    },
    recordFailure(): void {
      failures += 1
      if (failures >= maxFailures) {
        openUntil = nowFn() + openMs
      }
    },
    getState() {
      return { failures, openUntil }
    },
  }
}

/** Pre-warmed :6203 session pool (3-5 idle sessions, 5-min TTL, strict per-user isolation: popped once, never reused). */
export interface WarmSessionEntry {
  sessionId: string
  createdAt: number
}

export function createWarmSessionPool(opts: {
  targetSize?: number
  maxSize?: number
  ttlMs?: number
  createSession: (sessionId: string) => Promise<boolean>
  nowFn?: () => number
}) {
  const targetSize = opts.targetSize ?? 3
  const maxSize = opts.maxSize ?? 5
  const ttlMs = opts.ttlMs ?? 5 * 60_000
  const nowFn = opts.nowFn ?? (() => Date.now())
  const idle: WarmSessionEntry[] = []
  let warming = 0

  const pruneExpired = () => {
    const cutoff = nowFn() - ttlMs
    for (let i = idle.length - 1; i >= 0; i--) {
      if (idle[i].createdAt < cutoff) idle.splice(i, 1)
    }
  }

  const replenish = () => {
    pruneExpired()
    const needed = Math.min(maxSize, targetSize) - (idle.length + warming)
    for (let i = 0; i < needed; i++) {
      warming += 1
      const sid = crypto.randomUUID()
      void opts
        .createSession(sid)
        .then((ok) => {
          if (ok && idle.length < maxSize) {
            idle.push({ sessionId: sid, createdAt: nowFn() })
          }
        })
        .catch(() => {})
        .finally(() => {
          warming = Math.max(0, warming - 1)
        })
    }
  }

  return {
    acquire(): string | null {
      pruneExpired()
      const entry = idle.shift() ?? null
      replenish()
      return entry ? entry.sessionId : null
    },
    replenish,
    size(): number {
      pruneExpired()
      return idle.length
    },
  }
}

let globalWarmSessionPool: ReturnType<typeof createWarmSessionPool> | null = null
function getGlobalWarmSessionPool(remoteCreate: (sessionId: string) => Promise<boolean>) {
  if (!globalWarmSessionPool) {
    globalWarmSessionPool = createWarmSessionPool({
      targetSize: 3,
      maxSize: 5,
      ttlMs: 5 * 60_000,
      createSession: remoteCreate,
    })
  }
  return globalWarmSessionPool
}

export type FreeChatHistoryItem = {
  role: 'user' | 'assistant'
  text: string
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_HISTORY_MESSAGES = 12
const MAX_HISTORY_MSG_CHARS = 2_000
const MAX_HISTORY_TOTAL_CHARS = 16_000

export function isValidUuid(raw: unknown): raw is string {
  return typeof raw === 'string' && UUID_RE.test(raw.trim())
}

/**
 * Derive a deterministic, visitor-scoped harness session UUID from (session.vid, clientChatId)
 * so switching saved threads resumes the thread's real server session with strict per-user isolation.
 */
export function deriveScopedChatId(vid: string, clientChatId: string): string {
  const digest = crypto
    .createHmac('sha256', hmacSecret())
    .update(`fc-thread:${vid}:${clientChatId.trim().toLowerCase()}`)
    .digest()
  // Format first 16 bytes as RFC-4122 UUID (version 5 / variant 10xx)
  digest[6] = (digest[6] & 0x0f) | 0x50
  digest[8] = (digest[8] & 0x3f) | 0x80
  const hex = digest.subarray(0, 16).toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

/** Bound and sanitize client-supplied conversation history (accepting either `text` or `content`). */
export function sanitizeHistory(raw: unknown): FreeChatHistoryItem[] {
  let arr: unknown = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    try {
      arr = JSON.parse(trimmed)
    } catch {
      return []
    }
  }
  if (!Array.isArray(arr)) return []

  const cleaned: FreeChatHistoryItem[] = []
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const role = rec.role === 'user' || rec.role === 'assistant' ? rec.role : null
    if (!role) continue
    const rawText = typeof rec.text === 'string' ? rec.text : typeof rec.content === 'string' ? rec.content : ''
    const text = rawText.replace(/\u0000/g, '').trim().slice(0, MAX_HISTORY_MSG_CHARS)
    if (!text) continue
    cleaned.push({ role, text })
  }

  // Keep the most recent turns within both message-count and total-char caps.
  const recent = cleaned.slice(-MAX_HISTORY_MESSAGES)
  const bounded: FreeChatHistoryItem[] = []
  let totalChars = 0
  for (let i = recent.length - 1; i >= 0; i--) {
    const item = recent[i]
    const remaining = MAX_HISTORY_TOTAL_CHARS - totalChars
    if (remaining <= 0) break
    const clipped = item.text.length > remaining ? item.text.slice(0, remaining) : item.text
    bounded.unshift({ role: item.role, text: clipped })
    totalChars += clipped.length
  }
  return bounded
}

export type FreeChatSession = {
  vid: string
  chatId: string
  day: string
  used: number
}

export type FreeChatSource = {
  title: string
  url: string
  domain: string
  excerpt?: string
  highlight?: string
  fragmentUrl?: string
  verified?: boolean
  claims?: Record<string, import('@/lib/source-evidence').ClaimEvidence>
} & YouTubeCitationMetadata

export type FreeChatActivity = {
  id: string
  kind: 'thinking' | 'search' | 'fetch' | 'writing'
  label: string
  detail?: string
  /** Structured search query emitted on search tool calls (UX-006). */
  query?: string
  /** Structured target domain emitted on fetch tool calls (UX-006). */
  domain?: string
  done: boolean
}

/** Collapse whitespace and truncate cleanly for SSE activity pills (no free-text regex classification). */
export function compactActivityText(raw: string, maxLen = 72): string {
  const normalized = raw.replace(/\s+/g, ' ').trim()
  if (!normalized) return ''
  return normalized.length > maxLen ? normalized.slice(0, maxLen).trimEnd() + '…' : normalized
}

/** Extract the structured query argument from a search tool call. */
export function extractSearchQueryFromArgs(args: Record<string, unknown>): string {
  const direct = typeof args.query === 'string' ? args.query : typeof args.q === 'string' ? args.q : ''
  if (direct.trim()) return direct.replace(/\s+/g, ' ').trim()
  if (Array.isArray(args.queries)) {
    const first = args.queries.find((item): item is string => typeof item === 'string' && item.trim().length > 0)
    if (first) return first.replace(/\s+/g, ' ').trim()
  }
  return ''
}

/**
 * UX-006: Build a query-aware SSE activity step strictly from a live structured tool call
 * (actual search query, fetched URL/domain, YouTube video URL, or server calculation).
 */
export function buildToolStartActivity(
  callId: string,
  toolName: string,
  args: Record<string, unknown>,
): FreeChatActivity {
  if (toolName.includes('search')) {
    const rawQuery = extractSearchQueryFromArgs(args)
    const concise = compactActivityText(rawQuery, 72)
    return {
      id: callId,
      kind: 'search',
      label: concise ? `Searching "${concise}"…` : 'Searching the web…',
      detail: rawQuery || undefined,
      query: rawQuery || undefined,
      done: false,
    }
  }
  if (toolName === 'calculate') {
    return {
      id: callId,
      kind: 'thinking',
      label: 'Verifying calculation…',
      done: false,
    }
  }
  if (toolName.includes('fetch')) {
    const url = typeof args.url === 'string' ? args.url.trim() : ''
    const dom = domainOf(url)
    const ytId = extractYoutubeVideoId(url)
    if (ytId) {
      return {
        id: callId,
        kind: 'fetch',
        label: 'Reading YouTube transcript…',
        detail: url || undefined,
        domain: 'youtube.com',
        done: false,
      }
    }
    return {
      id: callId,
      kind: 'fetch',
      label: dom ? `Reading ${dom}…` : 'Reading page…',
      detail: url || undefined,
      domain: dom || undefined,
      done: false,
    }
  }
  return {
    id: callId,
    kind: 'thinking',
    label: 'Checking sources…',
    done: false,
  }
}

/**
 * UX-006: Transition a live tool activity step to its completed plain-English state
 * (e.g. Searched "<query>", Read <domain>, Verified calculation: <result>).
 */
function humanizeCalcKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function formatCalcJsonValue(value: unknown, depth = 0): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim()
  if (depth >= 2) return ''
  if (Array.isArray(value)) {
    return value
      .slice(0, 4)
      .map((item) => formatCalcJsonValue(item, depth + 1))
      .filter(Boolean)
      .join(', ')
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    const parts: string[] = []
    for (const [k, v] of entries) {
      const formatted = formatCalcJsonValue(v, depth + 1)
      if (!formatted) continue
      const label = humanizeCalcKey(k)
      parts.push(label ? `${label}: ${formatted}` : formatted)
      if (parts.length >= 4) break
    }
    return parts.join(', ')
  }
  return ''
}

/**
 * Format raw server-side calculate tool output into a clean plain-English summary for SSE activity
 * steps so raw JSON objects/arrays never leak into "Verified calculation: ..." (BE-CHAT-04).
 */
export function formatCalculationActivitySummary(raw: string): string {
  const cleaned = (raw ?? '').trim()
  if (!cleaned) return ''
  // If output contains "printed\n=> result", focus on the final expression result
  const arrowIdx = cleaned.lastIndexOf('=>')
  const candidate = (arrowIdx >= 0 ? cleaned.slice(arrowIdx + 2) : cleaned).replace(/\s+/g, ' ').trim()
  if (!candidate) return ''

  // Parse valid JSON objects / arrays / quoted strings into clean plain English
  if (candidate.startsWith('{') || candidate.startsWith('[') || (candidate.startsWith('"') && candidate.endsWith('"'))) {
    try {
      const parsed = JSON.parse(candidate) as unknown
      const formatted = formatCalcJsonValue(parsed)
      if (formatted) return compactActivityText(formatted, 60)
    } catch {
      // Truncated or non-standard JSON-like string: strip raw JSON punctuation into readable key: value pairs
      const pairs: string[] = []
      const pairRe = /"([^"]+)"\s*:\s*("([^"]*)"|[-+]?\d+(?:\.\d+)?|true|false)/g
      let m: RegExpExecArray | null
      while ((m = pairRe.exec(candidate)) !== null && pairs.length < 4) {
        const label = humanizeCalcKey(m[1])
        const val = m[3] !== undefined ? m[3].trim() : m[2]
        if (label && val) pairs.push(`${label}: ${val}`)
      }
      if (pairs.length > 0) return compactActivityText(pairs.join(', '), 60)
      return ''
    }
  }

  return compactActivityText(candidate, 60)
}

export function buildToolDoneActivity(
  prev: FreeChatActivity,
  opts?: {
    isCalc?: boolean
    calcRaw?: string
    calcOk?: boolean
    videoTitle?: string
    /** True only when a YouTube transcript with timestamped cues was actually obtained. */
    transcriptFound?: boolean
  },
): FreeChatActivity {
  if (opts?.isCalc) {
    const raw = (opts.calcRaw ?? '').replace(/\s+/g, ' ').trim()
    const ok = opts.calcOk ?? !raw.startsWith('Calculation error')
    const summary = formatCalculationActivitySummary(raw)
    return {
      ...prev,
      label: ok
        ? summary
          ? `Verified calculation: ${summary}`
          : 'Verified calculation'
        : 'Calculation tool returned an error',
      done: true,
    }
  }
  if (prev.kind === 'search') {
    const rawQuery = (prev.query ?? prev.detail ?? '').trim()
    const concise = compactActivityText(rawQuery, 72)
    return {
      ...prev,
      label: concise ? `Searched "${concise}"` : 'Searched the web',
      done: true,
    }
  }
  if (prev.kind === 'fetch') {
    const isYt = Boolean(prev.detail && extractYoutubeVideoId(prev.detail))
    if (isYt) {
      return { ...prev, label: buildYoutubeTranscriptDoneLabel(opts?.transcriptFound === true, opts?.videoTitle), done: true }
    }
    const dom = prev.domain || (prev.detail ? domainOf(prev.detail) : '')
    return {
      ...prev,
      label: dom ? `Read ${dom}` : 'Read page',
      done: true,
    }
  }
  return { ...prev, done: true }
}

/**
 * UX-006: Completed YouTube transcript step label from the REAL fetch outcome.
 * Never claims "Read YouTube transcript" when the transcript fetch failed or returned no cues.
 */
export function buildYoutubeTranscriptDoneLabel(found: boolean, videoTitle?: string): string {
  if (!found) return 'No YouTube transcript available'
  const title = videoTitle ? compactActivityText(videoTitle, 52) : ''
  return title ? `Read YouTube transcript: ${title}` : 'Read YouTube transcript'
}

/** UX-006: Real-time citation verification phase activity step. */
export function buildVerifyActivity(stage: 'start' | 'done', verifiedCount = 0): FreeChatActivity {
  if (stage === 'start') {
    return {
      id: 'verify',
      kind: 'thinking',
      label: 'Verifying citations…',
      done: false,
    }
  }
  return {
    id: 'verify',
    kind: 'thinking',
    label:
      verifiedCount > 0
        ? `Verified ${verifiedCount} ${verifiedCount === 1 ? 'citation' : 'citations'}`
        : 'Checked citations',
    done: true,
  }
}

const g = globalThis as typeof globalThis & {
  __transovoFreeChatIpCounts?: Map<string, { day: string; count: number }>
  __transovoFreeChatVidCounts?: Map<string, { day: string; count: number }>
}
const ipCounts = (g.__transovoFreeChatIpCounts ??= new Map())
const vidCounts = (g.__transovoFreeChatVidCounts ??= new Map())

function utcDay(): string {
  return new Date().toISOString().slice(0, 10)
}

function hmacSecret(): string {
  return (
    process.env.FREE_CHAT_COOKIE_SECRET?.trim() ||
    process.env.AGENT_LAB_TOKEN?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    'transovo-free-chat-v1-fallback'
  )
}

function signPayload(b64: string): string {
  return crypto.createHmac('sha256', hmacSecret()).update(b64).digest('base64url')
}

export function encodeSessionCookie(s: FreeChatSession): string {
  const b64 = Buffer.from(JSON.stringify(s), 'utf8').toString('base64url')
  return `${b64}.${signPayload(b64)}`
}

export function decodeSessionCookie(raw: string | undefined): FreeChatSession | null {
  if (!raw) return null
  const dot = raw.indexOf('.')
  if (dot <= 0) return null
  const b64 = raw.slice(0, dot)
  const sig = raw.slice(dot + 1)
  const expected = signPayload(b64)
  if (sig.length !== expected.length) return null
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'))
    if (
      typeof parsed?.vid !== 'string' ||
      typeof parsed?.chatId !== 'string' ||
      typeof parsed?.day !== 'string' ||
      typeof parsed?.used !== 'number'
    ) {
      return null
    }
    if (!/^[0-9a-f-]{36}$/.test(parsed.chatId)) return null
    return parsed as FreeChatSession
  } catch {
    return null
  }
}

export function clientIp(request: NextRequest): string {
  const fwd = request.headers.get('x-forwarded-for')
  if (fwd) {
    const first = fwd.split(',')[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  const real = request.headers.get('x-real-ip')?.trim()
  if (real) return real.slice(0, 64)
  return 'unknown'
}

const MAX_TRACKED_KEYS = 10_000

function pruneOldEntries(map: Map<string, { day: string; count: number }>, today: string) {
  if (map.size < 2000) return
  for (const [k, v] of map) {
    if (v.day !== today) map.delete(k)
  }
  while (map.size > MAX_TRACKED_KEYS) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
}

export function getOrCreateSession(request: NextRequest): { session: FreeChatSession; ip: string; effectiveUsed: number; remaining: number } {
  const today = utcDay()
  const ip = clientIp(request)
  pruneOldEntries(ipCounts, today)
  pruneOldEntries(vidCounts, today)

  const decoded = decodeSessionCookie(request.cookies.get(FREE_CHAT_COOKIE)?.value)
  let session: FreeChatSession
  if (decoded) {
    session = decoded.day === today ? decoded : { ...decoded, day: today, used: 0 }
  } else {
    session = {
      vid: crypto.randomUUID(),
      chatId: crypto.randomUUID(),
      day: today,
      used: 0,
    }
  }

  const ipEntry = ipCounts.get(ip)
  const ipUsed = ipEntry && ipEntry.day === today ? ipEntry.count : 0
  const vidEntry = vidCounts.get(session.vid)
  const vidUsed = vidEntry && vidEntry.day === today ? vidEntry.count : 0

  const effectiveUsed = Math.max(session.used, vidUsed, ip === 'unknown' ? 0 : ipUsed)
  const remaining = Math.max(0, FREE_CHAT_DAILY_LIMIT - effectiveUsed)
  return { session: { ...session, used: effectiveUsed }, ip, effectiveUsed, remaining }
}

export function recordTurnUsage(session: FreeChatSession, ip: string): { session: FreeChatSession; remaining: number } {
  const today = utcDay()
  const nextUsed = session.used + 1
  vidCounts.set(session.vid, { day: today, count: nextUsed })
  if (ip !== 'unknown') {
    const cur = ipCounts.get(ip)
    const curCount = cur && cur.day === today ? cur.count : 0
    ipCounts.set(ip, { day: today, count: Math.max(curCount + 1, nextUsed) })
  }
  const updated: FreeChatSession = { ...session, day: today, used: nextUsed }
  return { session: updated, remaining: Math.max(0, FREE_CHAT_DAILY_LIMIT - nextUsed) }
}

export function setSessionCookie(res: NextResponse | Response, session: FreeChatSession): void {
  const val = encodeSessionCookie(session)
  const isProd = process.env.NODE_ENV === 'production'
  const cookie = [
    `${FREE_CHAT_COOKIE}=${val}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 30}`,
    ...(isProd ? ['Secure'] : []),
  ].join('; ')
  res.headers.append('Set-Cookie', cookie)
}

export const FREE_CHAT_MAX_SOURCES_BY_MODE: Record<FreeChatDepth, number> = {
  speed: 12,
  standard: 12,
  balanced: 12,
  deep: 20,
}
export const FREE_CHAT_MAX_SOURCES = 12

export function maxSourcesForDepth(depth?: FreeChatDepth): number {
  if (depth && depth in FREE_CHAT_MAX_SOURCES_BY_MODE) return FREE_CHAT_MAX_SOURCES_BY_MODE[depth]
  return FREE_CHAT_MAX_SOURCES
}

/** Dedupe key: lower-case host without www, no hash, no tracking params, no trailing slash. */
export function normalizeSourceUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl)
    u.hash = ''
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, '')
    u.protocol = 'https:'
    for (const k of [...u.searchParams.keys()]) {
      const lk = k.toLowerCase()
      if (lk.startsWith('utm_') || lk === 'fbclid' || lk === 'gclid' || lk === 'ref') u.searchParams.delete(k)
    }
    let out = u.toString()
    if (out.endsWith('?')) out = out.slice(0, -1)
    if (u.pathname.length > 1 && out.endsWith('/')) out = out.slice(0, -1)
    if (u.pathname === '/' && !u.search && out.endsWith('/')) out = out.slice(0, -1)
    return out
  } catch {
    return rawUrl.trim()
  }
}

const PRIMARY_DOMAINS = [
  'stripe.com', 'adyen.com', 'paypal.com', 'squareup.com', 'shopify.com', 'nist.gov', 'github.com',
  'openai.com', 'anthropic.com', 'google.com', 'microsoft.com', 'apple.com', 'amazon.com', 'aws.amazon.com',
  'cloudflare.com', 'mozilla.org', 'wikipedia.org', 'twilio.com', 'telnyx.com', 'vercel.com', 'europa.eu',
]
const MAJOR_NEWS_DOMAINS = [
  'reuters.com', 'apnews.com', 'bloomberg.com', 'nytimes.com', 'wsj.com', 'ft.com', 'bbc.com', 'bbc.co.uk',
  'theverge.com', 'techcrunch.com', 'wired.com', 'arstechnica.com', 'cnbc.com', 'economist.com', 'nature.com',
]
const LOW_TRUST_HINTS = ['calculator', 'randomtools', 'xerobit', 'payable.at', 'feecalculator', 'tools.']

function hostMatches(domain: string, base: string): boolean {
  return domain === base || domain.endsWith('.' + base)
}

/** Higher is more authoritative. Stable within a tier, so search order is kept among equals. */
export function sourceAuthority(domain: string, url = ''): number {
  const d = domain.toLowerCase().replace(/^www\./, '')
  if (!d) return 0
  if (LOW_TRUST_HINTS.some((h) => d.includes(h))) return -2
  if (PRIMARY_DOMAINS.some((b) => hostMatches(d, b))) return 3
  if (d.endsWith('.gov') || d.endsWith('.edu') || d.endsWith('.mil') || d.includes('.gov.') || d.includes('.edu.')) return 3
  if (d.startsWith('docs.') || d.startsWith('developer.') || url.includes('/docs')) return 2
  if (MAJOR_NEWS_DOMAINS.some((b) => hostMatches(d, b))) return 2
  return 0
}

const DISCUSSION_DOMAINS = [
  'reddit.com', 'news.ycombinator.com', 'stackexchange.com', 'stackoverflow.com', 'lobste.rs', 'lemmy.world', 'quora.com',
]
const DISCUSSION_SCRAPER_HINTS = ['sentinel-team.org', 'trustmebro.reviews']
const VIDEO_DOMAINS = ['youtube.com', 'youtu.be', 'vimeo.com']
const ACADEMIC_DOMAINS = ['arxiv.org', 'ar5iv.labs.arxiv.org', 'pubmed.ncbi.nlm.nih.gov', 'nature.com', 'sciencedirect.com', 'springer.com', 'ieee.org', 'acm.org', 'biorxiv.org', 'medrxiv.org']

export function rankSources<T extends { domain: string; url: string }>(list: T[], focus?: FreeChatFocus): T[] {
  return list
    .map((s, i) => {
      let score = sourceAuthority(s.domain, s.url)
      const d = s.domain.toLowerCase().replace(/^www\./, '')
      if (focus === 'discussions') {
        if (DISCUSSION_DOMAINS.some((b) => hostMatches(d, b))) score += 4
        if (DISCUSSION_SCRAPER_HINTS.some((h) => d.includes(h))) score -= 2
      } else if (focus === 'videos') {
        if (VIDEO_DOMAINS.some((b) => hostMatches(d, b))) score += 4
      } else if (focus === 'academic') {
        if (ACADEMIC_DOMAINS.some((b) => hostMatches(d, b)) || d.endsWith('.edu')) score += 4
      }
      return { s, i, score }
    })
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.s)
}

export function domainOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

// Source-card titles (Dec 18 2026): search results often carry page-chrome titles ("Sign in", "Start now", "Docs",
// "README.md", "LICENSE"). Swap those for a readable "domain · Page" label built from the URL path.
const GENERIC_SOURCE_TITLES = new Set([
  'sign in', 'signin', 'log in', 'login', 'start now', 'get started', 'docs', 'documentation', 'home', 'index',
  'license', 'readme', 'readme.md', 'learn more', 'welcome',
])

function isGenericSourceTitle(title: string, domain: string): boolean {
  const t = title.trim().toLowerCase()
  return t.length < 4 || t === domain.toLowerCase() || GENERIC_SOURCE_TITLES.has(t)
}

function humanizeSegment(seg: string): string {
  let s = seg
  try {
    s = decodeURIComponent(seg)
  } catch {
    // keep raw segment
  }
  const dot = s.lastIndexOf('.')
  if (dot > 0 && s.length - dot <= 5) s = s.slice(0, dot)
  return s
    .split(/[-_+]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

export function sourceLabelFromUrl(url: string, domain: string): string {
  let segments: string[] = []
  try {
    segments = new URL(url).pathname.split('/').filter(Boolean)
  } catch {
    return domain
  }
  const host = domain.toLowerCase()
  if ((host === 'github.com' || host === 'gitlab.com') && segments.length >= 2) {
    // Repo name is the meaningful label (github.com/QwenLM/Qwen-Image -> github.com · Qwen-Image)
    return `${domain} · ${segments[1]}`
  }
  const pick = [...segments].reverse().find((seg) => {
    const label = humanizeSegment(seg).trim()
    return label.length >= 3 && !GENERIC_SOURCE_TITLES.has(label.toLowerCase()) && !/^\d+$/.test(label)
  })
  return pick ? `${domain} · ${humanizeSegment(pick)}` : domain
}

export function normalizeSourceTitle(title: string, url: string, domain: string): string {
  return isGenericSourceTitle(title, domain) ? sourceLabelFromUrl(url, domain) : title
}

export function extractSourcesFromText(text: string): FreeChatSource[] {
  const found: FreeChatSource[] = []
  const seen = new Set<string>()
  const add = (url: string, title?: string) => {
    const cleanUrl = url.replace(/[),.;\]]+$/, '').trim()
    if (!/^https?:\/\//i.test(cleanUrl)) return
    const key = normalizeSourceUrl(cleanUrl)
    if (seen.has(key)) return
    const domain = domainOf(cleanUrl)
    if (!domain || domain === '127.0.0.1' || domain === 'localhost') return
    seen.add(key)
    const cleanTitle = (title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || domain
    found.push({ title: normalizeSourceTitle(cleanTitle, cleanUrl, domain), url: cleanUrl, domain })
  }

  // 1. Try JSON structure (SearXNG / search CLI JSON output)
  try {
    const parsed = JSON.parse(text)
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.results) ? parsed.results : []
    for (const r of arr) {
      if (typeof r?.url === 'string') add(r.url, typeof r.title === 'string' ? r.title : undefined)
    }
  } catch {
    // not pure JSON
  }

  // 2. Markdown links [Title](https://...)
  for (const m of text.matchAll(/\[([^\]]{2,140})\]\((https?:\/\/[^\s)]+)\)/g)) {
    const label = m[1].trim()
    add(m[2], /^\d+$/.test(label) ? domainOf(m[2]) : label)
  }

  // 3. Bare URLs
  for (const m of text.matchAll(/https?:\/\/[^\s<>"'\])]+/g)) {
    add(m[0])
  }

  return found
}

export function contentBlocksText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((b: any) => {
      if (!b || typeof b !== 'object') return false
      if (b.type === 'reasoning' || b.type === 'thinking') return false
      return b.type === 'text' || (b.type === undefined && typeof b.text === 'string')
    })
    .map((b: any) => String(b.text ?? ''))
    .join('\n')
}


function buildFocusedPrompt(
  message: string,
  focus: FreeChatFocus = 'web',
  depth: FreeChatDepth = 'balanced',
  siteDomain?: string,
): string {
  const cleanSite = focus === 'site' ? sanitizeSiteDomain(siteDomain) : ''
  const directives: string[] = []

  if (focus === 'discussions') {
    directives.push('You MUST run at least one search with site:reddit.com AND search community forums (such as site:news.ycombinator.com or Stack Exchange), and cite real Reddit (reddit.com/r/...) and community discussion threads.')
  } else if (focus === 'academic') {
    directives.push('You MUST search peer-reviewed research and academic sources using site:arxiv.org, site:pubmed.ncbi.nlm.nih.gov, site:nature.com, or site:.edu, and cite scholarly/academic pages.')
  } else if (focus === 'videos') {
    directives.push('You MUST search for video explainers, talks, demos, or reviews using site:youtube.com or site:vimeo.com and cite video pages alongside key takeaways.')
  } else if (focus === 'site' && cleanSite) {
    directives.push(`You MUST include site:${cleanSite} in EVERY web search query and ONLY cite pages hosted on ${cleanSite}.`)
  }

  const normDepth = normalizeFreeChatDepth(depth)
  if (normDepth === 'deep' || focus === 'discussions') {
    directives.push('Deep tier (20-candidate pool): run up to 5 web_search rounds and web_fetch up to 10 clean readable pages across diverse domains (at most 2 pages per registrable domain), skip any blocked/slow URL immediately without retrying, and synthesize up to 15–20 distinct verified sources within 55 seconds.')
  } else {
    directives.push('Standard tier (10-candidate pool): pull 10 candidates via focused web_search queries and web_fetch clean readable pages across diverse domains (at most 2 pages per registrable domain). Respect site blocks (401/403/429/timeout) — never retry a blocked URL; immediately advance to the next candidate, and if clean readable pages < 4, run a second web_search with refined/alternative terms to backfill fresh unblocked candidates. Synthesize 6–10 distinct verified sources within 34 seconds.')
  }

  // Vane-inspired editorial writing + Tony's natural citation density & strict bare [n](URL) contract.
  directives.push(
    "WRITING & CITATION STYLE: Write cohesive, engaging, journalistic editorial prose with clear narrative flow — an opening direct synthesis, well-structured ## sections with flowing explanatory paragraphs connecting facts across multiple sources, and a brief concluding takeaway. Use Markdown tables only for genuinely tabular side-by-side numeric comparisons, never as a substitute for writing. Every sentence does NOT need a citation: leave connective, framing, and editorial synthesis sentences clean and uncited. Attach citations only to specific factual claims, figures, or quotes directly supported by a verbatim line in that exact URL's retrieved text. Write every fact, rate, fee, name, domain, and page title as plain text, and emit citations strictly as bare numbered markdown links [1](URL), [2](URL) placed right after the claim — never wrap facts, rates, domains, names, or page titles inside [label](URL). At the very end of every researched answer, emit 3 specific, natural follow-up questions tailored to the user question and your answer on a single final line: <!-- followups: [\"Question 1?\", \"Question 2?\", \"Question 3?\"] -->",
  )
  if (directives.length === 0) return message
  return `[Search preferences: ${directives.join(' ')}]\n\n${message}`
}

const STRAY_PREAMBLE_RE =
  /^(let me |i'll |i will |searching |looking up |checking |verifying |synthesizing |analyzing |gathering |reviewing |one moment|hold on|sure,? let me)/i

/** Strip stray agent tool/planning preamble paragraphs that sometimes leak ahead of the real answer. */
export function stripStrayPreamble(text: string): string {
  let out = text.trim()
  if (!out) return ''
  for (let i = 0; i < 3; i++) {
    const paras = out.split(/\n\n+/)
    if (paras.length > 1) {
      const first = paras[0].trim()
      if (
        first.length < 240 &&
        STRAY_PREAMBLE_RE.test(first) &&
        !first.includes('http') &&
        !/\[\d+\]/.test(first)
      ) {
        out = paras.slice(1).join('\n\n').trim()
        continue
      }
    }
    const nl = out.indexOf('\n')
    if (nl > 0) {
      const firstLine = out.slice(0, nl).trim()
      const rest = out.slice(nl + 1).trim()
      if (
        rest &&
        firstLine.length < 240 &&
        STRAY_PREAMBLE_RE.test(firstLine) &&
        !firstLine.includes('http') &&
        !/\[\d+\]/.test(firstLine) &&
        /^(#{1,3}\s|\*\*|Short answer|Bottom line)/i.test(rest)
      ) {
        out = rest
        continue
      }
    }
    break
  }
  return out
}

const STEP_STREAM_UNLOCK_CHARS = 320

/**
 * Structural gate for assistant-stream text deltas:
 * Holds short per-step text until either the step streams past pre-tool narration length
 * (>= 320 chars) or `assistant/message` confirms no tool calls occurred in the step.
 * If a tool call arrives, the buffered pre-tool text is discarded and never emitted to onDelta.
 */
export function createStepDeltaGate(unlockChars = STEP_STREAM_UNLOCK_CHARS) {
  let buffer = ''
  let unlocked = false
  let discarded = false
  return {
    startStep() {
      buffer = ''
      unlocked = false
      discarded = false
    },
    onToolChunk() {
      discarded = true
      buffer = ''
      unlocked = false
    },
    onTextDelta(piece: string, toolsRunning: boolean): string | null {
      if (discarded || !piece) return null
      buffer += piece
      if (!toolsRunning && (unlocked || buffer.length >= unlockChars)) {
        unlocked = true
        return buffer
      }
      return null
    },
    onToolCallMessage() {
      discarded = true
      buffer = ''
      unlocked = false
    },
    onFinalMessage(text: string): string {
      discarded = false
      unlocked = true
      buffer = text
      return text
    },
    getBuffer(): string {
      return discarded ? '' : buffer
    },
  }
}

const TRAILING_STOP_WORDS = new Set([
  'and', 'or', 'but', 'of', 'for', 'to', 'in', 'on', 'with', 'the', 'a', 'an',
  'vs', 'versus', 'about', 'into', 'from', 'by', 'at', 'as', 'that', 'which',
])

const GENERIC_FOLLOWUP_HEADING_RE =
  /^(short answer|direct answer|quick answer|bottom line|key takeaways|takeaways|tl;?dr|executive summary|summary|overview|introduction|conclusion|verdict|sources|references|citations|next steps|recommendations?|at a glance)$/i

const INTERROGATIVE_START_RE =
  /^(what|how|why|who|when|where|which|do|does|did|is|are|can|could|should|would)\b/i

/** Trim a user query into a grammatically clean subject phrase on word boundaries with no dangling stop-words. */
export function extractCleanSubject(rawQuery: string, maxLen = 48): string {
  let cleaned = rawQuery
    .trim()
    .replace(/[?!.]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()

  // Strip conversational / opinion-seeking question lead-ins (e.g., "What do developers on Reddit say about X").
  cleaned = cleaned
    .replace(/^(?:please\s+)?(?:can|could|would)\s+you\s+/i, '')
    .replace(/^what\s+(?:do|did|are|is)\s+[^?.]{1,75}?\b(?:say|saying|think|thinking|feel|feeling|recommend|recommending|report|reporting)\s+(?:about|of|on|for)\s+/i, '')
    .replace(/^how\s+(?:do|does|did)\s+[^?.]{1,60}?\b(?:feel|think|view|compare)\s+(?:about|on|to)\s+/i, '')
    .replace(/^(?:what are |what is |what's |what do |what does |what did |why do |why does |why is |why are |how does |how do |who is |when is |where is |tell me about |explain |compare |latest |current )/i, '')
    .replace(/^(?:the\s+)?(?:best|top)\s+/i, '')
    .trim()
  if (!cleaned) return ''

  let phrase = cleaned
  if (phrase.length > maxLen) {
    const cut = phrase.slice(0, maxLen)
    const lastSpace = cut.lastIndexOf(' ')
    phrase = lastSpace >= 12 ? cut.slice(0, lastSpace) : cut
  }

  // Strip trailing punctuation and iteratively strip dangling conjunctions/prepositions.
  let words = phrase.replace(/[,;:\-\u2013\u2014]+$/, '').trim().split(/\s+/).filter(Boolean)
  while (words.length > 0) {
    const last = words[words.length - 1].replace(/[,;:\-\u2013\u2014]+$/, '')
    if (!last || TRAILING_STOP_WORDS.has(last.toLowerCase())) {
      words.pop()
      continue
    }
    words[words.length - 1] = last
    break
  }
  return words.join(' ').trim()
}

/** Generate 3 concise, relevant clickable follow-up questions for researched answers. */
/** Structurally extract and strip a trailing <!-- followups: [...] --> JSON array emitted by the model. */
export function extractInlineFollowUps(raw: string): { cleanAnswer: string; followUps: string[] } {
  if (!raw) return { cleanAnswer: raw, followUps: [] }
  const re = /\n*<!--\s*followups\s*:\s*(\[[\s\S]*?\])\s*-->\s*$/i
  const m = raw.match(re)
  if (!m) return { cleanAnswer: raw, followUps: [] }
  let followUps: string[] = []
  try {
    const parsed = JSON.parse(m[1])
    if (Array.isArray(parsed)) {
      followUps = parsed.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean).slice(0, 3)
    }
  } catch {}
  return { cleanAnswer: raw.slice(0, m.index).trimEnd(), followUps }
}

export function buildFollowUps(
  userQuery: string,
  answer: string,
  sources: FreeChatSource[],
  focus: FreeChatFocus,
  widget: FreeChatWidget | null,
  inlineFollowUps?: string[],
): string[] {
  if (sources.length === 0 && !widget) return []
  const q = userQuery.trim().replace(/[?!.]+$/, '').trim()
  if (!q) return []

  if (widget?.kind === 'weather') {
    return [
      `What is the 7-day forecast for ${widget.location}?`,
      `What should I wear in ${widget.location} today?`,
      `Best indoor and outdoor activities in ${widget.location}`,
    ]
  }
  if (widget?.kind === 'quote') {
    return [
      `What is driving ${widget.name} (${widget.symbol}) price movement lately?`,
      `Compare ${widget.symbol} performance over the past year`,
      `Latest analyst outlook and news for ${widget.name}`,
    ]
  }
  if (widget?.kind === 'time') {
    return [
      `What is the current weather in ${widget.location}?`,
      `Time difference between ${widget.location} and New York`,
    ]
  }

  const out: string[] = []
  const seen = new Set<string>()
  const push = (item: string) => {
    const clean = item.trim()
    if (!clean || clean.length < 8 || clean.length > 128) return
    const key = clean.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push(clean)
  }

  // Prefer model-authored contextual follow-ups grounded in the exact turn.
  if (inlineFollowUps && inlineFollowUps.length > 0) {
    for (const item of inlineFollowUps) push(item)
  }

  // Fallback only to actual non-generic section headings from the answer itself (never generic product-review templates).
  if (out.length < 3) {
    for (const m of answer.matchAll(/^#{2,3}\s+([^\n#]{4,60})$/gm)) {
      if (out.length >= 3) break
      const heading = m[1]
        .replace(/[*_`]/g, '')
        .replace(/^\d+[.)]\s+/, '')
        .replace(/[:\-\u2013\u2014]+$/, '')
        .trim()
      if (heading && !GENERIC_FOLLOWUP_HEADING_RE.test(heading)) {
        push(`Tell me more about ${heading}`)
      }
    }
  }

  return out.slice(0, 3)
}


export type FreeChatMediaAttachment = {
  kind: 'image' | 'video' | 'audio'
  name: string
  mimeType: string
  data: string // base64
}

function audioFormatFromMime(mimeType: string, name: string): string {
  const m = mimeType.toLowerCase()
  if (m.includes('wav')) return 'wav'
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3'
  if (m.includes('ogg')) return 'ogg'
  if (m.includes('flac')) return 'flac'
  if (m.includes('webm')) return 'webm'
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'mp4'
  const ext = name.split('.').pop()?.toLowerCase() || ''
  if (['wav', 'mp3', 'ogg', 'flac', 'webm', 'm4a', 'aac'].includes(ext)) return ext === 'm4a' ? 'mp4' : ext
  return 'wav'
}

const MAX_CALC_ROUNDS = 5

function buildChatSystemPrompt(clockLine: string, mediaCount: number): string {
  const mediaLine = mediaCount > 0
    ? ' Inspect the attached media carefully and answer the user directly and concisely.'
    : ' Answer the user directly and concisely.'
  return [
    'You are Transovo AI powered by Muse Ember 1.1.' + mediaLine,
    clockLine,
    NO_MENTAL_MATH_RULE,
  ].join('\n\n')
}

async function runMuseEmberMultimodalTurn(opts: {
  prompt: string
  media: FreeChatMediaAttachment[]
  history?: FreeChatHistoryItem[]
  systemPrompt: string
  signal: AbortSignal
  onActivity: (a: FreeChatActivity) => void
  onDelta: (fullText: string) => void
  calculations: CalculationRecord[]
}): Promise<string> {
  const apiKey = process.env.MUSE_EMBER_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('MUSE_EMBER_API_KEY is not configured on this server.')
  }
  const agentLabUrl = process.env.AGENT_LAB_URL?.trim()
  const relayBase = agentLabUrl
    ? `http://${new URL(agentLabUrl).hostname}:6295`
    : 'https://api.meta.ai'
  const relayHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }
  const relayToken = process.env.AGENT_LAB_TOKEN?.trim()
  if (relayToken && relayBase.includes(':6295')) {
    relayHeaders['X-Relay-Token'] = relayToken
  }

  const hasAudio = opts.media.some((m) => m.kind === 'audio')
  const hasVideo = opts.media.some((m) => m.kind === 'video')
  const label = opts.media.length === 0
    ? 'Answering directly with Muse Ember 1.1…'
    : hasVideo
      ? 'Inspecting your attached video with Muse Ember 1.1…'
      : hasAudio
        ? 'Listening to your attached audio with Muse Ember 1.1…'
        : 'Inspecting your attached image with Muse Ember 1.1…'

  opts.onActivity({ id: 'think', kind: 'thinking', label, done: false })

  const execCalc = async (rawArgs: string): Promise<string> => {
    let code = ''
    try {
      const parsed = JSON.parse(rawArgs || '{}') as { code?: unknown }
      code = typeof parsed.code === 'string' ? parsed.code : ''
    } catch {
      code = rawArgs || ''
    }
    const id = `calc-${opts.calculations.length + 1}`
    const startAct = buildToolStartActivity(id, 'calculate', { code })
    opts.onActivity(startAct)
    const rec = await runCalculation(code, opts.signal)
    opts.calculations.push(rec)
    console.info('[free-chat] calculate tool', JSON.stringify({ ok: rec.ok, code: rec.code.slice(0, 300), result: rec.result.slice(0, 300) }))
    opts.onActivity(buildToolDoneActivity(startAct, { isCalc: true, calcRaw: rec.result, calcOk: rec.ok }))
    return rec.result
  }

  const finish = (text: string): string => {
    const clean = redactSecrets(text.trim())
    if (!clean) throw new Error('Muse Ember 1.1 returned an empty response.')
    opts.onActivity({ id: 'think', kind: 'thinking', label, done: true })
    opts.onDelta(stripStreamingCitationLinks(clean))
    return clean
  }

  const codeParam = {
    type: 'object',
    properties: { code: { type: 'string', description: 'JavaScript calculation code; a single expression, or multi-line code using return or print(...).' } },
    required: ['code'],
  }

  if (hasAudio && !hasVideo) {
    // Verified 200 OK format for Muse Ember 1.1 audio: /v1/chat/completions with input_audio (+ tools)
    const contentParts: Array<Record<string, unknown>> = [
      { type: 'text', text: opts.prompt },
      ...opts.media.map((m) =>
        m.kind === 'audio'
          ? {
              type: 'input_audio',
              input_audio: { data: m.data, format: audioFormatFromMime(m.mimeType, m.name) },
            }
          : {
              type: 'image_url',
              image_url: { url: `data:${m.mimeType};base64,${m.data}` },
            },
      ),
    ]
    const messages: Array<Record<string, unknown>> = [
      { role: 'system', content: opts.systemPrompt },
      ...(opts.history ?? []).map((h) => ({ role: h.role, content: h.text })),
      { role: 'user', content: contentParts },
    ]
    for (let round = 0; round <= MAX_CALC_ROUNDS; round++) {
      const allowTools = round < MAX_CALC_ROUNDS
      const res = await fetch(`${relayBase}/v1/chat/completions`, {
        method: 'POST',
        headers: relayHeaders,
        body: JSON.stringify({
          model: 'muse-ember-1.1',
          max_tokens: 16384,
          tools: [{ type: 'function', function: { name: 'calculate', description: CALCULATE_TOOL_DESCRIPTION, parameters: codeParam } }],
          ...(allowTools ? {} : { tool_choice: 'none' }),
          messages,
        }),
        signal: opts.signal,
      })
      if (!res.ok) {
        throw new Error(`Muse Ember 1.1 audio error (${res.status})`)
      }
      const data = (await res.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null
            tool_calls?: Array<{ id: string; type?: string; function?: { name?: string; arguments?: string } }>
          }
        }>
      }
      const msg = data.choices?.[0]?.message
      const calls = (msg?.tool_calls ?? []).filter((c) => c.function?.name === 'calculate')
      if (allowTools && calls.length > 0) {
        messages.push({ role: 'assistant', content: msg?.content ?? '', tool_calls: msg?.tool_calls })
        for (const c of msg?.tool_calls ?? []) {
          const out = c.function?.name === 'calculate' ? await execCalc(c.function?.arguments ?? '') : 'Unknown tool.'
          messages.push({ role: 'tool', tool_call_id: c.id, content: out })
        }
        continue
      }
      return finish(msg?.content?.trim() ?? '')
    }
    throw new Error('Muse Ember 1.1 did not finish the calculation.')
  }

  // Verified 200 OK format for Muse Ember 1.1 text/image/video: /v1/responses with input_image & input_file (+ tools)
  const contentParts: Array<Record<string, unknown>> = [
    { type: 'input_text', text: opts.prompt },
    ...opts.media.map((m) =>
      m.kind === 'image'
        ? {
            type: 'input_image',
            image_url: `data:${m.mimeType};base64,${m.data}`,
          }
        : {
            type: 'input_file',
            filename: m.name,
            file_data: `data:${m.mimeType};base64,${m.data}`,
          },
    ),
  ]

  const input: Array<Record<string, unknown>> = [
    ...(opts.history ?? []).map((h) => ({
      role: h.role,
      content: [{ type: h.role === 'assistant' ? 'output_text' : 'input_text', text: h.text }],
    })),
    { role: 'user', content: contentParts },
  ]
  for (let round = 0; round <= MAX_CALC_ROUNDS; round++) {
    const allowTools = round < MAX_CALC_ROUNDS
    const res = await fetch(`${relayBase}/v1/responses`, {
      method: 'POST',
      headers: relayHeaders,
      body: JSON.stringify({
        model: 'muse-ember-1.1',
        store: false,
        reasoning: { effort: 'low' },
        max_output_tokens: 16384,
        instructions: opts.systemPrompt,
        tools: [{ type: 'function', name: 'calculate', description: CALCULATE_TOOL_DESCRIPTION, parameters: codeParam }],
        ...(allowTools ? {} : { tool_choice: 'none' }),
        input,
      }),
      signal: opts.signal,
    })
    if (!res.ok) {
      throw new Error(`Muse Ember 1.1 multimodal error (${res.status})`)
    }
    const data = (await res.json()) as {
      output?: Array<{
        type?: string
        call_id?: string
        name?: string
        arguments?: string
        content?: Array<{ type?: string; text?: string }>
      }>
    }
    const output = data.output ?? []
    const calls = output.filter((o) => o.type === 'function_call' && o.name === 'calculate')
    if (allowTools && calls.length > 0) {
      for (const o of output) {
        if (o.type === 'function_call') {
          input.push({ type: 'function_call', call_id: o.call_id, name: o.name, arguments: o.arguments })
        }
      }
      for (const c of calls) {
        const out = await execCalc(c.arguments ?? '')
        input.push({ type: 'function_call_output', call_id: c.call_id, output: out })
      }
      continue
    }
    const text = output
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? [])
      .map((c) => c.text ?? '')
      .join('\n')
      .trim()
    return finish(text)
  }
  throw new Error('Muse Ember 1.1 did not finish the calculation.')
}

/**
 * Select at most FREE_CHAT_MAX_SOURCES (8) sources: prioritize URLs cited inline in the answer
 * (in order of appearance), then backfill remaining slots from the authority-ranked list.
 */
export function selectFinalSources(
  answer: string,
  ranked: FreeChatSource[],
  sourcesByUrl: Map<string, FreeChatSource>,
  maxSources = FREE_CHAT_MAX_SOURCES,
): FreeChatSource[] {
  const selected: FreeChatSource[] = []
  const seen = new Set<string>()

  for (const m of answer.matchAll(/\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)]+)\)/g)) {
    if (selected.length >= maxSources) break
    const url = m[2].replace(/[),.;\]]+$/, '')
    const key = normalizeSourceUrl(url)
    if (seen.has(key)) continue
    const domain = domainOf(url)
    if (!domain || domain === '127.0.0.1' || domain === 'localhost') continue
    seen.add(key)
    const known = sourcesByUrl.get(key)
    selected.push(
      known
        ? { ...known, title: normalizeSourceTitle(known.title, known.url, known.domain) }
        : { title: normalizeSourceTitle(m[1].trim() || domain, url, domain), url, domain },
    )
  }

  for (const src of ranked) {
    if (selected.length >= maxSources) break
    const key = normalizeSourceUrl(src.url)
    if (seen.has(key)) continue
    seen.add(key)
    selected.push(src)
  }

  return selected.slice(0, maxSources)
}

export async function streamFreeChatTurn(opts: {
  chatId: string
  message: string
  history?: FreeChatHistoryItem[]
  focus?: FreeChatFocus
  depth?: FreeChatDepth
  siteDomain?: string
  webSearch?: boolean
  timezone?: string
  images?: PromptImage[]
  media?: FreeChatMediaAttachment[]
  attachments?: FreeChatTextAttachment[]
  signal: AbortSignal
  onActivity: (a: FreeChatActivity) => void
  onSources: (s: FreeChatSource[], citations?: Record<string, VerifiedCitation>) => void
  onImages?: (imgs: FreeChatImage[]) => void
  onVideos?: (videos: FreeChatVideo[]) => void
  onWidget?: (widget: FreeChatWidget) => void
  onDelta: (fullText: string) => void
}): Promise<{
  text: string
  sources: FreeChatSource[]
  citations: Record<string, VerifiedCitation>
  images: FreeChatImage[]
  videos: FreeChatVideo[]
  widget: FreeChatWidget | null
  followUps: string[]
  elapsedMs: number
  calculations?: CalculationRecord[]
  searchCount?: number
  fetchCount?: number
}> {
  const focus: FreeChatFocus = opts.focus ?? 'web'
  const depth: FreeChatDepth = opts.depth ?? 'balanced'
  const siteDomain = focus === 'site' ? sanitizeSiteDomain(opts.siteDomain) : ''
  const startedAt = Date.now()

  // Native Muse Ember 1.1 multimodal path for uploaded video, audio, and images
  const allMedia: FreeChatMediaAttachment[] = [
    ...(opts.media ?? []),
    ...(opts.images ?? []).map((img) => ({
      kind: 'image' as const,
      name: img.name || 'image.png',
      mimeType: img.mediaType,
      data: img.data,
    })),
  ]
  if (
    shouldUseMultimodalFreeChatPath({
      media: allMedia.map((m) => ({ kind: m.kind })),
      webSearch: opts.webSearch !== false,
      hasMuseKey: Boolean(process.env.MUSE_EMBER_API_KEY?.trim()),
    })
  ) {
    const attachmentBlocks = (opts.attachments ?? []).map(
      (a) => `<attached_file name="${a.name.replace(/"/g, '')}" type="${a.mimeType}">\n${a.text}\n</attached_file>`,
    )
    const mediaPrompt = attachmentBlocks.length
      ? `${attachmentBlocks.join('\n\n')}\n\n${opts.message}`
      : opts.message
    const clock = buildClockLine(opts.timezone)
    const calculations: CalculationRecord[] = []
    const answer = await runMuseEmberMultimodalTurn({
      prompt: mediaPrompt,
      media: allMedia,
      history: opts.history,
      systemPrompt: buildChatSystemPrompt(clock.line, allMedia.length),
      signal: opts.signal,
      onActivity: opts.onActivity,
      onDelta: opts.onDelta,
      calculations,
    })
    return {
      text: answer,
      sources: [],
      citations: {},
      images: [],
      videos: [],
      widget: null,
      followUps: [],
      elapsedMs: Date.now() - startedAt,
      calculations,
    }
  }

  const c = await harness(opts.chatId, { customer: FREE_CHAT_CUSTOMER, main: false })
  let activeSessionId = c.sessionId
  if (c.fresh) {
    const pool = getGlobalWarmSessionPool(async (sid) => {
      const res = await c.remote.session.create({ cwd: HOST_JOBS + sid, sessionId: sid }).catch(() => null)
      return Boolean(res?.ok)
    })
    const warmId = pool.acquire()
    if (warmId) {
      activeSessionId = warmId
    } else {
      const created = await c.remote.session.create({ cwd: HOST_JOBS + opts.chatId, sessionId: c.sessionId })
      if (!created?.ok) {
        throw new Error(created?.error?.message || 'Could not start free chat session')
      }
      pool.replenish()
    }
  }

  const turnAbort = new AbortController()
  try {
    setMaxListeners(32, turnAbort.signal)
  } catch {}
  // Passive browser disconnect must NOT abort the harness turn — only Stop (/api/free-chat/stop) or timeouts may cancel.

  const layeredTimeouts = resolveLayeredTimeouts(focus, depth)
  let timedOutReason: 'ceiling' | 'idle' | null = null
  let synthesisStarted = false
  let streamIdleTimer: ReturnType<typeof setTimeout> | undefined
  let researchSoftTimer: ReturnType<typeof setTimeout> | undefined

  const cancelSessionOnTimeout = (reason: 'ceiling' | 'idle') => {
    timedOutReason = reason
    void c.remote.session.cancel({ sessionId: activeSessionId }).catch(() => {})
    turnAbort.abort()
  }

  const disarmResearchSoftTimer = () => {
    if (researchSoftTimer) {
      clearTimeout(researchSoftTimer)
      researchSoftTimer = undefined
    }
  }

  const bumpStreamIdleTimer = () => {
    if (!synthesisStarted) {
      synthesisStarted = true
      disarmResearchSoftTimer()
    }
    if (streamIdleTimer) clearTimeout(streamIdleTimer)
    streamIdleTimer = setTimeout(() => cancelSessionOnTimeout('idle'), layeredTimeouts.streamIdleTimeoutMs)
  }

  // Soft research timer: allow CPU /rank_chunks + paced search + pre-token reasoning to finish inside turnCeilingMs
  const researchGraceMs = Math.min(layeredTimeouts.turnCeilingMs - 15_000, layeredTimeouts.researchSoftCapMs + 55_000)
  researchSoftTimer = setTimeout(() => {
    if (!synthesisStarted) {
      cancelSessionOnTimeout('idle')
    }
  }, researchGraceMs)

  const hardTimer = setTimeout(() => {
    cancelSessionOnTimeout('ceiling')
  }, layeredTimeouts.turnCeilingMs)

  const sourcesByUrl = new Map<string, FreeChatSource>()
  // Server-side calculate tool calls made by the harness (Live web search ON), surfaced in done.calculations.
  const harnessCalculations: CalculationRecord[] = []
  const harnessCalcCalls = new Map<string, string>()
  // Every captured passage per URL (search snippet AND fetched body), never mixed across URLs.
  const rawPassagesByUrl = new Map<string, string[]>()
  const passageEmbeddingRankKeys = new Set<string>()
  const toolCallUrls = new Map<string, string>()
  let lastSnapshot = ''
  const maxSources = maxSourcesForDepth(depth)
  const rankedSources = () =>
    rankSources([...sourcesByUrl.values()], focus)
      .slice(0, maxSources)
      .map((s) => ({ ...s, title: normalizeSourceTitle(s.title, s.url, s.domain) }))
  const addSources = (list: FreeChatSource[]) => {
    let changed = false
    for (const s of list) {
      const key = normalizeSourceUrl(s.url)
      const prev = sourcesByUrl.get(key)
      if (!prev) {
        sourcesByUrl.set(key, s)
        changed = true
      } else {
        const nextTitle = prev.title === prev.domain && s.title !== s.domain ? s.title : prev.title
        const nextExcerpt = s.excerpt && (!prev.excerpt || s.excerpt.length > prev.excerpt.length) ? s.excerpt : prev.excerpt
        const nextHighlight = s.highlight || prev.highlight
        const nextFragment = s.fragmentUrl || prev.fragmentUrl
        if (
          nextTitle !== prev.title ||
          nextExcerpt !== prev.excerpt ||
          nextHighlight !== prev.highlight ||
          nextFragment !== prev.fragmentUrl
        ) {
          sourcesByUrl.set(key, {
            ...prev,
            title: nextTitle,
            excerpt: nextExcerpt,
            highlight: nextHighlight,
            fragmentUrl: nextFragment,
          })
          changed = true
        }
      }
    }
    if (!changed) return
    const snap = rankedSources()
    const sig = JSON.stringify(snap)
    if (sig === lastSnapshot) return
    lastSnapshot = sig
    opts.onSources(snap)
  }
  const captureToolPassages = (rawText: string, fetchedUrl?: string) => {
    const extracted = extractSourcesWithSnippets(rawText, fetchedUrl)
    const enriched: FreeChatSource[] = []
    for (const item of extracted) {
      const domain = domainOf(item.url)
      if (!domain) continue
      const key = normalizeSourceUrl(item.url)
      const chunks = splitEmbeddingRankedPageChunks(item.passage)
      if (chunks.length > 1) {
        passageEmbeddingRankKeys.add(normalizeEvidenceUrl(key))
        for (const ch of chunks) addPassage(rawPassagesByUrl, key, ch)
      } else {
        addPassage(rawPassagesByUrl, key, item.passage)
      }
      if (extractYoutubeVideoId(item.url)) warmYoutubeTranscript(item.url)
      // No highlight until the final answer exists: a highlight must be verified against the citing claim.
      enriched.push({ title: normalizeSourceTitle(item.title || domain, item.url, domain), url: item.url, domain })
    }
    if (enriched.length > 0) addSources(enriched)
  }

  const activeTools = new Map<string, FreeChatActivity>()
  const deltaGate = createStepDeltaGate()
  let streamDraft = ''
  let finalText = ''
  let searchCount = 0
  let fetchCount = 0
  let writingSignaled = false
  let sawTurnStart = false
  let sawToolCall = false
  let pendingWritingText = false
  let relatedImages: FreeChatImage[] = []
  let imageSearchPromise: Promise<FreeChatImage[]> | null = null
  let relatedVideos: FreeChatVideo[] = []
  let videoSearchPromise: Promise<FreeChatVideo[]> | null = null
  let resolvedWidget: FreeChatWidget | null = null
  const youtubeTranscriptsByVideoId = new Map<string, YoutubeTranscriptData>()
  const pendingYtTranscripts = new Map<string, Promise<YoutubeTranscriptData | null>>()
  const warmYoutubeTranscript = (rawUrl: string) => {
    const vid = extractYoutubeVideoId(rawUrl)
    if (!vid || youtubeTranscriptsByVideoId.has(vid) || pendingYtTranscripts.has(vid) || pendingYtTranscripts.size >= 3) {
      return
    }
    const p = fetchYoutubeTranscript(vid, { signal: turnAbort.signal })
      .then((tr) => {
        if (tr && tr.segments.length > 0 && tr.plainText) {
          youtubeTranscriptsByVideoId.set(vid, tr)
          addPassage(rawPassagesByUrl, normalizeSourceUrl(normalizeEvidenceUrl(rawUrl)), tr.plainText)
        }
        return tr
      })
      .catch(() => null)
    pendingYtTranscripts.set(vid, p)
  }

  const harnessCalculatorIntentPromise = classifyCalculatorIntent(opts.message, turnAbort.signal)
  const widgetPromise = resolveInstantWidget(opts.message, turnAbort.signal)
    .then((w) => {
      if (w) {
        resolvedWidget = w
        opts.onWidget?.(w)
      }
      return w
    })
    .catch(() => null)

  const startImageSearch = (query: string) => {
    if (imageSearchPromise) return
    imageSearchPromise = fetchRelatedImages({ query, signal: turnAbort.signal })
      .then((imgs) => {
        if (imgs.length > 0) {
          relatedImages = imgs
          opts.onImages?.(imgs)
        }
        return imgs
      })
      .catch(() => [])
  }
  const startVideoSearch = (query: string) => {
    if (videoSearchPromise) return
    videoSearchPromise = fetchRelatedVideos({ query, signal: turnAbort.signal })
      .then((vids) => {
        if (vids.length > 0) {
          relatedVideos = vids
          opts.onVideos?.(vids)
        }
        return vids
      })
      .catch(() => [])
  }
  if (focus === 'videos') {
    startVideoSearch(opts.message)
  }

  const toolsRunning = () => {
    for (const a of activeTools.values()) if (!a.done) return true
    return false
  }
  // Text between tool rounds ("I'll fetch the pricing page…") is a preamble, not the answer. Hold the
  // "Writing answer…" label briefly; if another tool call arrives meanwhile, it never shows.
  const WRITING_SETTLE_MS = 1500
  let writingTimer: ReturnType<typeof setTimeout> | undefined
  const cancelWritingTimer = () => {
    if (writingTimer) clearTimeout(writingTimer)
    writingTimer = undefined
  }
  const scheduleWriting = () => {
    if (writingSignaled || writingTimer || toolsRunning()) return
    writingTimer = setTimeout(() => {
      writingTimer = undefined
      if (!toolsRunning()) signalWriting()
    }, WRITING_SETTLE_MS)
  }
  const signalWriting = () => {
    cancelWritingTimer()
    if (writingSignaled) return
    writingSignaled = true
    pendingWritingText = false
    opts.onActivity({ id: 'think', kind: 'thinking', label: 'Understanding your question…', done: true })
    const count = sourcesByUrl.size
    opts.onActivity({
      id: 'synth',
      kind: 'writing',
      label: count > 0 ? `Found ${count} ${count === 1 ? 'source' : 'sources'} — writing answer…` : 'Writing answer…',
      done: false,
    })
  }

  opts.onActivity({ id: 'think', kind: 'thinking', label: 'Understanding your question…', done: false })

  if (isFreeChatHarnessCancelPending(opts.chatId)) {
    pendingHarnessCancelChatIds.delete(opts.chatId)
    await c.remote.session.cancel({ sessionId: activeSessionId }).catch(() => {})
    return {
      text: '',
      sources: [],
      citations: {},
      images: [],
      videos: [],
      widget: null,
      followUps: [],
      elapsedMs: Date.now() - startedAt,
      calculations: [],
      searchCount: 0,
      fetchCount: 0,
    }
  }

  // Open push stream BEFORE sending prompt so zero events or deltas can be missed.
  const follow = c.remote.session.follow(
    { address: { kind: 'session', sessionId: activeSessionId }, assistantStream: true, activate: true, maxMessages: 1 },
    turnAbort.signal,
  )

  const requestId = `fc-${crypto.randomUUID()}`
  const attachmentBlocks = buildAttachedFilePromptBlocks(opts.attachments ?? [])
  const priorSessionState = await c.remote.session.state({ sessionId: activeSessionId }).catch(() => null)
  const harnessWasRunning = Boolean(priorSessionState?.ok && priorSessionState.value.running)
  if (harnessWasRunning) {
  // Supersede only when the customer explicitly stopped, or is sending a new question (this POST).
  // A reload/recover alone does not hit this route — never cancel a turn the customer may still want.
    await c.remote.session.cancel({ sessionId: activeSessionId }).catch(() => {})
    if (isFreeChatHarnessCancelPending(opts.chatId)) {
      pendingHarnessCancelChatIds.delete(opts.chatId)
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  let skipPriorTurnEnd = false
  const hasUploads = attachmentBlocks.length > 0 || (opts.images?.length ?? 0) > 0
  const harnessClock = buildClockLine(opts.timezone)
  const harnessMathRule =
    'MATH RULE (zero exceptions): NEVER do ANY math in your head, no matter how trivial or easy it looks — not even 2+2, basic counts, sums, totals, percentages, financial or interest calculations, unit conversions, rounding, or date/time/weekday/interval arithmetic. ALWAYS compute with the server-side calculate tool (JavaScript calculation code) and report its exact computed result. Use tools for facts you could get wrong: arithmetic, totals, counts, dates, weekdays and time zones (python3, date). Not mental math.'
  const priorContextBlock =
    c.fresh && opts.history && opts.history.length > 0
      ? `[Prior conversation context from this saved thread:\n${opts.history
          .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text}`)
          .join('\n')}\n]\n\n`
      : ''
  // BE-CHAT-02: Pre-fetch real timed YouTube transcripts before :6203 generation whenever the user
  // selects Videos focus or provides a direct YouTube URL, because :6203 web_fetch receives blocked/thin
  // YouTube stubs. Injecting verbatim [MM:SS] transcript lines lets the model cite real transcript quotes
  // that verify into ▶ MM:SS timestamp pills and "Watch at MM:SS" (&t=) deep links.
  let ytPromptEvidence = ''
  const directYtId = extractYoutubeVideoId(opts.message)
  if ((focus === 'videos' || directYtId) && !turnAbort.signal.aborted) {
    try {
      let ytIds: string[] = directYtId ? [directYtId] : []
      if (ytIds.length === 0 && focus === 'videos') {
        ytIds = await searchYoutubeVideoIds(opts.message, 3, turnAbort.signal)
      }
      const targets = ytIds.slice(0, 2)
      if (targets.length > 0) {
        const fetchedTranscripts = await Promise.all(
          targets.map(async (vid) => {
            const watchUrl = `https://www.youtube.com/watch?v=${vid}`
            const actId = `yt-pre-${vid}`
            opts.onActivity({
              id: actId,
              kind: 'fetch',
              label: 'Reading YouTube transcript…',
              detail: watchUrl,
              domain: 'youtube.com',
              done: false,
            })
            const tr = await fetchYoutubeTranscript(vid, { signal: turnAbort.signal }).catch(() => null)
            const found = Boolean(tr && tr.segments.length > 0 && tr.plainText)
            opts.onActivity({
              id: actId,
              kind: 'fetch',
              label: buildYoutubeTranscriptDoneLabel(found, tr?.title),
              detail: watchUrl,
              domain: 'youtube.com',
              done: true,
            })
            return tr && found ? tr : null
          }),
        )
        const validTrs = fetchedTranscripts.filter((t): t is YoutubeTranscriptData => Boolean(t))
        if (validTrs.length > 0) {
          const blocks: string[] = []
          const perVidBudget = Math.floor(14_000 / validTrs.length)
          for (const tr of validTrs) {
            youtubeTranscriptsByVideoId.set(tr.videoId, tr)
            const watchUrl = `https://www.youtube.com/watch?v=${tr.videoId}`
            const key = normalizeSourceUrl(normalizeEvidenceUrl(watchUrl))
            addPassage(rawPassagesByUrl, key, tr.plainText)
            addSources([
              {
                title: tr.title,
                url: watchUrl,
                domain: 'youtube.com',
                channel: tr.channel,
                thumbnailUrl: tr.thumbnailUrl,
              },
            ])
            const formatted = formatYoutubeTranscriptForPrompt(tr, perVidBudget)
            if (formatted) {
              blocks.push(
                `<youtube_transcript title="${tr.title.replace(/"/g, '')}" channel="${(tr.channel || '').replace(/"/g, '')}" url="${watchUrl}">\n${formatted}\n</youtube_transcript>`,
              )
            }
          }
          if (blocks.length > 0) {
            ytPromptEvidence =
              `\n\n<verified_youtube_transcripts>\nThe following real timed YouTube transcripts were already fetched for you. When citing facts, quotes, or timestamps from these videos, cite them inline using bare numbered links like [1](${validTrs[0].watchUrl}) right after the claim and ground each claim in the verbatim transcript wording below (do NOT claim the YouTube pages were blocked/thin stubs when their transcript is provided here):\n${blocks.join('\n\n')}\n</verified_youtube_transcripts>`
          }
        }
      }
    } catch {
      // Non-fatal: continue with normal search/fetch flow
    }
  }

  const modeMetaHeader = `[free-chat-meta:${JSON.stringify({ mode: depth })}]`
  const attachmentPrimary = attachmentBlocks.length > 0
  const attachedUserMessage = attachmentPrimary
    ? [
        `The user attached ${attachmentBlocks.length} file(s). Prefer the attached file contents below when they answer the question. When the user asks for current or web information, or the attachments are insufficient, use web_search and cite sources as usual.`,
        attachmentBlocks.join('\n\n'),
        opts.message,
      ].join('\n\n')
    : opts.message
  const basePrompt = attachmentPrimary
    ? `${modeMetaHeader}\n${harnessClock.line}\n[${harnessMathRule}]\n\n${priorContextBlock}${attachedUserMessage}${ytPromptEvidence}`
    : `${modeMetaHeader}\n${harnessClock.line}\n[${harnessMathRule}]\n\n${priorContextBlock}${buildFocusedPrompt(opts.message, focus, depth, siteDomain)}${ytPromptEvidence}`
  const effectivePrompt = hasUploads
    ? [
        attachmentBlocks.length > 0 && !attachmentPrimary
          ? `The user attached ${attachmentBlocks.length} file(s). Use the file contents below to answer accurately:\n\n${attachmentBlocks.join('\n\n')}`
          : '',
        (opts.images?.length ?? 0) > 0
          ? `The user attached ${opts.images!.length} image(s) directly to this message. Inspect the attached image(s) directly to answer their question.`
          : '',
        basePrompt,
      ]
        .filter(Boolean)
        .join('\n\n')
    : basePrompt
  const promptPromise = c.remote.session.prompt({
    sessionId: activeSessionId,
    content: [{ type: 'text', text: effectivePrompt }, ...(opts.images ?? [])],
    requestId,
    mode: 'queue', // pragma: allowlist secret
  })

  const clearTurnAccumulator = () => {
    streamDraft = ''
    finalText = ''
    sawTurnStart = false
    sawToolCall = false
    pendingWritingText = false
    if (writingSignaled) {
      writingSignaled = false
      opts.onActivity({ id: 'synth', kind: 'writing', label: 'Writing answer…', done: true })
    }
    cancelWritingTimer()
    searchCount = 0
    fetchCount = 0
    activeTools.clear()
    harnessCalcCalls.clear()
    toolCallUrls.clear()
    sourcesByUrl.clear()
    rawPassagesByUrl.clear()
    passageEmbeddingRankKeys.clear()
    lastSnapshot = ''
    deltaGate.startStep()
    opts.onSources([])
    opts.onDelta('')
  }

  const abortIfStopRequested = async (): Promise<boolean> => {
    if (!isFreeChatHarnessCancelPending(opts.chatId)) return false
    await c.remote.session.cancel({ sessionId: activeSessionId }).catch(() => {})
    pendingHarnessCancelChatIds.delete(opts.chatId)
    turnAbort.abort()
    return true
  }

  try {
    const promptRes = await promptPromise
    if (!promptRes?.ok) {
      throw new Error(promptRes?.error?.message || 'Could not send message')
    }
    if (await abortIfStopRequested()) {
      return {
        text: '',
        sources: [],
        citations: {},
        images: [],
        videos: [],
        widget: null,
        followUps: [],
        elapsedMs: Date.now() - startedAt,
        calculations: harnessCalculations,
        searchCount: 0,
        fetchCount: 0,
      }
    }

    for await (const frame of follow) {
      if (turnAbort.signal.aborted) break
      if (await abortIfStopRequested()) break

      if (frame.type === 'assistant-stream') {
        const fr = frame.frame
        if (fr.type === 'start') {
          deltaGate.startStep()
          streamDraft = ''
        } else if (fr.type === 'chunk' && fr.chunk?.type && String(fr.chunk.type).includes('tool')) {
          deltaGate.onToolChunk()
          streamDraft = ''
        } else if (fr.type === 'chunk' && fr.chunk?.type === 'text-delta') {
          const piece = String(fr.chunk.text ?? '')
          if (piece) {
            const emitText = deltaGate.onTextDelta(piece, toolsRunning())
            streamDraft = deltaGate.getBuffer()
            if (emitText !== null) {
              bumpStreamIdleTimer()
              if (sawToolCall) {
                if (toolsRunning()) pendingWritingText = true
                else scheduleWriting()
              }
              opts.onDelta(stripStreamingCitationLinks(redactSecrets(sawToolCall ? stripStrayPreamble(emitText) : emitText), [...sourcesByUrl.values()]))
            }
          }
        }
        continue
      }

      if (frame.type !== 'event') continue
      const e = frame.event
      if (!e || typeof e !== 'object') continue

      if (e.type === 'turn/start') {
        sawTurnStart = true
        continue
      }

      if (e.type === 'assistant/message') {
        const blocks = Array.isArray(e.data?.message?.content) ? e.data.message.content : []
        const text = contentBlocksText(blocks).trim()
        const calls = blocks.filter((b: any) => b?.type === 'tool-call')
        if (calls.length > 0) {
          sawToolCall = true
          deltaGate.onToolCallMessage()
          streamDraft = ''
          cancelWritingTimer()
          if (writingSignaled) {
            // A tool started after some text streamed: that text was a preamble, so retract "Writing answer…".
            writingSignaled = false
            opts.onActivity({ id: 'synth', kind: 'writing', label: 'Writing answer…', done: true })
          }
          opts.onActivity({ id: 'think', kind: 'thinking', label: 'Understanding your question…', done: true })
          for (const b of calls) {
            const callId = String(b.id ?? crypto.randomUUID())
            let args: Record<string, any> = {}
            try {
              args = typeof b.arguments === 'string' ? JSON.parse(b.arguments || '{}') : (b.arguments ?? {})
            } catch {
              args = {}
            }
            const toolName = String(b.name ?? '')
            const act = buildToolStartActivity(callId, toolName, args)
            if (toolName.includes('search')) {
              searchCount += 1
              const q = act.query || ''
              startImageSearch(q || opts.message)
              startVideoSearch(q || opts.message)
            } else if (toolName === 'calculate') {
              harnessCalcCalls.set(callId, String(args.code ?? ''))
            } else if (toolName.includes('fetch')) {
              fetchCount += 1
              const url = typeof args.url === 'string' ? args.url.trim() : ''
              const dom = domainOf(url)
              if (url && dom) {
                toolCallUrls.set(callId, url)
                addSources([{ title: dom, url, domain: dom }])
                if (extractYoutubeVideoId(url)) warmYoutubeTranscript(url)
              }
            }
            activeTools.set(callId, act)
            opts.onActivity(act)
          }
        } else if (text) {
          finalText = redactSecrets(deltaGate.onFinalMessage(text))
          opts.onDelta(stripStreamingCitationLinks(finalText, [...sourcesByUrl.values()]))
        }
        continue
      }

      if (e.type === 'tool/result') {
        const callId = String(e.data?.message?.toolCallId ?? '')
        const prev = activeTools.get(callId)
        const isCalc = harnessCalcCalls.has(callId)
        const calcRaw = isCalc ? contentBlocksText(e.data?.message?.content).trim() : ''
        if (isCalc) {
          const ok = !calcRaw.startsWith('Calculation error')
          harnessCalculations.push({ code: harnessCalcCalls.get(callId) ?? '', ok, result: calcRaw })
          console.info('[free-chat] harness calculate tool', JSON.stringify({ ok, result: calcRaw.slice(0, 200) }))
        }
        if (prev) {
          const fetchedUrl = toolCallUrls.get(callId)
          const ytId = fetchedUrl ? extractYoutubeVideoId(fetchedUrl) : null
          let ytTranscript: YoutubeTranscriptData | undefined
          if (ytId) {
            const pending = pendingYtTranscripts.get(ytId)
            if (!youtubeTranscriptsByVideoId.has(ytId) && pending) {
              await Promise.race([pending, new Promise((r) => setTimeout(r, 1500))])
            }
            ytTranscript = youtubeTranscriptsByVideoId.get(ytId)
          }
          const doneAct = buildToolDoneActivity(prev, {
            isCalc,
            calcRaw,
            calcOk: !calcRaw.startsWith('Calculation error'),
            videoTitle: ytTranscript?.title,
            transcriptFound: Boolean(ytTranscript && ytTranscript.segments.length > 0 && ytTranscript.plainText),
          })
          activeTools.set(callId, doneAct)
          opts.onActivity(doneAct)
        }
        const raw = isCalc ? '' : contentBlocksText(e.data?.message?.content)
        if (raw) {
          captureToolPassages(raw, toolCallUrls.get(callId))
          addSources(extractSourcesFromText(raw))
        }
        if (pendingWritingText && !toolsRunning()) {
          pendingWritingText = false
          scheduleWriting()
        }
        continue
      }

      if (e.type === 'turn/end') {
        const endAction = resolveFreeChatFollowTurnEnd(
          skipPriorTurnEnd,
          Boolean(sawTurnStart || finalText || streamDraft),
        )
        if (endAction === 'consume_prior') {
          skipPriorTurnEnd = false
          clearTurnAccumulator()
          continue
        }
        if (endAction === 'complete') {
          break
        }
      }
    }
  } finally {
    cancelWritingTimer()
    disarmResearchSoftTimer()
    if (streamIdleTimer) clearTimeout(streamIdleTimer)
    clearTimeout(hardTimer)
    turnAbort.abort()
  }

  const extractedFu = extractInlineFollowUps((finalText || redactSecrets(streamDraft)).trim())
  const rawAnswer = extractedFu.cleanAnswer
  let answer = stripStrayPreamble(rawAnswer)

  // Pillar C: NEVER discard >= 80 chars of streamed synthesis on timeout/idle — trim cleanly and finalize.
  if (timedOutReason && answer.length >= PARTIAL_PRESERVE_MIN_CHARS) {
    answer = finalizePartialText(answer)
    opts.onDelta(stripStreamingCitationLinks(answer, [...sourcesByUrl.values()]))
  }

  // Pillar C: If :6203 stalled with 0 (or <80 chars) synthesis tokens and client is still connected,
  // silently synthesize directly with Muse Ember 1.1 from buffered sources (or direct retry) on the same SSE stream.
  if (shouldRunSilentAnswerFallback(answer.length, timedOutReason, isFreeChatHarnessCancelPending(opts.chatId))) {
    const fbController = new AbortController()
    const fbTimer = setTimeout(() => fbController.abort(), 25_000)
    try {
      const bufferedSources = rankedSources()
      const evidenceLines: string[] = []
      let evidenceBudget = Math.min(18_000, EVIDENCE_CAPS[depth])
      for (const s of bufferedSources) {
        const passages = rawPassagesByUrl.get(normalizeSourceUrl(s.url)) ?? []
        const excerpt = (passages.join(' ') || s.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 1400)
        const line = `- [${s.title}](${s.url}): ${excerpt || s.domain}`
        if (evidenceBudget - line.length < 0) break
        evidenceLines.push(line)
        evidenceBudget -= line.length
      }
      const attachmentPrefix = buildAttachmentUserPromptPrefix(opts.attachments ?? [])
      const userQuestionBlock = attachmentPrefix
        ? `${attachmentPrefix}\n\n${opts.message}`
        : opts.message
      const fallbackPrompt =
        evidenceLines.length > 0
          ? `Write a cohesive, engaging, journalistic answer using the verified web evidence below, drawing across multiple diverse sources/domains rather than leaning on 1–2 pages. Use an opening synthesis, clear ## sections with flowing explanatory paragraphs, a brief concluding takeaway, and Markdown tables only for genuinely tabular numeric comparisons. Write every fact, rate, fee, name, domain, and page title as plain text, and cite sources strictly as bare numbered markdown links [1](URL), [2](URL) right after the factual claim they directly support (never wrapping prose or titles in [label](URL)). Leave connective, framing, and synthesis sentences clean and uncited.\n\nUser question: ${userQuestionBlock}\n\nVerified web evidence:\n${evidenceLines.join('\n')}`
          : userQuestionBlock
      const fallbackSystem = buildChatSystemPrompt(harnessClock.line, 0)
      const fbAnswer = await runMuseEmberMultimodalTurn({
        prompt: fallbackPrompt,
        media: [],
        history: opts.history,
        systemPrompt: fallbackSystem,
        signal: fbController.signal,
        onActivity: opts.onActivity,
        onDelta: opts.onDelta,
        calculations: harnessCalculations,
      })
      if (fbAnswer.trim()) {
        answer = fbAnswer.trim()
      }
    } catch (fbErr) {
      console.warn('[free-chat] silent fallback synthesis failed:', fbErr instanceof Error ? fbErr.message : String(fbErr))
    } finally {
      clearTimeout(fbTimer)
    }
  }
  if (answer) {
    addSources(extractSourcesFromText(answer))
  }
  // Evidence for every URL cited inline anywhere in the answer (before the 8-source cap), so the strict
  // citation gate below can keep verified citations that would otherwise fall outside the first 8.
  const candidateSources: FreeChatSource[] = []
  const candidateSeen = new Set<string>()
  for (const m of findMarkdownWebLinks(answer)) {
    if (m.image) continue
    const url = m.url.replace(/[),.;\]]+$/, '')
    const key = normalizeSourceUrl(url)
    if (candidateSeen.has(key)) continue
    const domain = domainOf(url)
    if (!domain || domain === '127.0.0.1' || domain === 'localhost') continue
    candidateSeen.add(key)
    const known = sourcesByUrl.get(key)
    candidateSources.push(
      known
        ? { ...known, title: normalizeSourceTitle(known.title, known.url, known.domain) }
        : { title: normalizeSourceTitle(domain, url, domain), url, domain },
    )
  }
  // Zero-Drift Strict Citation Gate (Muse Ember 1.1 batched structured verifier + deterministic
  // verbatim substring post-check + deterministic [N](#cite-cK) citationId contract + UX-005 YouTube timestamps).
  if (pendingYtTranscripts.size > 0) {
    await Promise.race([
      Promise.allSettled([...pendingYtTranscripts.values()]),
      new Promise((r) => setTimeout(r, 1200)),
    ])
  }
  const hasCandidateCitations = candidateSources.length > 0 && answer.length > 0
  if (hasCandidateCitations) {
    opts.onActivity(buildVerifyActivity('start'))
  }
  const strict = await verifyFreeChatCitations({
    answer,
    candidateSources,
    rawPassagesByUrl,
    passageEmbeddingRankKeys,
    maxSources,
    signal: opts.signal,
    youtubeTranscriptsByVideoId,
    onYoutubeTranscriptFetch: (ev) => {
      const id = `yt-tr-${ev.videoId}`
      if (ev.stage === 'start') {
        opts.onActivity({
          id,
          kind: 'fetch',
          label: 'Reading YouTube transcript…',
          detail: ev.url,
          domain: 'youtube.com',
          done: false,
        })
      } else {
        opts.onActivity({
          id,
          kind: 'fetch',
          label: buildYoutubeTranscriptDoneLabel(ev.found === true, ev.title),
          detail: ev.url,
          domain: 'youtube.com',
          done: true,
        })
      }
    },
  })
  const finalSources: FreeChatSource[] = strict.sources
  const finalCitations: Record<string, VerifiedCitation> = strict.citations
  const numberedAnswer = strict.text
  if (hasCandidateCitations) {
    opts.onActivity(buildVerifyActivity('done', Object.keys(finalCitations).length))
  }
  // Final streamed snapshot carries the same strictly verified text + sources + citations as the done event.
  if (answer) {
    opts.onDelta(numberedAnswer)
    opts.onSources(finalSources, finalCitations)
  }
  opts.onActivity({ id: 'think', kind: 'thinking', label: 'Understanding your question…', done: true })
  if (writingSignaled) {
    const count = finalSources.length
    opts.onActivity({
      id: 'synth',
      kind: 'writing',
      label: count > 0 ? `Synthesized ${count} ${count === 1 ? 'source' : 'sources'}` : 'Finished answer',
      done: true,
    })
  }

  /** Quotation widgets chain several Muse calls (~4.5s + fetch + ~6s); do not cut off at 3.2s before done.widget. */
  const INSTANT_WIDGET_SETTLE_MS = 20_000
  if (!resolvedWidget) {
    await Promise.race([
      widgetPromise,
      new Promise<void>((r) => setTimeout(r, INSTANT_WIDGET_SETTLE_MS)),
    ])
  }
  const calcIntent = await harnessCalculatorIntentPromise.catch(() => null as boolean | null)
  const researchTurn = searchCount > 0 || fetchCount > 0 || finalSources.length > 0
  const wantsHarnessCalculator =
    calcIntent === true ||
    (calcIntent === null &&
      !researchTurn &&
      harnessCalculations.some((c) => c.ok))
  if (!resolvedWidget && wantsHarnessCalculator && harnessCalculations.length > 0) {
    for (let i = harnessCalculations.length - 1; i >= 0; i--) {
      const calcWidget = calculatorWidgetFromHarnessRecord(harnessCalculations[i]!)
      if (calcWidget) {
        resolvedWidget = calcWidget
        opts.onWidget?.(calcWidget)
        break
      }
    }
  }
  if (imageSearchPromise && relatedImages.length === 0) {
    await Promise.race([imageSearchPromise, new Promise((r) => setTimeout(r, 450))])
  }
  if (videoSearchPromise && relatedVideos.length === 0) {
    await Promise.race([videoSearchPromise, new Promise((r) => setTimeout(r, 450))])
  }
  if (relatedVideos.length === 0 && finalSources.length > 0) {
    const fallbackVids: FreeChatVideo[] = []
    const seenVid = new Set<string>()
    for (const src of finalSources) {
      if (fallbackVids.length >= 4) break
      const ytMatch = src.url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/)
      if (ytMatch) {
        const id = ytMatch[1]
        if (seenVid.has(id)) continue
        seenVid.add(id)
        fallbackVids.push({
          title: src.title || 'YouTube video',
          url: `https://www.youtube.com/watch?v=${id}`,
          thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          domain: 'youtube.com',
        })
      }
    }
    if (fallbackVids.length > 0) {
      const validFallbackVids = await filterValidMedia(fallbackVids, (v) => v.thumbnailUrl, 4)
      if (validFallbackVids.length > 0) {
        relatedVideos = validFallbackVids
        opts.onVideos?.(validFallbackVids)
      }
    }
  }
  if (relatedImages.length === 0 && finalSources.length > 0 && sawToolCall) {
    const ogFallback = await Promise.race([
      fetchRelatedImages({
        query: '',
        fallbackSourceUrls: finalSources.map((s) => s.url),
      }).catch(() => [] as FreeChatImage[]),
      new Promise<FreeChatImage[]>((r) => setTimeout(() => r([]), 1600)),
    ])
    if (ogFallback.length > 0) {
      relatedImages = ogFallback
      opts.onImages?.(ogFallback)
    }
  }

  const followUps = buildFollowUps(opts.message, answer, finalSources, focus, resolvedWidget, extractedFu.followUps)

  return {
    text: answer ? numberedAnswer : 'I ran into a brief hiccup finishing that answer. Please try asking again.',
    sources: finalSources,
    citations: finalCitations,
    images: relatedImages,
    videos: relatedVideos,
    widget: resolvedWidget,
    followUps,
    elapsedMs: Date.now() - startedAt,
    calculations: harnessCalculations,
    searchCount,
    fetchCount,
  }
}

/** Explicit Stop/Escape: cancel the harness session's active turn (including before turn/start). */
export async function cancelFreeChatHarnessTurn(chatId: string): Promise<void> {
  markFreeChatHarnessCancel(chatId)
  const c = await harness(chatId, { customer: FREE_CHAT_CUSTOMER, main: false })
  const sessionId = c.sessionId
  const cancelOnce = () => c.remote.session.cancel({ sessionId }).catch(() => {})
  await cancelOnce()
  void (async () => {
    for (const delayMs of [500, 1500, 4000, 8000]) {
      if (!isFreeChatHarnessCancelPending(chatId)) return
      await new Promise((r) => setTimeout(r, delayMs))
      if (!isFreeChatHarnessCancelPending(chatId)) return
      await cancelOnce()
      const running = await readHarnessSessionRunning(c, sessionId)
      if (!running) {
        pendingHarnessCancelChatIds.delete(chatId)
        return
      }
    }
  })()
}

function mapSessionLogEventsForRecovery(events: { type: string; seq: number; data?: { message?: { content?: unknown } } }[]): FreeChatSessionLogEvent[] {
  return events.map((e) => {
    if (e.type !== 'assistant/message') return { type: e.type, seq: e.seq }
    const blocks = Array.isArray(e.data?.message?.content) ? e.data.message.content : []
    const calls = blocks.filter((b: { type?: string }) => b?.type === 'tool-call')
    if (calls.length > 0) return { type: e.type, seq: e.seq, assistantText: null }
    const text = contentBlocksText(blocks).trim()
    return {
      type: e.type,
      seq: e.seq,
      assistantText: text ? stripStrayPreamble(redactSecrets(text)) : null,
    }
  })
}

/** Assistant answer for the newest customer user message only (reload recovery). */
export async function readLatestFreeChatAssistantFromLog(chatId: string): Promise<string | null> {
  const log = await sessionLog(chatId, HISTORY_TYPES, { customerOnly: true, stripStream: true, limit: 120 })
  if (!log?.events?.length) return null
  const mapped = mapSessionLogEventsForRecovery(log.events)
  return assistantTextAfterLastUserMessage(mapped)
}

async function loadRecoverLogSnapshot(chatId: string) {
  const log = await sessionLog(chatId, HISTORY_TYPES, { customerOnly: true, stripStream: true, limit: 120 })
  const mapped = log?.events?.length ? mapSessionLogEventsForRecovery(log.events) : []
  const answerForLastUser = mapped.length ? assistantTextAfterLastUserMessage(mapped) : null
  return { log, mapped, answerForLastUser }
}

async function followRecoverHarnessTurn(opts: {
  c: Awaited<ReturnType<typeof harness>>
  sessionId: string
  signal: AbortSignal
  onDelta: (fullText: string) => void
}): Promise<string> {
  const turnAbort = new AbortController()
  const onParentAbort = () => {
    turnAbort.abort()
  }
  opts.signal.addEventListener('abort', onParentAbort, { once: true })

  let streamDraft = ''
  let finalText = ''
  try {
    const follow = opts.c.remote.session.follow(
      {
        address: { kind: 'session', sessionId: opts.sessionId },
        assistantStream: true,
        // Do not activate: the message-route follow still owns the turn after reload; activating aborts it as "user".
        activate: false,
        maxMessages: 1,
      },
      turnAbort.signal,
    )
    for await (const frame of follow) {
      if (turnAbort.signal.aborted) break
      if (frame.type === 'assistant-stream') {
        const fr = frame.frame
        if (fr.type === 'chunk' && fr.chunk?.type === 'text-delta') {
          const piece = String(fr.chunk.text ?? '')
          if (piece) {
            streamDraft += piece
            opts.onDelta(stripStrayPreamble(streamDraft))
          }
        }
        continue
      }
      if (frame.type !== 'event') continue
      const e = frame.event
      if (e?.type === 'assistant/message') {
        const blocks = Array.isArray(e.data?.message?.content) ? e.data.message.content : []
        const text = contentBlocksText(blocks).trim()
        const calls = blocks.filter((b: { type?: string }) => b?.type === 'tool-call')
        if (!calls.length && text) {
          finalText = redactSecrets(text)
          opts.onDelta(stripStrayPreamble(finalText))
        }
      }
      if (e?.type === 'turn/end') {
        break
      }
    }
  } finally {
    opts.signal.removeEventListener('abort', onParentAbort)
    turnAbort.abort()
  }
  return stripStrayPreamble((finalText || redactSecrets(streamDraft)).trim())
}

async function buildPassagesFromHarnessSessionLog(chatId: string): Promise<{
  passagesByUrl: Map<string, string[]>
  embeddingRankKeys: Set<string>
}> {
  const passagesByUrl = new Map<string, string[]>()
  const embeddingRankKeys = new Set<string>()
  const log = await sessionLog(chatId, HISTORY_TYPES, { stripStream: true, limit: 240 })
  if (!log?.events?.length) return { passagesByUrl, embeddingRankKeys }
  for (const e of log.events) {
    if (e?.type !== 'tool/result') continue
    const raw = contentBlocksText((e.data as { message?: { content?: unknown } })?.message?.content)
    if (!raw || isSyntheticToolControlText(raw)) continue
    for (const item of extractSourcesWithSnippets(raw)) {
      if (!item.passage?.trim()) continue
      const key = normalizeEvidenceUrl(item.url)
      const chunks = splitEmbeddingRankedPageChunks(item.passage)
      if (chunks.length > 1) {
        embeddingRankKeys.add(key)
        for (const ch of chunks) addPassage(passagesByUrl, key, ch)
      } else {
        addPassage(passagesByUrl, key, item.passage)
      }
    }
  }
  return { passagesByUrl, embeddingRankKeys }
}

async function verifyRecoveredFreeChatAnswer(opts: {
  chatId: string
  answer: string
  signal?: AbortSignal
  maxSources?: number
}): Promise<{ text: string; sources: FreeChatSource[]; citations: Record<string, VerifiedCitation> }> {
  const raw = opts.answer.trim()
  if (!raw || !extractCitationOccurrences(raw).length) {
    return { text: raw, sources: [], citations: {} }
  }
  const { passagesByUrl: rawPassagesByUrl, embeddingRankKeys: passageEmbeddingRankKeys } =
    await buildPassagesFromHarnessSessionLog(opts.chatId)
  const candidateSources: FreeChatSource[] = []
  const seen = new Set<string>()
  for (const m of findMarkdownWebLinks(raw)) {
    if (m.image) continue
    const url = m.url.replace(/[),.;\]]+$/, '')
    const key = normalizeSourceUrl(url)
    if (seen.has(key)) continue
    const domain = domainOf(url)
    if (!domain || domain === '127.0.0.1' || domain === 'localhost') continue
    seen.add(key)
    candidateSources.push({
      title: normalizeSourceTitle(domain, url, domain),
      url,
      domain,
    })
  }
  if (!candidateSources.length) {
    return { text: raw, sources: [], citations: {} }
  }
  if (rawPassagesByUrl.size === 0) {
    return { text: raw, sources: [], citations: {} }
  }
  const strict = await verifyFreeChatCitations({
    answer: raw,
    candidateSources,
    rawPassagesByUrl,
    passageEmbeddingRankKeys,
    maxSources: opts.maxSources ?? 12,
    signal: opts.signal,
    skipBackfill: false,
  })
  return { text: strict.text, sources: strict.sources, citations: strict.citations }
}

/** Push-based recovery: follow an in-flight harness turn after the browser reconnected. */
export async function streamFreeChatRecover(opts: {
  chatId: string
  signal: AbortSignal
  onActivity: (a: FreeChatActivity) => void
  onDelta: (fullText: string) => void
  onSources?: (sources: FreeChatSource[], citations: Record<string, VerifiedCitation>) => void
}): Promise<{
  text: string
  stillRunning: boolean
  sources?: FreeChatSource[]
  citations?: Record<string, VerifiedCitation>
}> {
  const c = await harness(opts.chatId, { customer: FREE_CHAT_CUSTOMER, main: false })
  const sessionId = c.sessionId
  const deadline = Date.now() + FREE_CHAT_RECOVER_WAIT_MS

  while (Date.now() < deadline && !opts.signal.aborted) {
    if (isFreeChatHarnessCancelPending(opts.chatId)) {
      return { text: '', stillRunning: false }
    }
    const { log, mapped, answerForLastUser } = await loadRecoverLogSnapshot(opts.chatId)
    if (answerForLastUser) {
      const verified = await verifyRecoveredFreeChatAnswer({
        chatId: opts.chatId,
        answer: answerForLastUser,
        signal: opts.signal,
      })
      opts.onDelta(verified.text)
      if (verified.sources.length) opts.onSources?.(verified.sources, verified.citations)
      return {
        text: verified.text,
        stillRunning: false,
        sources: verified.sources,
        citations: verified.citations,
      }
    }
    const logOpen = Boolean(log?.open)
    const harnessRunning = await readHarnessSessionRunning(c, sessionId)
    if (!recoverWaitShouldContinue(mapped, logOpen, harnessRunning, null)) {
      return { text: '', stillRunning: false }
    }
    if (logOpen || harnessRunning) {
      opts.onActivity({
        id: 'recover',
        kind: 'thinking',
        label: 'Recovering answer…',
        done: false,
      })
      const merged = await followRecoverHarnessTurn({
        c,
        sessionId,
        signal: opts.signal,
        onDelta: opts.onDelta,
      })
      if (merged) {
        const verified = await verifyRecoveredFreeChatAnswer({
          chatId: opts.chatId,
          answer: merged,
          signal: opts.signal,
        })
        opts.onDelta(verified.text)
        if (verified.sources.length) opts.onSources?.(verified.sources, verified.citations)
        return {
          text: verified.text,
          stillRunning: false,
          sources: verified.sources,
          citations: verified.citations,
        }
      }
      const after = await loadRecoverLogSnapshot(opts.chatId)
      if (after.answerForLastUser) {
        const verified = await verifyRecoveredFreeChatAnswer({
          chatId: opts.chatId,
          answer: after.answerForLastUser,
          signal: opts.signal,
        })
        opts.onDelta(verified.text)
        if (verified.sources.length) opts.onSources?.(verified.sources, verified.citations)
        return {
          text: verified.text,
          stillRunning: false,
          sources: verified.sources,
          citations: verified.citations,
        }
      }
      const stillOpen = Boolean(after.log?.open) || (await readHarnessSessionRunning(c, sessionId))
      if (stillOpen && !isFreeChatHarnessCancelPending(opts.chatId)) {
        return { text: '', stillRunning: true }
      }
      return { text: '', stillRunning: false }
    }
    opts.onActivity({
      id: 'recover-wait',
      kind: 'thinking',
      label: 'Waiting for answer to start…',
      done: false,
    })
    try {
      await sleepMs(FREE_CHAT_RECOVER_POLL_MS, opts.signal)
    } catch {
      break
    }
  }

  const harnessRunning = await readHarnessSessionRunning(c, sessionId)
  if (harnessRunning && !isFreeChatHarnessCancelPending(opts.chatId)) {
    return { text: '', stillRunning: true }
  }
  return { text: '', stillRunning: false }
}
