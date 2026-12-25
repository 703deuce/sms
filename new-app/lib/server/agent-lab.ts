import 'server-only'
import { normalizeEventTimestamp, stepFromAcp, stepFromLegacy, type StepInfo } from '@/lib/agent-lab/progress'
import { duplicateAgentReplyReason, splitAttachmentNote, withAttachmentLine } from '@/lib/agent-lab/repeat'

/**
 * Transovo Agent Lab: server-side bridge to Rick's own OpenHands agent server.
 * AGENT_LAB_URL / AGENT_LAB_TOKEN stay on the server; the browser only talks to /api/agent-lab/*.
 */

/** Each conversation works only in its own job folder: /workspace/jobs/<conversation id>. */
export const AGENT_LAB_JOBS_ROOT = '/workspace/jobs'
const LEGACY_WORKDIR = '/workspace/project'
const CONVERSATION_ID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i

export function isConversationId(id: string | null | undefined): id is string {
  return typeof id === 'string' && CONVERSATION_ID.test(id)
}

/** The job folder for a conversation (null for a malformed id). */
export function jobDir(id: string | null | undefined): string | null {
  return isConversationId(id) ? `${AGENT_LAB_JOBS_ROOT}/${id}` : null
}

export class AgentLabError extends Error {
  constructor(message: string, public status = 502) {
    super(message)
  }
}

function config() {
  const url = process.env.AGENT_LAB_URL?.trim().replace(/\/+$/, '')
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!url || !token) throw new AgentLabError('Agent Lab is not configured on this server', 503)
  return { url, token }
}

export async function agentLabFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { url, token } = config()
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${url}${path}`, { ...rest, headers, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new AgentLabError('Agent server unreachable')
  }
}

export async function agentLabJson<T = unknown>(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const res = await agentLabFetch(path, init)
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new AgentLabError(`Agent server ${res.status}: ${text.slice(0, 300)}`, res.status >= 500 ? 502 : res.status)
  }
  return (await res.json()) as T
}

export function agentLabErrorResponse(err: unknown): Response {
  const status = err instanceof AgentLabError ? err.status : 500
  const message = err instanceof Error ? err.message : 'Agent Lab error'
  return Response.json({ error: message }, { status })
}

// ---- Run daemon (queue, routines, notifications, desktop) on the agent server, port 8010 ----

function runnerBase(): string {
  const explicit = process.env.AGENT_LAB_RUNNER_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const { url } = config()
  const u = new URL(url)
  u.port = '8010'
  return u.toString().replace(/\/+$/, '')
}

export async function runnerFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { token } = config()
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 20_000, ...rest } = init
  try {
    return await fetch(`${runnerBase()}${path}`, { ...rest, headers, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new AgentLabError('Agent Lab runner unreachable')
  }
}

/** Streaming GET to the runner (SSE). No timeout: the stream stays open until the browser disconnects (signal). */
export async function runnerStream(path: string, signal: AbortSignal): Promise<Response> {
  const { token } = config()
  const headers = new Headers({ Accept: 'text/event-stream', 'X-Session-API-Key': token })
  try {
    return await fetch(`${runnerBase()}${path}`, { method: 'GET', headers, cache: 'no-store', signal })
  } catch (err) {
    if (signal.aborted) throw err
    throw new AgentLabError('Agent Lab runner unreachable')
  }
}

export async function runnerJson<T = unknown>(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const res = await runnerFetch(path, init)
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new AgentLabError(String(data?.error ?? `Runner ${res.status}`), res.status >= 500 ? 502 : res.status)
  return data
}

// ---- Chat voice (record -> Whisper text, play a bubble -> Kokoro audio) on the agent server, port 6090 ----

function voiceBase(): string {
  const explicit = process.env.AGENT_LAB_VOICE_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const { url } = config()
  const u = new URL(url)
  u.port = '6090'
  return u.toString().replace(/\/+$/, '')
}

/** The host-only voice service; same X-Session-API-Key as the agent server and runner. */
export async function voiceFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { token } = config()
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  const { timeoutMs = 60_000, ...rest } = init
  try {
    return await fetch(`${voiceBase()}${path}`, { ...rest, headers, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new AgentLabError('Voice service unreachable')
  }
}

// ---- Live browser takeover (GB-199): operator-svc's front listener on the agent server, port 6191 ----
// Transovo host only (ufw) + the same X-Session-API-Key; every frame/input/done call also needs the takeover's one-time token.

function operatorFrontBase(): string {
  const explicit = process.env.AGENT_LAB_OPERATOR_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const { url } = config()
  const u = new URL(url)
  u.port = '6191'
  return u.toString().replace(/\/+$/, '')
}

/** Open the operator front listener and return the raw response, so an SSE body can be forwarded without polling. */
export async function operatorFrontStream(path: string, signal: AbortSignal): Promise<Response> {
  const { token } = config()
  try {
    return await fetch(`${operatorFrontBase()}${path}`, {
      headers: { 'X-Session-API-Key': token, Accept: 'text/event-stream' },
      cache: 'no-store',
      signal,
    })
  } catch {
    throw new AgentLabError('Live browser service unreachable')
  }
}

export async function operatorFrontJson<T = unknown>(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const { token } = config()
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 15_000, ...rest } = init
  let res: Response
  try {
    res = await fetch(`${operatorFrontBase()}${path}`, { ...rest, headers, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new AgentLabError('Live browser service unreachable')
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new AgentLabError(String(data?.error ?? `Live browser service ${res.status}`), res.status >= 500 ? 502 : res.status)
  return data
}

// ---- Vault panel endpoint (the NEW broker-held vault store) on the agent server, port 6097 ----

function vaultPanelBase(): string {
  const explicit = process.env.AGENT_LAB_VAULT_PANEL_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const { url } = config()
  const u = new URL(url)
  u.port = '6097'
  return u.toString().replace(/\/+$/, '')
}

/** The host-only vault-panel service (broker vaultstore); same X-Session-API-Key as the agent server, runner and voice. Values are write-only through it: it lists metadata, derives card brand/last 4/limit host-side, stores and deletes — it never returns a credential value. */
export async function vaultPanelFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { token } = config()
  const headers = new Headers(init.headers)
  headers.set('X-Session-API-Key', token)
  if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const { timeoutMs = 30_000, ...rest } = init
  try {
    return await fetch(`${vaultPanelBase()}${path}`, { ...rest, headers, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new AgentLabError('Vault service unreachable')
  }
}

export async function vaultPanelJson<T = unknown>(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const res = await vaultPanelFetch(path, init)
  if (!res.ok) {
    // never forward the service's error body beyond its generic message
    throw new AgentLabError(`Vault service ${res.status}`, res.status >= 500 ? 502 : res.status)
  }
  return (await res.json()) as T
}

// ---- Output filter: redact anything that looks like a secret before it reaches the page ----

const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}/g,
  /\bsk_[A-Za-z0-9]{20,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}/g,
  /\bxai-[A-Za-z0-9]{20,}/g,
  /\br8_[A-Za-z0-9]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /(Bearer|Token)\s+[A-Za-z0-9._~+/-]{20,}=*/g,
]
const ASSIGNMENT = /\b([A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD))(["']?\s*[=:]\s*["']?)([^\s"',;]{8,})/g
const URL_SECRET = /([?&](?:key|token|api_key|apikey|access_token|secret|sig|signature|X-Amz-Signature|X-Amz-Credential)=)[^&\s"']+/gi

let knownValues: string[] | null = null
function knownSecretValues(): string[] {
  if (knownValues) return knownValues
  knownValues = Object.entries(process.env)
    .filter(([k, v]) => /KEY|TOKEN|SECRET|PASSWORD/i.test(k) && typeof v === 'string' && v.trim().length >= 16)
    .map(([, v]) => (v as string).trim())
    .sort((a, b) => b.length - a.length)
  return knownValues
}

export function redactSecrets(text: string): string {
  if (!text) return text
  let out = text
  for (const v of knownSecretValues()) if (out.includes(v)) out = out.split(v).join('[redacted]')
  for (const re of SECRET_PATTERNS) out = out.replace(re, '[redacted]')
  out = out.replace(ASSIGNMENT, (_m, name, sep) => `${name}${sep}[redacted]`)
  out = out.replace(URL_SECRET, (_m, p) => `${p}[redacted]`)
  return out
}

/** Paths the browser may read: files inside a conversation's job folder (or the legacy project folder) only. */
export function safeWorkspacePath(raw: string | null): string | null {
  if (!raw) return null
  const p = raw.trim()
  if (p.includes('\0') || p.split('/').some((seg) => seg === '..' || seg === '.')) return null
  const job = /^\/workspace\/jobs\/([^/]+)\/./.exec(p)
  if (job && isConversationId(job[1])) return p
  if (p.startsWith(`${LEGACY_WORKDIR}/`)) return p
  return null
}

// ---- Attachments: files Rick uploads go to <job folder>/inputs/ ----

export const MAX_ATTACHMENT_BYTES = 200 * 1024 * 1024
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|heic|bmp)$/i

function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file'
  const clean = base.replace(/[^\w.\- ]+/g, '_').replace(/^\.+/, '').trim().slice(0, 120)
  return clean || 'file'
}

/** Uploads files into /workspace/jobs/<id>/inputs/ and returns the saved paths. `write` replaces the old agent server's upload (chats on the stock harness use the launcher's). */
export async function saveAttachments(conversationId: string, files: File[], write?: (conversationId: string, storedName: string, file: File) => Promise<void>): Promise<string[]> {
  const dir = jobDir(conversationId)
  if (!dir) throw new AgentLabError('Invalid conversation id', 400)
  const total = files.reduce((n, f) => n + f.size, 0)
  if (total > MAX_ATTACHMENT_BYTES) throw new AgentLabError('Attachments are too large (200 MB max per message)', 413)
  const used = new Set<string>()
  const paths: string[] = []
  for (const f of files) {
    let name = safeFileName(f.name)
    const dot = name.lastIndexOf('.')
    for (let i = 2; used.has(name.toLowerCase()); i++) name = dot > 0 ? `${name.slice(0, dot)}-${i}${name.slice(dot)}` : `${name}-${i}`
    used.add(name.toLowerCase())
    const stored = `${Date.now().toString(36)}-${name}`
    const path = `${dir}/inputs/${stored}`
    if (write) {
      await write(conversationId, stored, f)
      paths.push(path)
      continue
    }
    const form = new FormData()
    form.append('file', f, name)
    const res = await agentLabFetch(`/api/file/upload?path=${encodeURIComponent(path)}`, { method: 'POST', body: form, timeoutMs: 300_000 })
    if (!res.ok) throw new AgentLabError(`Upload failed for ${name} (${res.status})`)
    paths.push(path)
  }
  return paths
}

/**
 * Structured attachment markers appended to the user's message.
 * The Rust `agent-ember-gw-rs` gateway (:6218) reads each `[AGENTLAB_MEDIA:<path>|mime=<mime>]`
 * line and injects the actual file bytes natively (input_image, input_video, input_audio,
 * input_file, or input_text) into the agent's own Muse Ember 1.1 Responses API turn.
 */
export function attachmentNote(paths: string[], opts: { inlineImages?: boolean; files?: File[] } = {}): string {
  if (!paths.length) return ''
  const lines = paths.map((p, idx) => {
    const mime = opts.files?.[idx]?.type?.trim() || 'application/octet-stream'
    return `[AGENTLAB_MEDIA:${p}|mime=${mime}]`
  })
  return `\n\n[Attached files]\n${lines.join('\n')}`
}

/** The browser's IANA time zone ("America/Chicago") if it looks like one; the runner validates it again. */
export function cleanTimeZone(raw: unknown): string | undefined {
  const tz = typeof raw === 'string' ? raw.trim() : ''
  if (!tz || tz.length > 64 || !/^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)*$/.test(tz)) return undefined
  return tz
}

/** Reads `{ message, files[], timezone }` from either JSON or multipart form data. */
/** GB-18: a named team agent id (letters, digits, dashes). Anything else is ignored (= the main agent). */
function cleanAgentId(v: unknown): string | undefined {
  const s = typeof v === 'string' ? v.trim() : ''
  return /^[a-z0-9][a-z0-9_-]{0,47}$/.test(s) ? s : undefined
}

/** Builder (Tony t2378u): a chat started from a specialized page carries its profile; only known profiles pass. */
export const CHAT_PROFILES = ['builder'] as const
export type ChatProfile = (typeof CHAT_PROFILES)[number]
function cleanProfile(v: unknown): ChatProfile | undefined {
  return (CHAT_PROFILES as readonly string[]).includes(String(v ?? '')) ? (String(v) as ChatProfile) : undefined
}

/** Builder select-and-ask context (opaque JSON for the launcher, which validates and renders it); dropped when malformed or too big. */
function cleanContext(v: unknown): Record<string, unknown> | undefined {
  if (typeof v !== 'string' || !v || v.length > 300_000) return undefined
  try {
    const j = JSON.parse(v) as unknown
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

export async function readMessageRequest(request: Request): Promise<{ message: string; files: File[]; timezone?: string; agentId?: string; agentMain?: boolean; profile?: ChatProfile; plan?: boolean; context?: Record<string, unknown>; later?: boolean }> {
  const type = request.headers.get('content-type') ?? ''
  if (type.includes('multipart/form-data')) {
    const form = await request.formData()
    const files = form.getAll('files').filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f)
    return {
      message: String(form.get('message') ?? '').trim(),
      files,
      timezone: cleanTimeZone(form.get('timezone')),
      agentId: cleanAgentId(form.get('agentId')),
      agentMain: form.get('agentMain') !== '0',
      profile: cleanProfile(form.get('profile')),
      plan: form.get('plan') === '1',
      context: cleanContext(form.get('context')),
      later: form.get('later') === '1',
    }
  }
  const body = (await request.json().catch(() => ({}))) as { message?: string; timezone?: string; agentId?: string; agentMain?: boolean; profile?: string; plan?: boolean }
  return { message: String(body.message ?? '').trim(), files: [], timezone: cleanTimeZone(body.timezone), agentId: cleanAgentId(body.agentId), agentMain: body.agentMain !== false, profile: cleanProfile(body.profile), plan: body.plan === true }
}

// ---- Conversation events → compact chat items ----

/** Rejections from the context-restore step ("Not executed: … context was condensed …"), not the safety guard. */
export function isContextRestoreRejection(reason: string): boolean {
  return /^\s*Not executed:/i.test(reason) && /condens/i.test(reason)
}

export type AgentLabItem = {
  id: string
  ts: string
  type: 'message' | 'action' | 'observation' | 'error'
  role?: 'user' | 'agent'
  tool?: string
  title?: string
  text: string
  isError?: boolean
  /** Runner-injected user lines (helpers, front desk, job status) — not Rick's chat bubbles. */
  systemNote?: boolean
  /** One tool call in plain words (lib/agent-lab/progress.ts). The page turns these into one status line and a short plan. */
  step?: StepInfo
}

export type RawEvent = Record<string, any>

function textOf(content: unknown): string {
  if (!Array.isArray(content)) return typeof content === 'string' ? content : ''
  return content
    .map((c: any) => (c && typeof c === 'object' && typeof c.text === 'string' ? c.text : ''))
    .filter(Boolean)
    .join('\n')
}

function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more characters)` : s
}

// The runner wraps everything it adds around the user's own words (intent line, pinned requirements, attached skills) in
// <runner-context>…</runner-context>. Show only the user's text: drop those blocks structurally, never edit the text itself.
const RUNNER_CONTEXT_BLOCK = /<runner-context>[\s\S]*?<\/runner-context>\s*/g
// Messages saved before the tags existed: the runner's exact heading, and leading paragraphs that open with a runner tag.
const LEGACY_SKILLS_HEADING = '\n\n## Skills attached for this task (by the runner)'
const LEGACY_RUNNER_PARAGRAPH = /^\[(?:Intent|Ask first|Skill router|Required first, checked by the runner|Requirements from the user, verbatim, pinned by the runner|Delivery check)\b/

function stripRunnerContext(text: string): string {
  if (text.includes('<runner-context>')) return text.replace(RUNNER_CONTEXT_BLOCK, '').trim()
  const cut = text.indexOf(LEGACY_SKILLS_HEADING)
  let t = cut >= 0 ? text.slice(0, cut) : text
  if (cut < 0 && !LEGACY_RUNNER_PARAGRAPH.test(t)) return text
  const paras = t.split(/\n{2,}/)
  while (paras.length && LEGACY_RUNNER_PARAGRAPH.test(paras[0])) paras.shift()
  t = paras.join('\n\n')
  return t.trim()
}

// Every bracket tag the runner puts at the start of a message it injects into a chat (mirrors HARNESS_TAGS in
// runner/rollover.py and SYSTEM_TAGS in tools/agent-context). The agent reads these; the customer never typed them.
const RUNNER_USER_NOTE =
  /^\[(?:Sent by|Background job|Front desk|Helper|Vision helper|Message from|Context rollover|Context restored|Recovery|Step budget|Goal check|Completion check|Loop guard|Skill gate|Visual gate|Browser ready|Model routing|Retry|Delivery|No answer)\b/

/** A customer message as the page shows it: their words and the names of the files they sent, never the agent-facing note with folder paths. */
function plainUserText(text: string): string {
  const { body, files } = splitAttachmentNote(text)
  return files.length ? withAttachmentLine(body, files) : text
}

function isRunnerInjectedUserMessage(e: RawEvent, text: string): boolean {
  if (e.source !== 'user') return false
  if (typeof e.sender === 'string' && e.sender.startsWith('conversation:')) return true
  return RUNNER_USER_NOTE.test(text)
}

const RAW_TOOL_SUMMARY = /^[A-Za-z0-9_.-]+:\s*[{[]/
const INTERNAL_ID = /\b(?:rt|ti|rm|run|ca)_[A-Za-z0-9_-]+/
const PROVIDER_SLUG = /\b[A-Z]{3,}_[A-Z0-9_]{8,}\b/

/** Folder / query wording customers should never see in step titles or the job status bar. */
const INTERNAL_JARGON =
  /\bGAQL\b|\/workspace\/jobs\/|\b(?:out|log|helpers|work)\/|\b(?:job|log|out|helpers?|work) folder\b|\btask file\b|\btask\.md\b|\blog file\b|\busage\b/i
// chattest-batch 2026-11-28: internal tool, command and vendor words seen in step titles tonight ("List MCP servers before
// connecting", "run research fanout fetch pages", "Delete supplier reminder via routine rm", "Show weekly routine details").
const INTERNAL_WORDS =
  /\b(?:mcp|fan-?out|checkpoint|bgjob|cli|json|schema|slug|composio|connector|helpers?|routines?|rm|stdout|stderr|toolkit|subagent|runner|hook|cron|argv)\b|\b[a-z]+_[a-z0-9_]+\b|`|(?:^|\s)--[a-z]/i

function hasInternalWording(title: string): boolean {
  const t = title.trim()
  if (!t) return true
  if (RAW_TOOL_SUMMARY.test(t)) return true
  if (/"command"\s*:/.test(t)) return true
  if (INTERNAL_ID.test(t) || PROVIDER_SLUG.test(t)) return true
  if (INTERNAL_JARGON.test(t)) return true
  if (INTERNAL_WORDS.test(t)) return true
  return false
}

/** True when a tool summary is the raw fallback (tool name + JSON/ids), not a short plain label. */
function isRawStepTitle(title: string): boolean {
  return hasInternalWording(title)
}

/**
 * Rewrite a customer-visible step or status-bar label that still has internal wording.
 * Returns the original text when it is already plain, a mapped phrase when we can tell
 * what happened, or '' so the caller can fall back (for example to the command).
 */
export function plainCustomerLabel(text: string): string {
  const t = String(text || '').trim()
  if (!t) return ''
  const lower = t.toLowerCase()
  if (/\b(job start|start(?:ed|ing)? (a )?background job)\b/.test(lower)) return 'Working on it in the background'
  if (/\busage\b/.test(lower)) return 'Checked the connection'
  if (!hasInternalWording(t)) return t
  if (/\b(task file|task\.md|background task)\b/.test(lower)) return 'Prepared the background job'
  if (/\b(to out\/?|out\/|saved results|write result|result files|connector output)\b/.test(lower)) return 'Saved results'
  if (/\b(job folder|log folder|log file|helpers? folder|parent job folder)\b/.test(lower)) {
    return /\b(check|inspect|list|look|verify)\b/.test(lower) ? 'Checked the work' : 'Prepared the background job'
  }
  if (/\bGAQL\b/i.test(t)) return /\b(check|inspect|verify|review)\b/.test(lower) ? 'Checked the results' : 'Used a connected app'
  // chattest-batch: plain labels for the internal words above (display only; never decides what the agent does)
  if (/\bcheckpoint\b/.test(lower)) return 'Saved progress'
  if (/\bmcp\b|\bagent_mcp/.test(lower)) return /\b(find|search|look)/.test(lower) ? 'Looked for a tool' : 'Checked available tools'
  if (/\bfan-?out\b/.test(lower)) return /\b(fetch|read|page|open)/.test(lower) ? 'Read web pages' : 'Working on it'
  if (/\b(?:routines?|reminders?|cron)\b/.test(lower)) {
    const noun = /\breminders?\b/.test(lower) ? 'reminder' : 'scheduled task'
    if (/\b(delete|remove|rm|cancel)\b/.test(lower)) return `Removed a ${noun}`
    if (/\b(pause)\b/.test(lower)) return `Paused a ${noun}`
    if (/\b(resume)\b/.test(lower)) return `Resumed a ${noun}`
    if (/\b(add|create|set|schedule)\b/.test(lower)) return `Set up a ${noun}`
    if (/\b(show|list|detail|check|view|look)\b/.test(lower)) return `Checked the ${noun}s`
    return `Updated a ${noun}`
  }
  return ''
}

function skillDisplayName(name: string): string {
  const pretty = name.replace(/^lab-/, '').replace(/[_-]+/g, ' ').trim()
  return pretty && !INTERNAL_WORDS.test(pretty) && !INTERNAL_JARGON.test(pretty) ? `Loaded the ${pretty} skill` : 'Loaded a skill'
}

function oneCommandLabel(raw: string): string {
  const cmd = raw
    .replace(/^\s*(?:\d*>\s*\S+\s*)+/, '')
    .replace(/[0-9]*[>&].*$/, '')
    .trim()
  if (!cmd) return ''
  const tokens = cmd.split(/\s+/).filter((t) => t && t !== 'sudo')
  const bin = (tokens[0]?.split('/').pop() || '').replace(/`/g, '')
  if (!bin || ['echo', 'head', 'grep', 'tail', 'awk', 'sed', 'cat', 'true', 'ls', 'pwd', 'cd', 'wc', 'date', 'sleep', 'which', 'export', 'set', 'test', 'mkdir'].includes(bin) && !(bin === 'mkdir' && /\b(?:log|out|helpers)\b/.test(cmd))) return ''
  if (tokens.includes('--help') || tokens.includes('-h')) return 'Checked command help'
  if (bin === 'job') {
    const sub = tokens[1] || ''
    if (sub === 'start') return 'Working on it in the background'
    if (sub === 'steer') return 'Updated the work in the background'
    if (sub === 'cancel') return 'Stopped the work in the background'
    if (sub === 'list' || sub === 'status') return 'Checked the work'
    return 'Updated the work in the background'
  }
  if (bin === 'checkpoint') return 'Saved progress'
  if ((bin === 'cp' || bin === 'tee' || bin === 'install' || bin === 'mv') && /(?:^|\s)(?:out|log)\//.test(cmd)) return 'Saved results'
  if (bin === 'mkdir' && /\b(?:log|out|helpers)\b/.test(cmd)) return 'Prepared the background job'
  if (bin === 'connector') {
    const sub = tokens[1] || ''
    const map: Record<string, string> = {
      'trigger-pause': 'Paused a trigger',
      'trigger-resume': 'Resumed a trigger',
      'trigger-list': 'Listed triggers',
      'trigger-create': 'Created a trigger',
      'trigger-delete': 'Deleted a trigger',
      'trigger-auto-do': 'Updated automatic actions',
      'trigger-info': 'Looked up a trigger',
      'trigger-events': 'Listed trigger events',
      'trigger-retry': 'Retried a trigger event',
      triggers: 'Listed trigger types',
      tools: "Looked up an app's tools",
      tool: 'Looked up an app tool',
      schema: 'Looked up an app tool',
      call: 'Used a connected app',
      status: 'Checked connected apps',
      connected: 'Checked connected apps',
      link: 'Started an app connection',
      connect: 'Connected an app',
      disconnect: 'Removed a connection',
      reconnect: 'Started a reconnection',
      'auth-fields': 'Checked how to connect an app',
      auth_fields: 'Checked how to connect an app',
      fields: 'Checked how to connect an app',
      usage: 'Checked the connection',
    }
    return map[sub] || 'Used a connected app'
  }
  if (bin === 'routine') {
    const sub = tokens[1] || ''
    const map: Record<string, string> = {
      pause: 'Paused a scheduled task',
      resume: 'Resumed a scheduled task',
      list: 'Checked scheduled tasks',
      show: 'Checked a scheduled task',
      add: 'Set up a scheduled task',
      edit: 'Changed a scheduled task',
      rm: 'Removed a scheduled task',
      run: 'Ran a scheduled task',
      'auto-do': 'Updated automatic actions',
    }
    return map[sub] || 'Updated a scheduled task'
  }
  if (bin === 'remind') {
    const sub = tokens[1] || ''
    const map: Record<string, string> = { rm: 'Removed a reminder', remove: 'Removed a reminder', delete: 'Removed a reminder', cancel: 'Removed a reminder', list: 'Checked reminders', show: 'Checked a reminder', edit: 'Changed a reminder', pause: 'Paused a reminder', resume: 'Resumed a reminder' }
    return map[sub] || 'Set a reminder'
  }
  if (bin === 'notify') return 'Sent a notification'
  // Map the kind of command to a plain label; never show the command itself.
  const KIND: Record<string, string> = {
    python: 'Processed data', python3: 'Processed data', node: 'Processed data', ruby: 'Processed data', jq: 'Processed data',
    readpage: 'Read a web page', search: 'Searched the web', curl: 'Fetched data', wget: 'Fetched data',
    'browser-shot': 'Took a screenshot', 'job-browser': 'Opened a web page', 'desktop-open': 'Opened a web page',
    ffmpeg: 'Processed media', ffprobe: 'Checked a media file',
  }
  return KIND[bin] || 'Ran a command'
}

/** Drop what is not a command: heredoc bodies, quoted text (arguments, inline code) and a quote cut off by truncation. */
function stripShellNoise(command: string): string {
  return String(command || '')
    .split(/<<-?\s*['"]?\w+['"]?/)[0]
    .replace(/'[^']*'|"[^"]*"/g, ' ')
    .replace(/['"][^'"]*$/, ' ')
}

function plainTerminalTitle(command: string): string {
  const parts = stripShellNoise(command)
    .split(/&&|\|\||;|\n/)
    .map((s) => oneCommandLabel(s))
    .filter(Boolean)
  const specific = parts.filter((p) => p !== 'Ran a command')
  const unique = [...new Set(specific.length ? specific : parts)]
  if (unique.length === 0) return 'Ran a command'
  if (unique.length === 1) return unique[0]
  if (unique.length === 2) return `${unique[0]} and ${unique[1].charAt(0).toLowerCase()}${unique[1].slice(1)}`
  return unique[0]
}

/**
 * The background-job status bar line. The runner reports either a model-written summary or a raw "tool: argument"
 * fallback (for example "terminal: <command>"); customers only ever see a plain label, mapped from the kind of tool or
 * command, never the command, a path or a web address.
 */
const TOOL_PROGRESS_LINE = /^([a-z][a-z0-9_.-]*):\s*([\s\S]*)$/
export function plainProgressLabel(raw: string): string {
  const t = String(raw || '').trim()
  if (!t) return ''
  const lower = t.toLowerCase()
  if (lower.includes('checkpoint')) return 'Saved progress'
  const m = TOOL_PROGRESS_LINE.exec(t)
  if (m) {
    const tool = m[1]
    if (tool === 'terminal') {
      const label = plainTerminalTitle(m[2])
      return label === 'Ran a command' ? 'Working on it' : label
    }
    if (tool === 'file_editor' || tool === 'str_replace_editor' || tool === 'edit_file') return 'Worked on a file'
    if (tool === 'task_tracker') return 'Updated the plan'
    if (tool === 'agent_skill' || tool === 'skill') return 'Loaded a skill'
    if (tool.startsWith('browser')) return 'Browsed a web page'
    if (tool.startsWith('fetch')) return 'Read a web page'
    if (TOOL_LABELS[tool]) return TOOL_LABELS[tool]
    return 'Working on it'
  }
  if (/https?:\/\//i.test(t)) return 'Working on it'
  return plainCustomerLabel(t) || 'Working on it'
}

/** Plain step titles for agent tools that are not terminal commands (the raw tool name used to show: agent_mcp_list). */
const TOOL_LABELS: Record<string, string> = {
  agent_mcp_list: 'Checked available tools',
  agent_mcp_find: 'Looked for a tool',
  agent_mcp_call: 'Used a connected tool',
  agent_checkpoint: 'Saved progress',
  agent_verify: 'Checked the work',
  agent_task_start: 'Planned the work',
  agent_task_update: 'Updated the plan',
  agent_task_status: 'Checked the plan',
  agent_load_browser: 'Opened the browser',
  // Connected-app (Composio) meta tools: the raw names showed as "Worked on it" (ecom audit 2026-11-30)
  COMPOSIO_SEARCH_TOOLS: 'Looked up the connected app tools',
  COMPOSIO_GET_TOOL_SCHEMAS: 'Checked how to use a connected app',
  COMPOSIO_MULTI_EXECUTE_TOOL: 'Used a connected app',
  agent_view: 'Looked at images',
  agent_skill: 'Loaded a skill',
  fetch_fetch: 'Read a web page',
  fetch: 'Read a web page',
  think: 'Thought it through',
  task_tracker: 'Updated the plan',
}

function toolLabel(tool: string): string {
  if (TOOL_LABELS[tool]) return TOOL_LABELS[tool]
  if (tool.startsWith('fetch')) return 'Read a web page'
  if (tool.startsWith('browser')) return 'Browsed a web page'
  if (/mcp/i.test(tool) || tool.startsWith('COMPOSIO_')) return 'Used a connected tool'
  return 'Worked on it'
}

function plainStepTitle(tool: string, summary: string, action: Record<string, any>): string {
  const command = String(action.command ?? '')
  const path = String(action.path ?? '')
  if (tool === 'terminal' && /\bjob\s+start\b/.test(command)) return 'Working on it in the background'
  if (tool === 'file_editor' && /(?:\/|^)log\/task\.md$|\btask\.md\b|background task file/i.test(`${path} ${summary}`)) {
    return action.command === 'view' ? 'Checked the work' : 'Prepared the background job'
  }
  if (summary && !isRawStepTitle(summary)) return summary
  const mapped = summary ? plainCustomerLabel(summary) : ''
  if (mapped) return mapped
  if (tool === 'terminal') {
    const fromCmd = plainTerminalTitle(command)
    if (fromCmd === 'Ran a command' && /(?:^|\s)(?:out|log)\//.test(command)) return 'Saved results'
    return fromCmd
  }
  if (tool === 'agent_skill' || tool === 'skill' || tool === 'invoke_skill') {
    const name = String(action.data?.name ?? action.name ?? '')
    const fromSummary = summary.match(/"name"\s*:\s*"([^"]+)"/)
    return skillDisplayName(name || fromSummary?.[1] || '')
  }
  if (tool === 'file_editor') {
    const what = action.command === 'view' ? 'Viewed a file' : action.command === 'create' ? 'Created a file' : 'Edited a file'
    return what
  }
  return toolLabel(tool)
}

function describeAction(e: RawEvent): { title: string; text: string } {
  const a = (e.action ?? {}) as Record<string, any>
  const tool = String(e.tool_name ?? a.kind ?? 'action')
  const summary = typeof e.summary === 'string' ? e.summary : ''
  const title = plainStepTitle(tool, summary, a)
  if (tool === 'terminal') return { title, text: String(a.command ?? '') }
  if (tool === 'file_editor') {
    return { title, text: String(a.path ?? '') }
  }
  if (tool.startsWith('browser')) {
    const detail = a.url ?? a.text ?? a.index ?? ''
    const fallback = 'Browsed a web page'
    return { title: isRawStepTitle(summary) ? fallback : title, text: String(detail) }
  }
  if (tool === 'task_tracker') {
    const tasks = Array.isArray(a.task_list) ? a.task_list.map((t: any) => `${t.status === 'done' ? '✓' : '•'} ${t.title ?? ''}`).join('\n') : ''
    return { title: isRawStepTitle(summary) ? 'Updated the plan' : title, text: tasks }
  }
  return { title: isRawStepTitle(summary) ? (tool === 'agent_skill' || tool === 'invoke_skill' ? title : toolLabel(tool)) : title, text: clip(JSON.stringify(a), 600) }
}

function withoutInternalPrep(items: AgentLabItem[]): AgentLabItem[] {
  const out: AgentLabItem[] = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    if (it.type === 'action' && it.title === 'Prepared the background job') {
      const next = items[i + 1]
      if (next && next.type === 'observation' && (!next.tool || !it.tool || next.tool === it.tool)) i += 1
      continue
    }
    if (it.title === 'Prepared the background job') continue
    out.push(it)
  }
  return out
}

/** A short label that is safe to show a customer: redacted, and the fallback when it still has internal wording. */
export function plainLabelOr(text: string, fallback: string): string {
  const t = redactSecrets(String(text ?? '').replace(/`/g, '').replace(/(?:\/[\w.@-]+){2,}/g, (m) => m.split('/').pop() ?? m)).trim()
  if (!t) return fallback
  const mapped = plainCustomerLabel(t)
  return mapped && !hasInternalWording(mapped) ? mapped : hasInternalWording(t) ? fallback : t
}

export function toAgentLabItems(events: RawEvent[]): AgentLabItem[] {
  return withoutInternalPrep(rawItems(events).map((i) => ({ ...i, step: i.step ? { ...i.step, label: redactSecrets(i.step.label), detail: i.step.detail ? redactSecrets(i.step.detail) : i.step.detail } : undefined, text: redactSecrets(i.text), title: i.title ? (plainCustomerLabel(redactSecrets(i.title)) || (hasInternalWording(i.title) ? 'Used a tool' : redactSecrets(i.title))) : i.title })))
}

/** Customer-facing line when a provider error ends the run (no raw provider text). */
export const PROVIDER_ERROR_LINE = 'Something went wrong on our side; please try again'

/** Model-provider / transport errors the runner treats as transient (agentd.py TRANSIENT_LLM + billing/rate-limit). */
const PROVIDER_ERROR_TEXT =
  /InternalServerError|ServiceUnavailable|RateLimit|APIConnectionError|APIError|Timeout|BadGateway|Connection (?:refused|reset|error)|Cannot connect|overloaded|LLMNoResponse|\b(?:500|502|503|504|529)\b|litellm|OpenAIException|\bbilling\b|\brate[ -]?limit/i

export function isProviderErrorText(text: string): boolean {
  return PROVIDER_ERROR_TEXT.test(String(text ?? ''))
}

function hasLaterAgentProgress(events: RawEvent[], fromIndex: number): boolean {
  for (let j = fromIndex + 1; j < events.length; j++) {
    const later = events[j]
    if (!later) continue
    if (later.kind === 'ActionEvent') return true
    if (later.kind === 'MessageEvent' && later.source === 'agent') return true
  }
  return false
}

function rawItems(events: RawEvent[]): AgentLabItem[] {
  const out: AgentLabItem[] = []
  for (let evIndex = 0; evIndex < events.length; evIndex++) {
    const e = events[evIndex]
    const base = { id: String(e.id), ts: normalizeEventTimestamp(e.timestamp) }
    switch (e.kind) {
      case 'MessageEvent': {
        const rawText = textOf(e.llm_message?.content)
        const text = e.source === 'user' ? plainUserText(stripRunnerContext(rawText)) : rawText
        if (!text) break
        if (e.source === 'environment' && /^\[Stop hook feedback\]/.test(text.trimStart())) {
          // Runner send-backs at a stop ([Turn check], [Connector check], [Deliver check], ...): internal to the agent. They
          // showed as a "Loaded memory and skills" step with runner wording in it (ecom audit 2026-11-30).
          if (/^\[Stop hook feedback\] \[Reply check\]/.test(text.trimStart()) && /replaces your previous reply/i.test(text)) {
            // The runner denied the reply just sent and asked for a clean rewrite ("This replaces your previous
            // reply"): drop the denied agent reply of this same turn (the newest agent message after the last user
            // message). Otherwise the page shows both the denied reply (with the internal path/id/vendor wording
            // the check caught) and the rewrite. Other stop-hook feedback changes nothing.
            for (let i = out.length - 1; i >= 0; i--) {
              if (out[i].type === 'message' && out[i].role === 'user') break
              if (out[i].type === 'message' && out[i].role === 'agent') {
                console.info('[agent-lab chat] dropped reply replaced by a [Reply check] rewrite', { id: out[i].id, ts: out[i].ts, feedbackId: String(e.id) })
                out.splice(i, 1)
                break
              }
            }
          }
          break
        }
        if (e.source === 'environment') {
          // Auto-loaded session context (job folder rule, memory, skills index): show collapsed.
          out.push({ ...base, type: 'observation', tool: 'context', title: 'Loaded memory and skills', text: clip(text, 6000) })
          break
        }
        if (e.source === 'user' && text.startsWith('[view] ')) {
          // Images the agent asked to see with its `view` tool (posted by the runner, not typed by Rick).
          out.push({ ...base, type: 'observation', tool: 'view', title: 'Agent looked at images', text: clip(text, 2000) })
          break
        }
        if (isRunnerInjectedUserMessage(e, text)) {
          // Runner-injected mid-run lines (front-desk nudge, job status, helper marks). Hidden on the page;
          // the agent still sees them in the conversation. Tagged <runner-context> messages already
          // stripped to empty above and were skipped.
          break
        }
        const item: AgentLabItem = { ...base, type: 'message', role: e.source === 'user' ? 'user' : 'agent', text }
        // Same-turn only (event id or timestamp window). A later turn with the same words still shows.
        const reason = item.role === 'agent' ? duplicateAgentReplyReason(out, item) : null
        if (reason) {
          console.info('[agent-lab chat] dropped duplicate agent message', { id: item.id, ts: item.ts, reason })
          break
        }
        out.push(item)
        break
      }
      case 'ActionEvent': {
        const thought = textOf(e.thought).trim()
        if (e.tool_name === 'finish') {
          const msg = String(e.action?.message ?? thought ?? '').trim()
          const stub = /^task completed as previously delivered\.?$/i.test(msg)
          const item: AgentLabItem = { ...base, type: 'message', role: 'agent', text: msg }
          // Collapse a finish that only repeats the message just delivered in this turn. A later turn's identical
          // finish still shows (dedupe uses event ids or timestamps, never text alone).
          const reason = msg && !stub ? duplicateAgentReplyReason(out, item) : null
          if (reason) {
            console.info('[agent-lab chat] dropped duplicate agent finish', { id: item.id, ts: item.ts, reason })
          } else if (msg && !stub) {
            out.push(item)
          }
          break
        }
        // Action-event thoughts are the model's scratch notes, not customer messages.
        // Showing them produced extra mid-turn progress lines ("I'll list…", "leaving this to a background job…").
        const { title, text } = describeAction(e)
        out.push({ ...base, type: 'action', tool: String(e.tool_name ?? ''), title, text, step: stepFromLegacy(e, title, plainLabelOr) })
        break
      }
      case 'ACPToolCallEvent': {
        // Engine (DSH) tool calls: one start event and one finish event per call. Kept as plain steps; the raw input is
        // read here once and never sent to the page.
        const step = stepFromAcp(e, plainLabelOr)
        if (!step) break
        out.push({ ...base, type: 'action', tool: String(e.tool_kind ?? 'other'), title: step.label, text: step.detail ?? '', isError: step.state === 'failed', step })
        break
      }
      case 'ObservationEvent': {
        const o = e.observation ?? {}
        if (e.tool_name === 'finish') break
        const text = textOf(o.content)
        out.push({
          ...base,
          type: 'observation',
          tool: String(e.tool_name ?? ''),
          text: clip(text, 4000),
          isError: Boolean(o.is_error) || (typeof o.exit_code === 'number' && o.exit_code !== 0),
        })
        break
      }
      case 'UserRejectObservation': {
        const reason = String(e.rejection_reason ?? 'Blocked')
        if (isContextRestoreRejection(reason)) {
          // Not a safety block: the runner skipped this call while it restored condensed context. Internal housekeeping,
          // not shown to the customer (chattest-batch: "Restoring context" was an internal-name leak).
          break
        }
        out.push({
          ...base,
          type: 'error',
          title: 'Blocked by safety guard',
          text: clip(reason, 2000),
          isError: true,
        })
        break
      }
      case 'AgentErrorEvent':
      case 'ConversationErrorEvent':
      case 'ServerErrorEvent': {
        const raw = String(e.error ?? e.detail ?? e.message ?? 'Error')
        if (isProviderErrorText(raw)) {
          if (hasLaterAgentProgress(events, evIndex)) break
          const lastOut = out[out.length - 1]
          if (lastOut && lastOut.type === 'error' && lastOut.text === PROVIDER_ERROR_LINE) break
          out.push({ ...base, type: 'error', text: PROVIDER_ERROR_LINE, isError: true })
          break
        }
        out.push({ ...base, type: 'error', text: clip(raw, 2000), isError: true })
        break
      }
      default:
        break
    }
  }
  return out
}

export async function listConversationEvents(id: string, sinceTs?: string | null): Promise<RawEvent[]> {
  const events: RawEvent[] = []
  let pageId: string | null = null
  for (let i = 0; i < 30; i++) {
    const qs = new URLSearchParams({ limit: '100', sort_order: 'TIMESTAMP' })
    if (pageId) qs.set('page_id', pageId)
    if (sinceTs) qs.set('timestamp__gte', sinceTs)
    const page = await agentLabJson<{ items: RawEvent[]; next_page_id: string | null }>(
      `/api/conversations/${encodeURIComponent(id)}/events/search?${qs}`,
    )
    events.push(...page.items)
    pageId = page.next_page_id
    if (!pageId) break
  }
  return events
}

export function userMessage(text: string, run = true) {
  return { role: 'user', content: [{ type: 'text', text }], run }
}

// ---- Conversation settings: saved agent settings + this conversation's job folder for the Agent Lab MCP tools + vault refs ----

type McpServer = { command?: string; args?: string[]; [k: string]: unknown }
type AgentSettings = { mcp_config?: Record<string, McpServer> | null; [k: string]: unknown }

/**
 * The saved settings in encrypted form (MCP env/headers stay as ciphertext the agent server can decrypt, instead of
 * the redacted '**********' a plain GET returns), with the built-in `agent` MCP server pointed at this job folder.
 */
export async function conversationSettings(id: string, model?: string | null) {
  const settings = await agentLabJson<{ agent_settings: AgentSettings; conversation_settings?: { max_iterations?: number } }>(
    '/api/settings',
    { headers: { 'X-Expose-Secrets': 'encrypted' } },
  )
  const agent = { ...settings.agent_settings }
  const dir = jobDir(id)
  if (agent.mcp_config?.agent && dir) {
    agent.mcp_config = { ...agent.mcp_config, agent: { ...agent.mcp_config.agent, args: ['--job', dir] } }
  }
  if (model) {
    const { llmConfigForModel } = await import('@/lib/server/agent-lab-models')
    agent.llm = await llmConfigForModel(model)
  }
  return { agentSettings: agent, maxIterations: settings.conversation_settings?.max_iterations ?? 200 }
}

/** Vault entries as lazy references the agent server resolves in-process; no value passes through this app. */
export async function vaultSecretRefs(): Promise<Record<string, { kind: 'LookupSecret'; url: string; description: string }>> {
  const base = process.env.AGENT_LAB_INTERNAL_URL?.trim().replace(/\/+$/, '') || 'http://127.0.0.1:8000'
  try {
    const data = await agentLabJson<{ secrets?: { name: string }[] }>('/api/settings/secrets')
    return Object.fromEntries(
      (data.secrets ?? []).map((s) => [s.name, { kind: 'LookupSecret' as const, url: `${base}/api/settings/secrets/${s.name}`, description: 'from the Agent Lab vault' }]),
    )
  } catch {
    return {}
  }
}


/**
 * GB-14: give the runner its own record of what the customer typed (used only to verify permission changes the
 * customer asks for in chat). Fire-and-forget; never blocks or fails the chat.
 */
export function recordCustomerMessage(conversationId: string, text: string): void {
  if (!text) return
  runnerFetch('/gb14/permissions/customer-message', {
    method: 'POST',
    body: JSON.stringify({ conversation_id: conversationId, text: text.slice(0, 8000) }),
    timeoutMs: 5_000,
  }).catch(() => {
    /* optional */
  })
}
