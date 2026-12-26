/**
 * AgentLab chats on the stock DeepSeek Harness (Dec 2026). Each chat is one stock `dsh --profile web` host started by the
 * AgentLab launcher (start/stop only). This server talks to that host directly as the harness's documented non-page API
 * caller: GET /connect?token=… -> API cookie kept here (never sent to the browser) -> the stock published client
 * (@deepseek-ai/dsh-client-connection + dsh-api-gateway + the session controller's generated Remote namespace).
 * TLS: each host serves a certificate from the AgentLab job CA below (public certificate, not a secret).
 */
import { Context } from '@deepseek-ai/cordis'
import { installConnection } from '@deepseek-ai/dsh-client-connection/client'
import TypertRegistry from '@deepseek-ai/dsh-typert-registry'
import * as Gateway from '@deepseek-ai/dsh-api-gateway/client'
import SessionRemote from '@deepseek-ai/dsh-api-session-controller/remote'
import FilesRemote from '@deepseek-ai/dsh-api-workspace-files/remote'
import { Agent, fetch as tlsFetch } from 'undici'
import WebSocket from 'ws'
import { AgentLabError, plainLabelOr, redactSecrets, runnerJson } from '@/lib/server/agent-lab'
import { stepFromHarnessTool } from '@/lib/agent-lab/progress'
import { cleanThreadTitle, stripAgentIdentity } from '@/lib/agent-lab/strip-agent-identity'
import { formatUserAttachmentText } from '@/lib/agent-lab/repeat'
import { fileLink, friendlyFileTitle, sentAttachmentLinks } from '@/lib/server/agent-lab-files'
import { wakeChatLive } from '@/lib/server/agent-lab-live-wake'
import { HostFileError, listChatFiles, readChatFileBytes, streamChatFile } from '@/lib/server/agent-lab-host-files'
import { watchSocketLiveness } from '@/lib/server/agent-lab-socket-liveness'
import { holdApproval, holdQuestion } from '@/lib/server/agent-lab-questions'
import { agentRead, sessionLog } from '@/lib/server/agent-lab-read'

const CA = `-----BEGIN CERTIFICATE-----
MIIBpzCCAU6gAwIBAgIUFo9VW2RzYrA8m3aKr8q7QbvMbywwCgYIKoZIzj0EAwIw
IDEeMBwGA1UEAwwVQWdlbnRMYWIgY2xlYW4gam9iIENBMB4XDTI2MTIwNDExNDc0
MVoXDTM2MTIwMTExNDc0MVowIDEeMBwGA1UEAwwVQWdlbnRMYWIgY2xlYW4gam9i
IENBMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEEFWaCubbMuazIAClH5KklDgc
nYWQLoQAFyGzpqzsLoDACNKUlz1EI4rnWFj7fnHvOW0BHN7yXd/DKCWUetUf8KNm
MGQwHQYDVR0OBBYEFPGYRZc5OzA28fCjzwwxqwNAZr4RMB8GA1UdIwQYMBaAFPGY
RZc5OzA28fCjzwwxqwNAZr4RMBIGA1UdEwEB/wQIMAYBAf8CAQAwDgYDVR0PAQH/
BAQDAgEGMAoGCCqGSM49BAMCA0cAMEQCIHyVnSPXzMm1J1bbyKiZFYVw0tJvpCBJ
pGfw4de1Zum+AiAvH0Sh1cTFnF/t+jkyfrDteBLuF+IJ0I8FJIrW12j4kw==
-----END CERTIFICATE-----
`
const dispatcher = new Agent({ connect: { ca: CA } })
const HOST_JOBS = '/opt/agent/workspace/jobs/'
/** The host's /connect handshake answers at once when the host is up; past this it is not coming. */
const CONNECT_TIMEOUT_MS = 30_000
/** Opening the host's stream socket (TCP + TLS + upgrade). */
const WS_HANDSHAKE_MS = 15_000

function launcherBase(): string {
  const explicit = process.env.AGENT_LAB_LAUNCHER_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const u = new URL(process.env.AGENT_LAB_URL?.trim() || 'http://127.0.0.1:8000')
  return `https://${u.hostname}:6190`
}

async function launcher<T>(path: string, body?: unknown, timeoutMs = 150_000): Promise<T> {
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!token) throw new AgentLabError('AgentLab is not configured', 503)
  const res = await tlsFetch(`${launcherBase()}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Session-API-Key': token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    dispatcher,
    signal: AbortSignal.timeout(timeoutMs),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new AgentLabError(data.error || `AgentLab launcher error (${res.status})`, res.status === 401 ? 502 : res.status)
  return data
}

/** The launcher call with an explicit method (the soul routes use PUT/DELETE, which launcher() above cannot express). Same token handling: AGENT_LAB_TOKEN stays on this server, never in the browser. */
async function launcherMethod<T>(method: string, path: string, body?: unknown, timeoutMs = 60_000): Promise<T> {
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!token) throw new AgentLabError('AgentLab is not configured', 503)
  const res = await tlsFetch(`${launcherBase()}${path}`, {
    method,
    headers: { 'X-Session-API-Key': token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    dispatcher,
    signal: AbortSignal.timeout(timeoutMs),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new AgentLabError(data.error || `AgentLab launcher error (${res.status})`, res.status === 401 ? 502 : res.status)
  return data
}

type Ensure = { url: string; token: string; sessionId: string; fresh: boolean }
/** One chat as the launcher lists it; title, turn and updatedAt come from the chat's own durable session log (stock title events). */
export type HarnessChatSummary = { id: string; customer?: string | null; agentId?: string | null; profile?: string | null; createdAt?: string | null; running: boolean; title?: string | null; turn?: string | null; limit?: string | null; updatedAt?: string | null }
type Chat = HarnessChatSummary

let chatsCache: { at: number; ids: Set<string>; chats: Chat[] } | null = null
let chatsInflight: Promise<Chat[]> | null = null
const CHATS_FRESH_MS = 10_000
const CHATS_STALE_MS = 60_000

export function invalidateHarnessChatsCache() {
  chatsCache = null
}

/** Prime per-chat cache right after creating a new harness chat so immediate /live attach avoids a cold lookup. */
export function noteHarnessChatKnown(id: string, meta?: { agentId?: string | null; profile?: string | null }) {
  const now = new Date().toISOString()
  const summary: Chat = {
    id,
    agentId: meta?.agentId ?? null,
    profile: meta?.profile ?? null,
    createdAt: now,
    updatedAt: now,
    running: true,
    turn: 'working',
  }
  if (chatOneCache.size > 500) chatOneCache.clear()
  chatOneCache.set(id, { at: Date.now(), chat: summary })
  chatsCache?.ids.add(id)
}

function refreshHarnessChats(): Promise<Chat[]> {
  if (chatsInflight) return chatsInflight
  // Singleflight deduplication: under 100-1,000 concurrent users, collapse simultaneous cache misses into 1 upstream call.
  const work = (async () => {
    // Dec 6 2026: the same list from the Rust read service (one log read per changed chat, no Python round trip); the
    // launcher answers when the service is unavailable.
    const chats = (await agentRead<{ chats: Chat[] }>('/v1/chats'))?.chats ?? (await launcher<{ chats: Chat[] }>('/chats', undefined, 8_000)).chats
    chatsCache = { at: Date.now(), ids: new Set(chats.map((c) => c.id)), chats }
    return chats
  })().finally(() => {
    if (chatsInflight === work) chatsInflight = null
  })
  chatsInflight = work
  return work
}

export async function harnessChats(fresh = false): Promise<Chat[]> {
  if (!fresh && chatsCache) {
    const age = Date.now() - chatsCache.at
    if (age <= CHATS_FRESH_MS) return chatsCache.chats
    if (age <= CHATS_STALE_MS) {
      // Stale-while-revalidate: serve immediately and refresh in background so page loads never block on /v1/chats (~1.5s).
      void refreshHarnessChats().catch(() => {})
      return chatsCache.chats
    }
  }
  return refreshHarnessChats()
}

/** Single-chat lookup via agentread (/v1/chats/:id, ~170 ms) instead of scanning all chats (/v1/chats, ~3.4 s). */

const chatOneCache = new Map<string, { at: number; chat: Chat | null }>()
const chatOneInflight = new Map<string, Promise<Chat | null>>()
/** O(1) single-chat lookup with 3s per-chat cache + singleflight deduplication (avoids N+1 full harnessChats() scans). */
export async function harnessChatById(id: string, fresh = false): Promise<Chat | null> {
  if (!fresh) {
    const hit = chatOneCache.get(id)
    if (hit && Date.now() - hit.at < 3_000) return hit.chat
    if (chatsCache && Date.now() - chatsCache.at < 5_000) {
      const fromList = chatsCache.chats.find((c) => c.id === id)
      if (fromList) {
        if (chatOneCache.size > 500) chatOneCache.clear()
        chatOneCache.set(id, { at: Date.now(), chat: fromList })
        return fromList
      }
    }
    const inflight = chatOneInflight.get(id)
    if (inflight) return inflight
  }
  const work = (async () => {
    const one = await harnessChatOne(id)
    if (one) {
      if (chatOneCache.size > 500) chatOneCache.clear()
      chatOneCache.set(id, { at: Date.now(), chat: one })
      return one
    }
    const list = await harnessChats(fresh)
    const found = list.find((c) => c.id === id) ?? null
    if (chatOneCache.size > 500) chatOneCache.clear()
    chatOneCache.set(id, { at: Date.now(), chat: found })
    return found
  })().finally(() => {
    chatOneInflight.delete(id)
  })
  if (chatOneInflight.size < 500) chatOneInflight.set(id, work)
  return work
}

async function harnessChatOne(id: string): Promise<Chat | null> {
  const r = await agentRead<{ chat?: Chat }>(`/v1/chats/${encodeURIComponent(id)}`, 5_000)
  if (r?.chat) {
    chatsCache?.ids.add(id)
    return r.chat
  }
  return null
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new AgentLabError(`${label} timed out. Please try again.`, 504)), ms)
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}
export type AppDbTable = { name: string; count: number; columns: string[]; rows: Array<Record<string, unknown>>; error?: string }
export type AppDb = { name: string; app: string; created?: string; tables: AppDbTable[] }
/** Builder Database pane: this chat's own app databases with their tables and first rows (launcher GET /chats/<id>/appdb). */
export async function harnessAppDb(id: string): Promise<AppDb[]> {
  const r = await launcher<{ ok?: boolean; dbs?: AppDb[]; error?: string }>(`/chats/${encodeURIComponent(id)}/appdb`, undefined, 60_000)
  if (r.ok === false) throw new AgentLabError(r.error || 'Could not read the database', 502)
  return r.dbs ?? []
}
/**
 * Builder Code mode / visual edits (Builder chats only): the launcher's per-chat code endpoints. Changes come from the harness's
 * own workspace-changes snapshots; Keep is metadata; Undo/Restore reverse-apply those hunks and commit; hand edits write the
 * source as the customer's user and commit. Nothing here is used by general chats.
 */
export const BUILDER_CODE_OPS = ['keep', 'undo', 'restore-turn', 'restore-commit', 'edit', 'notes', 'theme', 'quick-edit', 'quick-restore', 'restore-step', 'heads', 'redo', 'restore-check', 'text-edit', 'restore-version'] as const
export type BuilderCodeOp = (typeof BUILDER_CODE_OPS)[number]
export async function harnessBuilderChanges(id: string, diff?: { seq: number; index: number } | { app: string; commit: string; path: string }): Promise<unknown> {
  const q = !diff ? '' : 'seq' in diff ? `/diff?seq=${diff.seq}&index=${diff.index}` : `/commit?app=${encodeURIComponent(diff.app)}&commit=${diff.commit}&path=${encodeURIComponent(diff.path)}`
  return launcher(`/chats/${encodeURIComponent(id)}/changes${q}`, undefined, 60_000)
}
/** Item 4: per-step checkpoints of recent runs (dsh-agentlab/builder-steps; launcher GET /chats/<id>/steps). */
export type BuilderStep = { app: string; commit: string; at: number; turn: number; step: number; now?: boolean; files: { path: string; added: number | null; deleted: number | null }[] }
export async function harnessBuilderSteps(id: string): Promise<BuilderStep[]> {
  const r = await launcher<{ steps?: BuilderStep[] }>(`/chats/${encodeURIComponent(id)}/steps`, undefined, 60_000)
  return r.steps ?? []
}

/** Item 6: security check per app version (launcher GET /chats/<id>/security: npm audit + gitleaks of the HEAD commit). */
export type SecurityFinding = { name: string; severity?: string | null; range?: string | null; direct?: boolean; title?: string | null; url?: string | null; fix?: boolean }
export type SecurityResult = {
  app: string; commit: string; state: 'done' | 'scanning'; at?: number; error?: string
  deps?: { counts?: Record<string, number>; items?: SecurityFinding[]; skipped?: string; error?: string }
  secrets?: { items?: { rule: string; file: string; lines: number[] }[]; error?: string }
}
export async function harnessBuilderSecurity(id: string): Promise<SecurityResult[]> {
  const r = await launcher<{ apps?: SecurityResult[] }>(`/chats/${encodeURIComponent(id)}/security`, undefined, 30_000)
  return r.apps ?? []
}

/** LC13: site form submissions per app (the preview gateway stores them in the chat's forms/<app>.jsonl; launcher GET /chats/<id>/forms). */
export type FormEntry = { id: string; t: number; page: string | null; fields: Record<string, string> }
export type FormApp = { app: string; count: number; entries: FormEntry[] }
export async function harnessBuilderForms(id: string): Promise<FormApp[]> {
  const r = await launcher<{ apps?: FormApp[] }>(`/chats/${encodeURIComponent(id)}/forms`, undefined, 20_000)
  return r.apps ?? []
}

/** Item 7: the agent's own notes about this project (dsh-agentlab/memory, scope project). */
export type ProjectNote = { id: string; text: string; at?: string | null }
/** Item 12: the screenshots of the agent's visible self-check (launcher GET /chats/<id>/selfcheck), newest first. */
export type SelfCheckShot = { path: string; name: string; at: number; bytes: number }
export async function harnessSelfCheck(id: string): Promise<SelfCheckShot[]> {
  const r = await launcher<{ shots?: SelfCheckShot[] }>(`/chats/${encodeURIComponent(id)}/selfcheck`, undefined, 15_000)
  return r.shots ?? []
}
export async function harnessProjectMemory(id: string): Promise<ProjectNote[]> {
  const r = await launcher<{ notes?: ProjectNote[] }>(`/chats/${encodeURIComponent(id)}/project-memory`, undefined, 15_000)
  return r.notes ?? []
}

export async function harnessBuilderCode(id: string, op: BuilderCodeOp, body: Record<string, unknown>): Promise<unknown> {
  return launcher(`/chats/${encodeURIComponent(id)}/${op}`, body, 300_000)
}

/**
 * Builder preview pane: the chat's registered previews, straight from the gateway registry (the pane must not depend on the agent
 * pasting a link). The same call makes the launcher create a first preview when out/<app>/ has a first version and no preview.
 */
export type BuilderPreview = { key: string; name: string; kind?: string | null; status?: string | null; updated?: string | null; version?: number | null; saved?: number | null; url?: string | null; published?: { slug?: string | null; url?: string | null; version?: number | null; at?: string | null } | null }
export type BuilderPreviews = { previews: BuilderPreview[]; pending: string[]; failed: string[]; errors: Record<string, string> }
export async function harnessBuilderPreviews(id: string): Promise<BuilderPreviews> {
  const r = await launcher<Partial<BuilderPreviews>>(`/chats/${encodeURIComponent(id)}/previews`, undefined, 30_000)
  return { previews: r.previews ?? [], pending: r.pending ?? [], failed: r.failed ?? [], errors: r.errors ?? {} }
}
/** Builder SEO screen: the seo kit's check of the app's live address (launcher POST /chats/<id>/seo). */
export type { SeoReport } from '@/lib/agent-lab/builder'
import type { SeoReport } from '@/lib/agent-lab/builder'
export async function harnessBuilderSeo(id: string, app: string): Promise<SeoReport> {
  return launcher<SeoReport>(`/chats/${encodeURIComponent(id)}/seo`, { app }, 120_000)
}
/**
 * Builder select-and-ask (Lovable item 1): queue this message's context (selected elements, the view, the preview's console errors,
 * failed requests and runtime errors) with the launcher, which resolves source locations and leaves it as a hidden platform note the
 * harness plugin adds to the agent's next step. `drop` removes it again when the message itself was not accepted.
 */
export async function harnessBuilderContext(id: string, context: Record<string, unknown> | null, drop = false): Promise<{ ok: boolean; queued?: boolean }> {
  return launcher(`/chats/${encodeURIComponent(id)}/context`, drop ? { drop: true } : { context }, 30_000)
}
/** Builder data editor: one row (update/insert/delete), matched by primary key, in one of this chat's app databases. */
export type AppDbEdit = { db: string; table: string; op: 'update' | 'insert' | 'delete'; key?: Record<string, unknown>; values?: Record<string, unknown> }
export async function harnessAppDbEdit(id: string, edit: AppDbEdit): Promise<{ ok: boolean; error?: string; row?: unknown }> {
  try {
    return await launcher(`/chats/${encodeURIComponent(id)}/appdb-edit`, edit, 60_000)
  } catch (err) {
    if (err instanceof AgentLabError && err.status === 409) return { ok: false, error: err.message }
    throw err
  }
}
/** Builder secrets: names in, names out; values are only ever sent to the launcher (it writes out/<app>/.env as the customer). */
export type SecretInfo = { name: string; protected: boolean }
export async function harnessBuilderSecrets(id: string, body: { app: string; action: 'list' | 'set' | 'delete'; name?: string; value?: string }): Promise<{ ok?: boolean; secrets?: SecretInfo[]; error?: string }> {
  return launcher(`/chats/${encodeURIComponent(id)}/secrets`, body, 120_000)
}
/** Builder export: the zip of the app's latest saved version (launcher git archive; .env never included), streamed through. */
export async function harnessBuilderExport(id: string, app: string): Promise<Response> {
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!token) throw new AgentLabError('AgentLab is not configured', 503)
  const res = await tlsFetch(`${launcherBase()}/chats/${encodeURIComponent(id)}/export?app=${encodeURIComponent(app)}`, {
    headers: { 'X-Session-API-Key': token },
    dispatcher,
    signal: AbortSignal.timeout(180_000),
  })
  if (!res.ok) {
    const d = (await res.json().catch(() => ({}))) as { error?: string }
    throw new AgentLabError(d.error || `Could not package the app (${res.status})`, res.status === 401 ? 502 : res.status)
  }
  const data = await res.arrayBuffer()
  return new Response(data, { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${app.replace(/[^A-Za-z0-9._-]/g, '')}.zip"`, 'Cache-Control': 'no-store' } })
}

export type AppVersion = { app: string; commit: string; at: number; message: string }
/** Builder History pane: the real versions, i.e. the git commits of each app folder out/<app>/ (launcher GET /chats/<id>/versions). */
export async function harnessVersions(id: string): Promise<AppVersion[]> {
  return (await launcher<{ versions?: AppVersion[] }>(`/chats/${encodeURIComponent(id)}/versions`, undefined, 30_000)).versions ?? []
}
/** True for chats that run on the harness (everything started since the switch); older chats stay read-only history. */
export async function isHarnessChat(id: string): Promise<boolean> {
  if (chatsCache?.ids.has(id)) return true
  if (await harnessChatById(id)) return true
  return false
}

type Client = { ctx: Context; remote: any; sessionId: string; token: string }
const clients = new Map<string, Promise<Client>>()
/** GB-210: the host connections are bounded: at most CLIENTS_MAX, and one unused for CLIENT_IDLE_MS is closed (its
 *  context disposed, which closes its socket). Map order = least recently used first. A later harness() reconnects. */
const CLIENTS_MAX = 48
const CLIENT_IDLE_MS = 20 * 60_000
const clientUsed = new Map<string, number>()
function touchClient(id: string) {
  clientUsed.delete(id)
  clientUsed.set(id, Date.now())
  const now = Date.now()
  for (const [k, at] of clientUsed) {
    if (k === id) continue
    if (clientUsed.size <= CLIENTS_MAX && now - at < CLIENT_IDLE_MS) break
    clientUsed.delete(k)
    const p = clients.get(k)
    clients.delete(k)
    if (p) void p.then((c) => c.ctx.fiber.dispose()).catch(() => {})
  }
}

/**
 * Connect a stock client to the chat's host with `interactions=answer`; it answers forwarded requests for THIS chat's Session
 * only (lib/server/agent-lab-questions.ts). Every chat answers `approval/request` (the action guard's Approve / Reject card,
 * Dec 8 2026) and, since Dec 16 2026, every chat (Agent and Builder) also answers question / plan-review requests: the
 * card is held here and pushed on the chat's live stream, so an Agent chat no longer burns the stock 120 s time-out.
 * `_builder` is kept for callers; it no longer gates questions.
 */
async function connect(e: Ensure, _builder = false, onDead?: () => void): Promise<Client> {
  const interactions = 'answer'
  const r = await tlsFetch(new URL(`connect?token=${encodeURIComponent(e.token)}&interactions=${interactions}`, e.url), {
    redirect: 'manual',
    dispatcher,
    signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS),
  })
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0]
  if (r.status !== 302 || !cookie) throw new AgentLabError(`AgentLab chat host refused the connection (${r.status})`, 502)
  const ctx = new Context()
  let disposed = false
  const kill = () => {
    if (disposed) return
    disposed = true
    onDead?.()
    // Dispose the Cordis context so installConnection never retries forever with a stale host cookie after a restart.
    void ctx.fiber.dispose().catch(() => {})
  }
  installConnection(ctx, {
    interactions,
    transport: {
      streamBaseUrl: e.url,
      fetch: ((input: string, init: RequestInit) =>
        tlsFetch(new URL(input, e.url), { ...(init as any), headers: { ...Object.fromEntries(new Headers(init.headers)), cookie }, dispatcher })) as any,
      createWebSocket: (url: string) => {
        const chatId = e.sessionId.slice('session-'.length)
        if (disposed) throw new Error(`chat host context for ${chatId} already disposed`)
        const ws = new WebSocket(url, { headers: { cookie }, ca: CA, handshakeTimeout: WS_HANDSHAKE_MS })
        // The stock client never notices a host that went quiet without closing; this drops such a socket (see the module).
        watchSocketLiveness(ws, `chat host socket for ${chatId}`)
        ws.on('close', (code: number) => {
          console.info(`[agent-lab harness] chat host socket for ${chatId} closed (${code})`)
          kill()
        })
        return ws as any
      },
    },
  } as any)
  await ctx.plugin(TypertRegistry)
  await ctx.plugin(Gateway as any)
  await (ctx as any).remote.$mount(SessionRemote)
  // The host's own file API (list / stat / readBytes): every file read of a chat runs inside its host, as the customer's user.
  await (ctx as any).remote.$mount(FilesRemote)
  {
    const chatId = e.sessionId.slice('session-'.length)
    // The forwarded-event dispatcher resolves the request's Session through the client `agent` context (the stock web
    // client's session controller registers the same key). Only this chat's Session resolves; any other falls through.
    ;(ctx as any).typert.contexts.registerClient('agent', {
      identity: (candidate: unknown) => (candidate === ctx ? e.sessionId : undefined),
      resolve: (sessionId: string) => (sessionId === e.sessionId ? ctx : undefined),
    })
    ;(ctx as any).remote.$on('approval/request', (request: any) => holdApproval(chatId, request))
    // Dec 16 2026 (P1-3): questions are held for every chat, not only Builder (the Agent chat renders the same inline card).
    ;(ctx as any).remote.$on('user-questions/request', (request: any) => holdQuestion(chatId, request))
  }
  return { ctx, remote: (ctx as any).remote, sessionId: e.sessionId, token: e.token }
}

/** Start the chat's host if needed (launcher) and return a connected stock client; `fresh` = the chat is brand new. */
export async function harness(id: string, opts: { agentId?: string; main?: boolean; profile?: string; customer?: string; reuseWarm?: boolean } = {}): Promise<Client & { fresh: boolean }> {
  if (opts.reuseWarm && !opts.profile) {
    const warm = clients.get(id) ? await clients.get(id)!.catch(() => null) : null
    if (warm) {
      touchClient(id)
      return { ...warm, fresh: false }
    }
  }
  // Builder-home pilot (Dec 7 2026): a FRESH Builder chat binds to the paired builder customer 'tony-builder'
  // (broker.json pairedCustomer: tony-builder -> tony), so the Builder runs in its own home with its own profile
  // and memory, sharing the business Brain. The launcher ignores `customer` for a chat already in its registry,
  // so existing builder chats stay bound to the tony home forever; only fresh builder chats land in the new home.
  const { reuseWarm: _rw, ...ensureOpts } = opts
  const e = await launcher<Ensure>(`/chats/${id}/ensure`, ensureOpts.profile === 'builder' && !ensureOpts.customer ? { ...ensureOpts, customer: 'tony-builder' } : ensureOpts)
  chatsCache?.ids.add(id)
  let c = clients.get(id) ? await clients.get(id)!.catch(() => null) : null
  if (!c || c.token !== e.token) {
    if (c) void c.ctx.fiber.dispose()
    let p!: Promise<Client>
    const evict = () => {
      if (clients.get(id) === p) {
        clients.delete(id)
        clientUsed.delete(id)
      }
    }
    p = connect(e, opts.profile === 'builder', evict)
    clients.set(id, p)
    p.catch(evict)
    c = await p
  }
  touchClient(id)
  return { ...c, fresh: e.fresh }
}

function ok<T>(r: { ok: boolean; value?: T; error?: { message?: string } }, what: string): T {
  if (!r.ok) throw new AgentLabError(`${what} failed: ${r.error?.message ?? 'harness error'}`, 502)
  return r.value as T
}

/** Image types the stock prompt accepts as picture parts (the host stores them with its attachment service). */
const PROMPT_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const PROMPT_IMAGE_MAX_BYTES = 10 * 2 ** 20
const PROMPT_IMAGE_MAX = 8
export type PromptImage = { type: 'image'; mediaType: string; data: string; name?: string }

/** Native attachments: attached pictures also go into the prompt as stock image parts, so the model sees them directly. */
export async function promptImages(files: File[]): Promise<PromptImage[]> {
  const out: PromptImage[] = []
  for (const f of files) {
    if (out.length >= PROMPT_IMAGE_MAX) break
    if (!PROMPT_IMAGE_TYPES.has(f.type) || f.size > PROMPT_IMAGE_MAX_BYTES) continue
    out.push({ type: 'image', mediaType: f.type, data: Buffer.from(await f.arrayBuffer()).toString('base64'), name: f.name })
  }
  return out
}

/**
 * Send one customer message (requestId makes a retried send land once). Creates the Session on the chat's first message.
 * While the launcher's structured state says the turn is working, the message is sent as a stock `steer`: it joins the running
 * turn at its next step and ends a `job_output` wait, so "stop" or a change of plan reaches the agent mid-work. A message to an
 * idle chat is a normal `queue` prompt that starts the next turn. No message text is looked at.
 */
export async function harnessPrompt(id: string, text: string, opts: { agentId?: string; main?: boolean; profile?: string; timezone?: string; requestId?: string; images?: PromptImage[]; plan?: boolean; later?: boolean; knownTurn?: string | null; reuseWarm?: boolean; client?: Client & { fresh: boolean } } = {}) {
  const sendWith = async (c: Client & { fresh: boolean }) => {
    if (c.fresh) ok(await withTimeout(c.remote.session.create({ cwd: HOST_JOBS + id, sessionId: c.sessionId }), 20_000, 'Starting the chat'), 'Starting the chat')
    const working = c.fresh ? false : (opts.knownTurn !== undefined ? opts.knownTurn === 'working' : (await harnessChatOne(id))?.turn === 'working')
    if (opts.plan && !working) {
      // Builder "plan first": the stock plan mode (dsh-plan-mode `/plan <message>`), run as the stock commands RPC exactly as
      // the web composer runs it. The agent plans, then exit_plan_mode asks for approval through the Builder's plan card.
      const r: any = await withTimeout(
        (c.ctx as any).connection.rpc.call('/api', 'commands/execute', {
          args: { agentId: c.sessionId, line: `/plan ${text.replaceAll('/workspace/jobs/', HOST_JOBS)}`, submittedAttachments: [] },
        }),
        30_000,
        'Starting the plan',
      )
      ok(r, 'Starting the plan')
      if (r.value?.result?.kind && r.value.result.kind !== 'success') throw new AgentLabError(`Starting the plan failed: ${r.value.result.text ?? r.value.result.kind}`, 502)
      return
    }
    ok(await withTimeout(c.remote.session.prompt({
      requestId: opts.requestId ?? crypto.randomUUID(),
      sessionId: c.sessionId,
      // later (Builder item 8): the customer chose "after this run": a stock next-turn queue item they can still edit or remove.
      mode: working && !opts.later ? 'steer' : 'queue',
      content: [{ type: 'text', text: text.replaceAll('/workspace/jobs/', HOST_JOBS) }, ...(opts.images ?? [])],
      ...(opts.timezone ? { clientTimeZone: opts.timezone } : {}),
    }), 30_000, 'Sending the message'), 'Sending the message')
  }
  const usedWarm = Boolean(opts.reuseWarm && !opts.client && clients.has(id))
  const c = opts.client ?? await harness(id, { agentId: opts.agentId, main: opts.main, profile: opts.profile, reuseWarm: opts.reuseWarm })
  try {
    await sendWith(c)
  } catch (err) {
    if (!usedWarm) throw err
    clients.delete(id)
    clientUsed.delete(id)
    const freshClient = await harness(id, { agentId: opts.agentId, main: opts.main, profile: opts.profile, reuseWarm: false })
    await sendWith(freshClient)
  }
  wakeChatLive(id)
}

/**
 * Builder item 8: edit, remove or send-now one of the customer's messages still waiting in the agent's inbox (stock
 * session/updateQueue). The page knows its message by the request id it sent; the stock queue state carries it as rpcId.
 * Throws 409 when the message already reached the agent.
 */
export type QueueAction = { kind: 'edit'; text: string } | { kind: 'remove' } | { kind: 'steer' }
export async function harnessQueueUpdate(id: string, requestId: string, action: QueueAction): Promise<void> {
  const c = await harness(id)
  const st = await c.remote.session.state({ sessionId: c.sessionId })
  const item = st.ok ? (st.value.queue ?? []).find((q: { rpcId?: string }) => q.rpcId === requestId) : undefined
  if (!item) throw new AgentLabError('This message already reached the agent.', 409)
  const r = await c.remote.session.updateQueue({
    sessionId: c.sessionId,
    itemId: item.id,
    action: action.kind === 'edit' ? { kind: 'edit', content: [{ type: 'text', text: action.text.replaceAll('/workspace/jobs/', HOST_JOBS) }] } : { kind: action.kind },
  })
  if (!r.ok) {
    const code = (r.error as { code?: string } | undefined)?.code
    if (code === 'session/queue-item-not-found') throw new AgentLabError('This message already reached the agent.', 409)
    if (code === 'session/steer-unavailable') throw new AgentLabError('The agent finished this run; the message starts the next one.', 409)
    throw new AgentLabError(`Changing the message failed: ${r.error?.message ?? 'harness error'}`, 502)
  }
}

export async function harnessCancel(id: string) {
  const c = await harness(id)
  ok(await c.remote.session.cancel({ sessionId: c.sessionId }), 'Stopping')
}

/** Paths the host prints are host paths; the page's file links know the job-folder form. */
export const toPagePaths = (s: string) => s.replaceAll(HOST_JOBS, '/workspace/jobs/')

type WireEvent = { type: string; seq: number; time: number; data: any }
const textOf = (content: any[]) => (Array.isArray(content) ? content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n').trim() : '')

/** Status for the page from a stock turn-end reason kind (completed -> finished, aborted -> stopped, anything else -> paused). */
export function reasonStatus(kind: string | null | undefined): string {
  // An unfinished turn is "paused", never "error": provider faults are ours and are not shown to the customer (John, Dec 4).
  return kind === 'completed' || kind === 'max-tokens' ? 'finished' : kind === 'aborted' ? 'stopped' : kind === 'working' ? 'running' : kind ? 'paused' : 'idle'
}
export function turnEndStatus(e: WireEvent): string {
  return reasonStatus(String(e.data?.reason?.kind ?? 'error'))
}

/** A limit AgentLab itself imposes on this customer, from the launcher: our operator pause, or the customer's own AI budget. */
export type OurLimit = 'paused' | 'budget' | null | undefined

/** The launcher's view of one chat (cached list), including any limit we impose on its customer. */
export async function harnessChat(id: string): Promise<Chat | undefined> {
  return (await harnessChatById(id)) ?? undefined
}

/**
 * L2 end notes (John, Dec 4 2026). Provider and model faults (rate limits, 5xx, timeouts, upstream quota, stream drops) are
 * ours to absorb: the harness retries them itself with backoff (stock dsh-llm-retry, Ember row `retryPolicy`), and the
 * customer never sees them. Only limits WE impose surface, in plain words: our pause, or the customer's own AI budget.
 * Any other unfinished turn gets one neutral line with no error wording, so the customer knows to continue.
 * Never parses message text; the limit comes from the launcher's structured state.
 */
export function turnEndNote(reason: any, limit?: OurLimit): string | null {
  const kind = String(reason?.kind ?? '')
  if (kind === 'completed' || kind === 'aborted' || kind === 'forked' || kind === 'max-tokens') return null
  if (limit === 'budget') return "This workspace has used its AI budget for now, so the work paused here. The account owner can raise the budget, and then a message here picks it up again."
  if (limit === 'paused') return 'AgentLab is paused for maintenance, so the work paused here. Once it is back, a message here picks it up again.'
  return 'The work paused before it was finished. Send a message here and it will pick up where it left off.'
}

const MEDIA_KINDS: Record<string, string> = {
  mp4: 'video', m4v: 'video', mov: 'video', webm: 'video', png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image',
  mp3: 'audio', wav: 'audio', m4a: 'audio',
}
/** Picture / video / audio / other, from the file name's extension (a plain lookup, never the reply text). */
export function mediaKind(name: string): 'video' | 'image' | 'audio' | 'other' {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  return (MEDIA_KINDS[ext] as any) ?? 'other'
}

/**
 * A customer's own message (Dec 5 2026): the harness records who sent each message in `source.kind`; only "user" is the customer.
 * Platform messages carry their own kind (the finish check "agentlab-donecheck", the restart note "agentlab-resume") and are
 * never shown as the customer's bubble. Before Dec 5 the launcher sent its restart note as an ordinary prompt (kind "user"); that
 * note is recognised by its structured request id, resume-<session id>-<interrupted-at ms>. A customer message the launcher
 * re-delivered keeps a further "-m<i>" and is still shown. Never reads the message text.
 */
const LEGACY_RESUME_ID = /^resume-session-[0-9a-f-]{36}-\d+$/
export function isCustomerMessage(source: any): boolean {
  if (source?.kind !== 'user') return false
  return !(typeof source.rpcId === 'string' && LEGACY_RESUME_ID.test(source.rpcId))
}

/** First meaningful line of a failed tool result (redacted), or a plain fallback when the tool returned no text. */
function toolErrorLine(message: any): string {
  const raw = textOf(message?.content ?? []) || (typeof message?.content === 'string' ? message.content : '')
  const line = String(raw).split('\n').map((l) => l.trim()).find(Boolean) ?? ''
  return line ? `Error: ${redactSecrets(line).slice(0, 240)}` : 'Error: the tool failed without a message'
}

/** Durable Session events -> the page's chat items (customer messages, agent replies, tool steps, failed turns). */
export function harnessItems(events: WireEvent[], limit?: OurLimit, rejectedSeqs?: ReadonlySet<number>): Array<Record<string, any>> {
  const out: Array<Record<string, any>> = []
  // LC11 (Dec 5 2026): a reply the platform's finish check sent back before completion was never the delivered answer: the
  // check's own `verify` records (BUILDER_RECORD, kind 'verify') list those reply seqs, and they are never shown.
  const rejected = rejectedSeqs ?? rejectedReplySeqs(events)
  for (const e of events) {
    const ts = new Date(e.time).toISOString()
    const id = `h-${e.seq}`
    if (e.type === 'user/message' && isCustomerMessage(e.data?.source)) {
      const text = textOf(e.data.content)
      // The internal per-agent identity block is never the customer's words: strip it before the bubble is rendered.
      const shown = text ? formatUserAttachmentText(toPagePaths(stripAgentIdentity(text))) : ''
      if (shown) {
        const attachments = sentAttachmentLinks(toPagePaths(text))
        out.push({ id, ts, type: 'message', role: 'user', text: shown, ...(attachments.length ? { attachments } : {}) })
      }
    } else if (e.type === 'assistant/message') {
      const blocks = e.data?.message?.content ?? []
      const text = textOf(blocks)
      const calls = blocks.filter((b: any) => b?.type === 'tool-call')
      // final = an answer with no tool call: the agent's ready-for-completion signal (the Builder holds it until the platform completes the job)
      if (text && !rejected.has(e.seq)) out.push({ id, ts, type: 'message', role: 'agent', text: toPagePaths(text), ...(calls.length ? {} : { final: true }) })
      calls.forEach((b: any, i: number) => {
        let args: any = {}
        try { args = typeof b.arguments === 'string' ? JSON.parse(b.arguments || '{}') : (b.arguments ?? {}) } catch { args = {} }
        // The step half of the call (lib/agent-lab/progress): the page's one status line, plan and step count read it.
        // The log's tool/result for the same call id closes it (the tool/result branch below).
        const step = stepFromHarnessTool(b.name, args, String(b.id ?? `${id}-t${i}`), plainLabelOr)
        out.push({ id: `${id}-t${i}`, ts, type: 'action', tool: b.name, title: args.description ?? b.name, text: toPagePaths(String(args.command ?? b.arguments ?? '')), step })
      })
    } else if (e.type === 'tool/result') {
      // A call's end state, carried on a row-less item: the call's own item (above) holds the label and the page
      // merges the two by callId (coalesceSteps in lib/agent-lab/progress). The result body never leaves the server.
      const callId = String(e.data?.message?.toolCallId ?? '')
      // GB-199: a FAILED call used to come through as an empty row, so a tool error (REQUEST_TIMEOUT, a refused login) was
      // invisible in the transcript. A failure now carries its first error line (secrets redacted, 240 chars) as the
      // Admin-only detail; successful results still never leave the server, and customers never render these rows.
      const failed = !!e.data?.message?.isError
      const why = failed ? toolErrorLine(e.data?.message) : ''
      if (callId) out.push({ id, ts, type: 'observation', text: why, step: { callId, state: failed ? 'failed' : 'done', ...(why ? { detail: why } : {}) } })
    } else if (e.type === 'deliverables/presented') {
      // The agent's own `present` call: the files it declared as final, shown as cards (with a picture or player) in the thread.
      const files = (Array.isArray(e.data?.files) ? e.data.files : []).flatMap((f: any) => {
        const page = toPagePaths(String(f?.path ?? ''))
        const url = fileLink(page)
        if (!url) return []
        const name = page.split('/').pop() ?? 'file'
        return [{ name, title: friendlyFileTitle(page), description: typeof f.description === 'string' ? f.description : '', url, downloadUrl: fileLink(page, true) ?? url, kind: mediaKind(name) }]
      })
      if (files.length) out.push({ id, ts, type: 'files', text: '', files })
    } else if (e.type === 'turn/end') {
      const note = turnEndNote(e.data?.reason, limit)
      if (note) out.push({ id, ts, type: 'message', role: 'agent', systemNote: true, text: note })
    }
  }
  return out
}

/** One customer attachment into the chat's inputs/ folder, written by the launcher as the customer's own user (the chat folder is private to it). */
export async function harnessUploadFile(id: string, storedName: string, file: File): Promise<void> {
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!token) throw new AgentLabError('AgentLab is not configured', 503)
  const res = await tlsFetch(`${launcherBase()}/chats/${id}/upload?name=${encodeURIComponent(storedName)}`, {
    method: 'POST',
    headers: { 'X-Session-API-Key': token, 'Content-Type': 'application/octet-stream', 'Content-Length': String(file.size) },
    body: file.stream() as any,
    duplex: 'half',
    dispatcher,
    signal: AbortSignal.timeout(300_000),
  } as any)
  if (!res.ok) throw new AgentLabError(`Upload failed for ${storedName.replace(/^[^-]*-/, '')} (${res.status})`, res.status === 413 ? 413 : 502)
}

/** The agent's checklist: the stock `todo_write` list (latest `todo/write` event), shaped for the page's checklist. */
export async function harnessTodos(id: string) {
  // Read from the session log (Rust read service) without starting the chat's host; the host answers when it is unavailable.
  const fromLog = (await sessionLog(id, ['todo/write']))?.events
  if (!fromLog) throw new AgentLabError('The checklist is temporarily unavailable.', 503)
  const last = [...fromLog].reverse().find((e) => e.type === 'todo/write')
  const todos: Array<{ content?: string; status?: string }> = Array.isArray(last?.data?.todos) ? last!.data.todos : []
  return {
    goal: '', phase: '', criteria: [],
    milestones: todos.map((t, i) => ({ id: `todo-${i + 1}`, text: String(t.content ?? ''), status: t.status === 'completed' ? 'done' : t.status === 'in_progress' ? 'active' : 'todo', criteria: [] as string[] })),
  }
}

/** The page form of a job-folder path ('/workspace/jobs/<id>/…') -> this chat's host form, only when it is inside the chat's own folder. */
function hostPathOf(id: string, pagePath: string): { abs: string; within: string } | null {
  const prefix = `/workspace/jobs/${id}/`
  if (!pagePath.startsWith(prefix) || pagePath.split('/').some((s) => s === '..' || s === '.')) return null
  return { abs: HOST_JOBS + pagePath.slice('/workspace/jobs/'.length), within: HOST_JOBS + id + '/' }
}

/**
 * The customer's files for one chat, from the harness itself: what the agent presented (`deliverables/presented`) first,
 * then every file in the deliverable folders (host `workspaceFiles.list`). Paths are the page form, ready for a file link.
 */
export async function harnessFiles(id: string): Promise<Array<{ path: string; name: string; size: number; modifiedAt: string; description?: string }>> {
  // The presented-files events come from the session log (Rust read service) while the host lists the folder, in parallel.
  const [c, fromLog] = await Promise.all([harness(id), sessionLog(id, ['deliverables/presented'])])
  if (!fromLog) throw new AgentLabError('Files are temporarily unavailable.', 503)
  const listed = await listChatFiles(c.remote, c.sessionId)
  const events: WireEvent[] = fromLog.events
  const lastTime = fromLog.last?.time
  const dir = HOST_JOBS + id + '/'
  const bySize = new Map(listed.map((f) => [dir + f.path, f.size]))
  const out = new Map<string, { path: string; name: string; size: number; modifiedAt: string; description?: string }>()
  for (const e of [...events].reverse()) {
    if (e.type !== 'deliverables/presented') continue
    for (const f of Array.isArray(e.data?.files) ? e.data.files : []) {
      const abs = String(f?.path ?? '')
      if (!abs.startsWith(dir) || out.has(abs)) continue
      let size = bySize.get(abs)
      if (size === undefined) {
        // Presented from outside the deliverable folders: keep it only if the host still has it.
        const st = await c.remote.workspaceFiles.stat(c.sessionId, abs).catch(() => null)
        if (!st?.ok) continue
        size = st.value.bytes ?? 0
      }
      const rel = abs.slice(dir.length).replace(/^\/+/, '') || (abs.split('/').pop() ?? 'file')
      out.set(abs, { path: toPagePaths(abs), name: rel, size: size ?? 0, modifiedAt: new Date(e.time).toISOString(), description: typeof f.description === 'string' ? f.description : undefined })
    }
  }
  const when = lastTime !== undefined ? new Date(lastTime).toISOString() : new Date().toISOString()
  for (const f of listed) {
    const abs = dir + f.path
    if (!out.has(abs)) out.set(abs, { path: toPagePaths(abs), name: f.path || f.name, size: f.size, modifiedAt: when })
  }
  return [...out.values()]
}

/** One file (or one Range of it) of a harness chat, streamed from its host. `pagePath` is the job-folder path from a file link. */
export async function harnessFileStream(id: string, pagePath: string, opts: { range?: string | null; ifNoneMatch?: string | null; signal?: AbortSignal } = {}) {
  const p = hostPathOf(id, pagePath)
  if (!p) throw new HostFileError('File not found', 404)
  const c = await harness(id)
  return streamChatFile(c.remote, c.sessionId, p.abs, { ...opts, within: p.within })
}

/** A small file whole (text that must pass the secret filter first). */
export async function harnessFileBytes(id: string, pagePath: string, signal?: AbortSignal): Promise<Uint8Array> {
  const p = hostPathOf(id, pagePath)
  if (!p) throw new HostFileError('File not found', 404)
  const c = await harness(id)
  return readChatFileBytes(c.remote, c.sessionId, p.abs, undefined, signal, p.within)
}

/** Default page window for chat history (~15-25 visible bubbles / ~100 KB instead of 4,000 events / 1.9 MB). */
/** Initial load shows only the last 6 visible bubbles; each scroll-up loads a small batch of 8 older bubbles. */
export const INITIAL_HISTORY_LIMIT = 18
export const HISTORY_PAGE_LIMIT = 24
export const INITIAL_VISIBLE_BUBBLES = 6
export const SCROLL_VISIBLE_BUBBLES = 8
const HISTORY_PAGE_MAX_BYTES = 512 * 1024

/** Paginated history plus status, for the conversation route. Pass `beforeSeq` to load older messages on scroll-up. */
export async function harnessHistory(id: string, opts: { limit?: number; beforeSeq?: number; chat?: Chat | null } = {}) {
  // Dec 6 2026: the events the page shows, straight from the session log (Rust read service): no host start, no host
  // socket, no multi-MB page transfer. Never block initial page load on a host socket handshake.
  const defaultLim = opts.beforeSeq ? HISTORY_PAGE_LIMIT : INITIAL_HISTORY_LIMIT
  const limit = opts.limit && opts.limit > 0 ? Math.min(Math.floor(opts.limit), 1000) : defaultLim
  const beforeSeq = opts.beforeSeq && opts.beforeSeq > 0 ? Math.floor(opts.beforeSeq) : undefined
  let [log, chat] = await Promise.all([
    sessionLog(id, HISTORY_TYPES, { customerOnly: true, stripStream: true, limit, beforeSeq, maxBytes: HISTORY_PAGE_MAX_BYTES }),
    opts.chat !== undefined ? Promise.resolve(opts.chat ?? undefined) : harnessChat(id),
  ])
  if (log) {
    let events = log.events
    let mappedItems = harnessItems(events, chat?.limit as OurLimit)
    const isVisibleBubble = (i: Record<string, any>) => i.type === 'message' || i.type === 'files' || i.type === 'error'
    const targetBubbles = beforeSeq ? SCROLL_VISIBLE_BUBBLES : INITIAL_VISIBLE_BUBBLES
    // If the fetched raw window had mostly tool/result events and fewer than targetBubbles visible bubbles,
    // step back up to 2 small windows so the user gets a consistent bubble batch (6 on first open, 8 on scroll-up).
    if (mappedItems.filter(isVisibleBubble).length < targetBubbles && log.hasMore && typeof log.firstSeq === 'number') {
      let cursor: number | undefined = log.firstSeq
      for (let hop = 0; hop < 2 && mappedItems.filter(isVisibleBubble).length < targetBubbles && log?.hasMore && cursor; hop++) {
        const olderLog = await sessionLog(id, HISTORY_TYPES, { customerOnly: true, stripStream: true, limit: HISTORY_PAGE_LIMIT, beforeSeq: cursor, maxBytes: HISTORY_PAGE_MAX_BYTES })
        if (!olderLog) break
        events = [...olderLog.events, ...events]
        mappedItems = harnessItems(events, chat?.limit as OurLimit)
        log = { ...log, hasMore: olderLog.hasMore, firstSeq: olderLog.firstSeq }
        cursor = typeof olderLog.firstSeq === 'number' && olderLog.firstSeq < cursor ? olderLog.firstSeq : undefined
      }
    }
    // Count visible bubbles (not raw events): trim to the newest targetBubbles in this window (6 on first open, 8 on scroll-up)
    // and set effectiveFirstSeq right at the first kept item so the next scroll-up continues seamlessly with zero gaps.
    let effectiveHasMore = Boolean(log.hasMore)
    let effectiveFirstSeq: number | null = typeof log.firstSeq === 'number' ? log.firstSeq : null
    if (mappedItems.length > 0) {
      let bubbleCount = 0
      let cutIdx = 0
      for (let i = mappedItems.length - 1; i >= 0; i--) {
        if (isVisibleBubble(mappedItems[i])) {
          bubbleCount++
          if (bubbleCount >= targetBubbles) {
            cutIdx = i
            break
          }
        }
      }
      if (cutIdx > 0) {
        mappedItems = mappedItems.slice(cutIdx)
        effectiveHasMore = true
        const firstId = String(mappedItems[0]?.id ?? '')
        if (firstId.startsWith('h-')) {
          const parsedSeq = Number(firstId.slice(2).split('-')[0])
          if (Number.isFinite(parsedSeq) && parsedSeq > 0) effectiveFirstSeq = parsedSeq
        }
      }
    }
    const state: any = null
    const lastEnd = [...events].reverse().find((e) => e.type === 'turn/end')
    let status = state?.ok
      ? state.value.running
        ? 'running'
        : lastEnd
          ? turnEndStatus(lastEnd)
          : 'idle'
      : log.open
        ? 'running'
        : lastEnd
          ? turnEndStatus(lastEnd)
          : 'idle'
    if (status !== 'running' && (await frontDeskBackgroundActive(id))) status = 'running'
    const title = [...events].reverse().find((e) => e.type === 'session/title')?.data?.title
    return {
      status,
      title: typeof title === 'string' ? cleanThreadTitle(title) : (title as string | undefined),
      items: mappedItems,
      lastTs: log.last ? new Date(log.last.time).toISOString() : null,
      queued: queuedOf(state),
      hasMore: effectiveHasMore,
      firstSeq: effectiveFirstSeq,
    }
  }
  // GB-210: no whole-Session fallback. Pulling every event over the host socket into this process (multi-MB JSON, several
  // streams at once) is what ran the web server out of heap whenever the read service restarted. A short 503 instead;
  // the page retries.
  throw new AgentLabError('This chat is temporarily unavailable. Try again, or open another chat.', 503)
}

/** The Session event types the history needs: what harnessItems shows, the title, the finish check's records (LC11), and tool/result — the step end states the live progress line closes on. */
export const HISTORY_TYPES = ['user/message', 'assistant/message', 'deliverables/presented', 'turn/end', 'session/title', 'plugin:agentlab/builder', 'tool/result']

/** True while a front-desk background worker is still running after the acknowledgement turn ended. */
export async function frontDeskBackgroundActive(id: string): Promise<boolean> {
  try {
    const log = await sessionLog(id, ['plugin:agentlab/frontdesk', 'subagent/catalog', 'user/message'], { limit: 120 })
    if (!log?.events?.length) return false
    const nameToChild = new Map<string, string>()
    const started = new Set<string>()
    const pendingNames = new Set<string>()
    const done = new Set<string>()
    for (const e of log.events) {
      const d = e?.data ?? {}
      if (e?.type === 'subagent/catalog') {
        const name = typeof d.name === 'string' ? d.name : ''
        const child = typeof d.childId === 'string' ? d.childId : ''
        if (name && child) {
          nameToChild.set(name, child)
          if (pendingNames.has(name)) started.add(child)
        }
        continue
      }
      if (e?.type === 'plugin:agentlab/frontdesk' && d.kind === 'frontdesk-worker-spawned') {
        const name = typeof d.worker === 'string' ? d.worker : ''
        if (!name) continue
        const child = nameToChild.get(name)
        if (child) started.add(child)
        else pendingNames.add(name)
        continue
      }
      if (e?.type === 'user/message') {
        const src = d.source ?? d.message?.source ?? {}
        const kind = src?.kind
        const sender = typeof src?.senderSessionId === 'string' ? src.senderSessionId : ''
        if ((kind === 'agent-message' || kind === 'subagent-settled') && sender) done.add(sender)
      }
    }
    for (const child of started) {
      if (!done.has(child)) return true
    }
    // Spawn recorded before its catalog entry, and the catalog never arrived: still treat an unmatched spawn as working
    // only when no later worker result exists at all.
    if (pendingNames.size > 0 && done.size === 0) return true
    return false
  } catch {
    return false
  }
}


/** Item 8: the customer's "after this run" messages still waiting (stock queue state; the request id the page sent is the rpcId). */
function queuedOf(state: any): Array<{ id: string; text: string }> {
  return state?.ok
    ? (state.value.queue ?? []).filter((q: { placement?: string; rpcId?: string }) => q.placement === 'queued' && typeof q.rpcId === 'string' && q.rpcId.startsWith('local-'))
      .map((q: { rpcId?: string; content?: unknown[] }) => ({ id: q.rpcId as string, text: toPagePaths(textOf(q.content as any[])) }))
    : []
}

/** Builder push channel: the launcher's Builder events, appended to the chat Session by the dsh-agentlab/builder-events plugin. */
export const BUILDER_RECORD = 'plugin:agentlab/builder'

/** LC11: the reply seqs the finish check sent back (from its `verify` records in these events). */
export function rejectedReplySeqs(events: readonly WireEvent[]): Set<number> {
  const out = new Set<number>()
  for (const e of events) {
    if (e.type !== BUILDER_RECORD || e.data?.kind !== 'verify' || !Array.isArray(e.data?.rejected)) continue
    for (const s of e.data.rejected) if (Number.isInteger(s)) out.add(s)
  }
  return out
}

/**
 * Live typing only (Dec 6 2026): the host's `assistant-stream` text deltas, without the opening snapshot (maxMessages 1: a few KB
 * instead of the whole Session). Durable events come from the Rust live feed; the host connection is kept just for the reply
 * the model is writing right now.
 */
export type DraftFrameMeta = { attemptId: string | null; revision: number | null; phase: string; outcome?: unknown }

export async function harnessDrafts(
  id: string,
  signal: AbortSignal,
  onText: (t: string, meta?: DraftFrameMeta) => void,
  onReasoning?: (t: string, meta?: DraftFrameMeta) => void,
) {
  const c = await harness(id, { reuseWarm: true })
  const stream = c.remote.session.follow({ address: { kind: 'session', sessionId: c.sessionId }, assistantStream: true, activate: true, maxMessages: 1 }, signal)
  let draft = ''
  let reasoning = ''
  for await (const f of stream) {
    if (signal.aborted) break
    if (f.type !== 'assistant-stream') continue
    const fr = f.frame
    const meta: DraftFrameMeta = { attemptId: fr.attemptId ?? null, revision: fr.revision ?? null, phase: fr.type, ...(fr.type === 'end' ? { outcome: fr.outcome ?? null } : {}) }
    if (fr.type === 'start' || fr.type === 'end') {
      draft = ''
      reasoning = ''
      onText('', meta)
      if (onReasoning) onReasoning('', meta)
      continue
    }
    if (fr.type === 'chunk' && fr.chunk?.type === 'text-delta') {
      draft += String(fr.chunk.text ?? '')
      onText(toPagePaths(draft), meta)
      continue
    }
    if (
      fr.type === 'chunk' &&
      (fr.chunk?.type === 'reasoning-delta' ||
        fr.chunk?.type === 'reasoning-summary-delta' ||
        fr.chunk?.type === 'reasoning_summary_text.delta' ||
        fr.chunk?.type === 'thinking-delta' ||
        fr.chunk?.type === 'reasoning')
    ) {
      const piece = String(fr.chunk.text ?? fr.chunk.delta ?? fr.chunk.summary ?? '')
      if (piece) {
        reasoning += piece
        if (onReasoning) onReasoning(toPagePaths(reasoning), meta)
      }
    }
  }
}

// ---- Your-agent page: agent profile (PROFILE.md), curated memory (memory/) and profile proposals ----
// Launcher soul routes (slices 3 + 5): the customer is resolved by the launcher from the chat's registry entry;
// there is no customer parameter anywhere. Writes land in the chat's home as the customer's own user, with a
// timestamped backup per write on the launcher side.

export type SoulFile = { customer: string; file: string; content: string; size: number; updatedAt: string }
export type SoulFileMeta = { name: string; size: number; updatedAt: string }
export type SoulMemoryIndex = {
  customer: string
  core: { content: string; size: number; updatedAt: string } | null
  people: SoulFileMeta[]
  topics: SoulFileMeta[]
  log: SoulFileMeta[]
}
export type SoulProposal = {
  id: string
  at: string
  section: string
  proposed_text: string
  reason: string
  status: 'pending' | 'approved' | 'dismissed' | string
  decidedAt?: string
  appliedText?: string
  edited?: boolean
}

export async function harnessSoulProfile(id: string): Promise<SoulFile> {
  return launcherMethod<SoulFile>('GET', `/chats/${encodeURIComponent(id)}/profile`, undefined, 30_000)
}
export async function harnessSoulProfileSave(id: string, content: string): Promise<{ ok: boolean; size: number; updatedAt: string; backup: string | null }> {
  return launcherMethod('PUT', `/chats/${encodeURIComponent(id)}/profile`, { content }, 30_000)
}
export async function harnessSoulMemoryIndex(id: string): Promise<SoulMemoryIndex> {
  return launcherMethod<SoulMemoryIndex>('GET', `/chats/${encodeURIComponent(id)}/memory`, undefined, 30_000)
}
export async function harnessSoulMemoryCore(id: string): Promise<SoulFile & { kind: string }> {
  return launcherMethod('GET', `/chats/${encodeURIComponent(id)}/memory/core`, undefined, 30_000)
}
export async function harnessSoulMemoryCoreSave(id: string, content: string): Promise<{ ok: boolean; size: number; updatedAt: string; backup: string | null }> {
  return launcherMethod('PUT', `/chats/${encodeURIComponent(id)}/memory/core`, { content }, 30_000)
}
export type SoulMemoryKind = 'people' | 'topics' | 'log'
export async function harnessSoulMemoryFile(id: string, kind: SoulMemoryKind, name: string): Promise<SoulFile & { kind: string; name: string }> {
  return launcherMethod('GET', `/chats/${encodeURIComponent(id)}/memory/${kind}/${encodeURIComponent(name)}`, undefined, 30_000)
}
export async function harnessSoulMemoryFileSave(id: string, kind: 'people' | 'topics', name: string, content: string): Promise<{ ok: boolean; size: number; updatedAt: string; backup: string | null }> {
  return launcherMethod('PUT', `/chats/${encodeURIComponent(id)}/memory/${kind}/${encodeURIComponent(name)}`, { content }, 30_000)
}
/** Archive (never delete) a people/topic file: the launcher moves it under memory/.archive/. */
export async function harnessSoulMemoryFileArchive(id: string, kind: 'people' | 'topics', name: string): Promise<{ ok: boolean; archived: string }> {
  return launcherMethod('DELETE', `/chats/${encodeURIComponent(id)}/memory/${kind}/${encodeURIComponent(name)}`, undefined, 30_000)
}
export async function harnessSoulProposals(id: string): Promise<SoulProposal[]> {
  const r = await launcherMethod<{ proposals?: SoulProposal[] }>('GET', `/chats/${encodeURIComponent(id)}/profile/proposals`, undefined, 30_000)
  return r.proposals ?? []
}
/** Approve (optionally with owner-edited text) or dismiss one of the agent's profile proposals (slice 5 routes). */
export async function harnessSoulProposalDecide(id: string, proposalId: string, action: 'approve' | 'dismiss', text?: string): Promise<unknown> {
  return launcherMethod('POST', `/chats/${encodeURIComponent(id)}/profile/proposals/${encodeURIComponent(proposalId)}/${action}`, action === 'approve' && text !== undefined ? { text } : {}, 30_000)
}

/**
 * The signed-in customer's own agent chat, resolved the way the rest of the app resolves agent context:
 * the team store's agents (via the runner) name each agent's main conversation; the customer's regular agent
 * is the non-operator agent whose main conversation is a harness chat. The admin row is the owner's operator
 * agent and is never the customer's agent here. Fallback: the newest non-Builder harness chat in a
 * non-operator home. Returns null when the customer has no chat yet (the page offers to start one).
 */
export async function harnessSoulChatId(): Promise<string | null> {
  const chats = await harnessChats(true).catch(() => [] as Chat[])
  const usable = new Map(chats.filter((c) => !c.profile).map((c) => [c.id, c]))
  const doc = await runnerJson<{ items?: Array<{ id: string; conversation_id?: string | null }>; default_id?: string }>('/gb14/agents', { timeoutMs: 8_000 }).catch(() => null)
  const agents = (doc?.items ?? []).filter((a) => a.id !== 'admin' && a.conversation_id && usable.has(a.conversation_id))
  const preferred = agents.find((a) => a.id === doc?.default_id) ?? agents[0]
  if (preferred?.conversation_id) return preferred.conversation_id
  const own = chats
    .filter((c) => !c.profile && c.customer && c.customer !== 'admin')
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? '').localeCompare(String(a.updatedAt ?? a.createdAt ?? '')))
  return own[0]?.id ?? null
}

/** Generic thin BFF proxy for Builder V1 Competitor Features (BLD-FEAT-001..008) in launcher-rs. */
export async function harnessBuilderFeature<T = Record<string, unknown>>(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  id: string,
  subpath: string,
  body?: unknown,
  timeoutMs = 60_000,
): Promise<T> {
  return launcherMethod<T>(method, `/chats/${encodeURIComponent(id)}${subpath}`, body, timeoutMs)
}

/**
 * BLD-PERF-017: raw launcher-rs call for thin Builder BFF pass-throughs. Returns the upstream Response untouched so the
 * BFF can relay status + body with 100% parity. Same TLS dispatcher, base URL and X-Session-API-Key as launcherMethod.
 */
export async function launcherRaw(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  timeoutMs = 60_000,
): Promise<Response> {
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!token) throw new AgentLabError('AgentLab is not configured', 503)
  const res = await tlsFetch(launcherBase() + path, {
    method,
    headers: { 'X-Session-API-Key': token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    dispatcher,
    signal: AbortSignal.timeout(timeoutMs),
  })
  return res as unknown as Response
}

/** Clean standalone ZIP export (BLD-FEAT-005): excludes node_modules/.env/.git, scans secrets, includes .env.example & README.md. */
export async function harnessBuilderExportClean(id: string, app?: string, summary = false): Promise<Response> {
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!token) throw new AgentLabError('AgentLab is not configured', 503)
  const qs = new URLSearchParams()
  if (app) qs.set('app', app)
  if (summary) qs.set('summary', '1')
  const qstr = qs.toString() ? `?${qs.toString()}` : ''
  const res = await tlsFetch(`${launcherBase()}/chats/${encodeURIComponent(id)}/export-clean${qstr}`, {
    headers: { 'X-Session-API-Key': token },
    dispatcher,
    signal: AbortSignal.timeout(180_000),
  })
  if (!res.ok) {
    const d = (await res.json().catch(() => ({}))) as { error?: string; blockedSecrets?: string[] }
    if (res.status === 409 && d.blockedSecrets) {
      return Response.json({ ok: false, error: d.error || 'Export blocked', blockedSecrets: d.blockedSecrets }, { status: 409, headers: { 'Cache-Control': 'no-store' } })
    }
    throw new AgentLabError(d.error || `Could not package the app (${res.status})`, res.status === 401 ? 502 : res.status)
  }
  if (summary) {
    const json = await res.json()
    return Response.json(json, { headers: { 'Cache-Control': 'no-store' } })
  }
  const data = await res.arrayBuffer()
  const safeName = (app || 'project').replace(/[^A-Za-z0-9._-]/g, '') || 'project'
  return new Response(data, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${safeName}.zip"`,
      'Cache-Control': 'no-store',
    },
  })
}
