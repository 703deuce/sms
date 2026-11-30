/**
 * Platform trace (Platform Supervisor prerequisite A, 2026-11-30, approved t2617u/t2618u).
 *
 * Same row format as the Agent Lab phase 0 tracelib (/opt/agent/tools/tracelib.py):
 *   {at (UTC), trace_id, span_id, parent_span_id, run_id, cid, kind, name, status, detail, data, ws}
 * plus `src` (browser | web | api | worker | deploy) and `request_id`.
 * For the platform, trace_id = the request id that follows one action from the browser to the API to the worker.
 *
 * Rows are written to stdout as one line: `[trace] {json}`. The Coolify host collector
 * (~/bin/transovo-trace-collect) lifts those lines out of the container logs into one searchable store.
 *
 * Safety: every string is secret-scrubbed, signed URLs and storage URLs are cut, and PII is masked BEFORE it is
 * printed (same patterns as tracelib.scrub). Nothing here ever throws into the caller.
 * Kill switch: TRACE_OFF=1 in the app environment.
 *
 * Isomorphic: no Node imports, so middleware (edge), route handlers and the browser can all use it.
 */

export const TRACE_HEADER = 'x-request-id'
export const TRACE_WS = 'transovo-platform'
const DETAIL_MAX = 1200
const REQUEST_ID_RX = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,79}$/

export type TraceSrc = 'browser' | 'web' | 'api' | 'worker' | 'deploy'
export type TraceStatus = 'ok' | 'fail' | 'warn' | 'error' | 'info'

export type TraceRow = {
  at: string
  trace_id: string | null
  span_id: string
  parent_span_id: string | null
  run_id: null
  cid: null
  kind: string
  name: string
  status: TraceStatus
  detail: string
  data?: unknown
  ws: string
  src: TraceSrc
  request_id: string | null
}

const SECRET: Array<[RegExp, string]> = [
  [/sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}/g, 'sk-***'],
  [/\b(?:ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{16,}/g, 'gh-***'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, 'xox-***'],
  [/\bAIza[0-9A-Za-z_-]{20,}/g, 'AIza***'],
  [/\bgsk_[A-Za-z0-9]{20,}/g, 'gsk_***'],
  [/\bAKIA[0-9A-Z]{16}\b/g, 'AKIA***'],
  [/\b(?:shpat|shpca|shppa|shpss)_[A-Fa-f0-9]{16,}/g, 'shp***'],
  [/\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}/g, 'stripe-***'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, 'jwt-***'],
  [/(bearer\s+)[A-Za-z0-9._-]{12,}/gi, '$1***'],
  [/(basic\s+)[A-Za-z0-9+/=]{12,}/gi, '$1***'],
  [/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|xi-api-key|authorization|cookie)["']?\s*[:=]\s*["']?)[^\s"'&,}]{6,}/gi, '$1***'],
  [/(postgres(?:ql)?|redis|mysql|mongodb(?:\+srv)?|amqp):\/\/[^\s"'@/]+@/gi, '$1://***@'],
  // signed URLs: cut the signature and credential params
  [/([?&](?:sig|signature|token|key|code|Expires|AWSAccessKeyId|X-Amz-[A-Za-z-]+|x-amz-[a-z-]+|X-Goog-[A-Za-z-]+)=)[^&\s"']+/g, '$1***'],
  // storage / CDN object URLs are never logged in full (they can be fetched by anyone who has them)
  [/https?:\/\/[^\s"']*(?:amazonaws\.com|cloudfront\.net|supabase\.co\/storage|supabase\.in\/storage|r2\.cloudflarestorage\.com|backblazeb2\.com|blob\.core\.windows\.net|storage\.googleapis\.com|b-cdn\.net)[^\s"']*/gi, 'https://[storage-url]'],
  [/\b\d{13,19}\b/g, '[number]'],
]
const EMAIL = /\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g
// Built at runtime (not a literal): a lookbehind literal is a parse error on old Safari and would break the bundle.
let PHONE: RegExp | null = null
try {
  PHONE = new RegExp('(?<![\\w/])(?:\\+\\d{1,3}[\\s.-]?)?\\(?\\d{3}\\)?[\\s.-]\\d{3}[\\s.-]\\d{4}\\b|(?<![\\w/])\\+\\d{10,14}\\b', 'g')
} catch {
  PHONE = /(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b|\+\d{10,14}\b/g
}
const ADDR = /\b\d{1,6}\s+(?:[A-Z][A-Za-z0-9.-]*\s+){1,4}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Ln|Lane|Dr|Drive|Way|Ct|Court|Pl|Place|Pkwy|Parkway|Ter|Terrace|Cir|Circle|Hwy|Highway)\b\.?(?:,?\s*(?:Apt|Suite|Unit|#)\s*[\w-]+)?/g

/** Secrets out, signed/storage URLs cut, PII masked. Same rules as tracelib.scrub. */
export function scrub(input: unknown): string {
  if (input === null || input === undefined) return ''
  let s = typeof input === 'string' ? input : String(input)
  try {
    for (const [rx, rep] of SECRET) s = s.replace(rx, rep)
    s = s.replace(EMAIL, (_m, a: string, d: string) => `${a}***@${d}`)
    if (PHONE) s = s.replace(PHONE, (m) => `***-***-${m.replace(/\D/g, '').slice(-4)}`)
    s = s.replace(ADDR, '[address]')
  } catch {
    return '[unscrubbable]'
  }
  return s
}

const SECRET_KEY_RX = /pass|secret|token|auth|cookie|key|signature|credential|session/i

/** Deep-clean a data object: secret-looking keys dropped, strings scrubbed, sizes capped. */
export function clean(x: unknown, depth = 0): unknown {
  if (depth > 4) return '...'
  if (typeof x === 'string') return scrub(x).slice(0, DETAIL_MAX)
  if (typeof x === 'number' || typeof x === 'boolean' || x === null || x === undefined) return x ?? null
  if (Array.isArray(x)) return x.slice(0, 40).map((v) => clean(v, depth + 1))
  if (typeof x === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(x as Record<string, unknown>).slice(0, 40)) {
      const key = String(k).slice(0, 60)
      out[key] = SECRET_KEY_RX.test(key) && typeof v === 'string' ? '***' : clean(v, depth + 1)
    }
    return out
  }
  return scrub(String(x)).slice(0, DETAIL_MAX)
}

function rand(n: number): string {
  try {
    const c = (globalThis as { crypto?: Crypto }).crypto
    if (c?.getRandomValues) {
      const b = new Uint8Array(n)
      c.getRandomValues(b)
      return Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('')
    }
  } catch {
    /* fall through */
  }
  let s = ''
  for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 256).toString(16).padStart(2, '0')
  return s
}

/** New request id: <prefix>-<time36>-<random>. prefix b = browser, r = server. */
export function newRequestId(prefix: 'b' | 'r' = 'r'): string {
  return `${prefix}-${Date.now().toString(36)}-${rand(6)}`
}

export function newSpanId(): string {
  return rand(6)
}

/** A caller-supplied id is kept only when it looks like one of ours (no header injection, bounded size). */
export function validRequestId(v: string | null | undefined): string | null {
  const s = (v || '').trim()
  return REQUEST_ID_RX.test(s) ? s : null
}

export function traceOff(): boolean {
  try {
    const p = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    const v = p?.env?.TRACE_OFF
    return v === '1' || v === 'true'
  } catch {
    return false
  }
}

export type EmitInput = {
  src: TraceSrc
  kind: string
  name: string
  status?: TraceStatus
  detail?: unknown
  data?: unknown
  requestId?: string | null
  span?: string
  parent?: string | null
}

export function buildRow(i: EmitInput): TraceRow {
  const rid = validRequestId(i.requestId ?? null)
  const row: TraceRow = {
    at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    trace_id: rid,
    span_id: i.span || newSpanId(),
    parent_span_id: i.parent ?? null,
    run_id: null,
    cid: null,
    kind: i.kind,
    name: scrub(i.name).slice(0, 120),
    status: i.status || 'info',
    detail: scrub(i.detail ?? '').slice(0, DETAIL_MAX),
    ws: TRACE_WS,
    src: i.src,
    request_id: rid,
  }
  if (i.data !== undefined) row.data = clean(i.data)
  return row
}

/** Print one trace row to the console. Never throws. Returns the row (or null when off/failed). */
export function emitTrace(i: EmitInput): TraceRow | null {
  try {
    if (traceOff()) return null
    const row = buildRow(i)
    console.log('[trace] ' + JSON.stringify(row))
    return row
  } catch {
    return null
  }
}
