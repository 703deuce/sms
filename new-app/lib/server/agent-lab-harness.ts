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
import { AgentLabError, plainLabelOr, runnerJson } from '@/lib/server/agent-lab'
import { stepFromHarnessTool } from '@/lib/agent-lab/progress'
import { fileLink, friendlyFileTitle } from '@/lib/server/agent-lab-files'
import { HostFileError, listChatFiles, readChatFileBytes, streamChatFile } from '@/lib/server/agent-lab-host-files'
import { watchSocketLiveness } from '@/lib/server/agent-lab-socket-liveness'
import { holdApproval, holdQuestion } from '@/lib/server/agent-lab-questions'
import { agentRead, agentReadOne, sessionLog } from '@/lib/server/agent-lab-read'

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
type Chat = { id: string; customer?: string | null; agentId?: string | null; profile?: string | null; createdAt?: string | null; running: boolean; title?: string | null; turn?: string | null; limit?: string | null; updatedAt?: string | null }

let chatsCache: { at: number; ids: Set<string>; chats: Chat[] } | null = null
export async function harnessChats(fresh = false): Promise<Chat[]> {
  if (fresh || !chatsCache || Date.now() - chatsCache.at > 5_000) {
    // Dec 6 2026: the same list from the Rust read service (one log read per changed chat, no Python round trip); the
    // launcher answers when the service is unavailable.
    const chats = (await agentRead<{ chats: Chat[] }>('/v1/chats'))?.chats ?? (await launcher<{ chats: Chat[] }>('/chats', undefined, 8_000)).chats
    chatsCache = { at: Date.now(), ids: new Set(chats.map((c) => c.id)), chats }
  }
  return chatsCache.chats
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
export type BuilderPreview = { key: string; name: string; kind?: string | null; status?: string | null; updated?: string | null; version?: number | null; saved?: number | null; url?: string | null }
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
  // Dec 11 2026 (GB-195): one chat's own record (read service GET /v1/chats/<id>), not the whole list of every customer's chats.
  return (await harnessChatById(id)) !== undefined
}

type Client = { ctx: Context; remote: any; sessionId: string; token: string }
const clients = new Map<string, Promise<Client>>()

/**
 * Connect a stock client to the chat's host with `interactions=answer`; it answers forwarded requests for THIS chat's Session
 * only (lib/server/agent-lab-questions.ts). Every chat answers `approval/request` (the action guard's Approve / Reject card,
 * Dec 8 2026); `builder` chats also answer question / plan-review requests. A request nobody here claims falls through to the
 * host's next answerer exactly as before (general chats' questions keep their stock time-out-to-pending path).
 */
async function connect(e: Ensure, builder = false): Promise<Client> {
  const interactions = 'answer'
  const r = await tlsFetch(new URL(`connect?token=${encodeURIComponent(e.token)}&interactions=${interactions}`, e.url), {
    redirect: 'manual',
    dispatcher,
    signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS),
  })
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0]
  if (r.status !== 302 || !cookie) throw new AgentLabError(`AgentLab chat host refused the connection (${r.status})`, 502)
  const ctx = new Context()
  installConnection(ctx, {
    interactions,
    transport: {
      streamBaseUrl: e.url,
      fetch: ((input: string, init: RequestInit) =>
        tlsFetch(new URL(input, e.url), { ...(init as any), headers: { ...Object.fromEntries(new Headers(init.headers)), cookie }, dispatcher })) as any,
      createWebSocket: (url: string) => {
        const ws = new WebSocket(url, { headers: { cookie }, ca: CA, handshakeTimeout: WS_HANDSHAKE_MS })
        const chatId = e.sessionId.slice('session-'.length)
        // The stock client never notices a host that went quiet without closing; this drops such a socket (see the module).
        watchSocketLiveness(ws, `chat host socket for ${chatId}`)
        ws.on('close', (code: number) => {
          console.info(`[agent-lab harness] chat host socket for ${chatId} closed (${code})`)
          clients.delete(chatId)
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
    if (builder) (ctx as any).remote.$on('user-questions/request', (request: any) => holdQuestion(chatId, request))
  }
  return { ctx, remote: (ctx as any).remote, sessionId: e.sessionId, token: e.token }
}

/**
 * Dec 11 2026 (GB-195): one launcher /ensure per chat at a time. Opening a chat fires several server calls at once (live feed,
 * history, tasks, files, deliverables, ...) and each one went through harness() -> its own POST /chats/<id>/ensure, so the
 * launcher got ~12 identical ensures in the same second. Concurrent callers for the same chat and options now share the one
 * request in flight. `fresh` (the chat was just created) goes to the first caller only, exactly as the first of several
 * separate ensures used to get it, so a brand-new chat's session is still created once.
 */
const ensuring = new Map<string, { p: Promise<Ensure>; claimed: boolean }>()
async function ensureOnce(id: string, body: Record<string, unknown>): Promise<Ensure> {
  const key = `${id}|${JSON.stringify(body)}`
  let entry = ensuring.get(key)
  if (!entry) {
    const p = launcher<Ensure>(`/chats/${id}/ensure`, body)
    const made = { p, claimed: false }
    ensuring.set(key, made)
    const done = () => { if (ensuring.get(key) === made) ensuring.delete(key) }
    p.then(done, done)
    entry = made
  }
  const e = await entry.p
  const fresh = e.fresh && !entry.claimed
  entry.claimed = true
  return { ...e, fresh }
}

/** Start the chat's host if needed (launcher) and return a connected stock client; `fresh` = the chat is brand new. */
export async function harness(id: string, opts: { agentId?: string; main?: boolean; profile?: string; customer?: string } = {}): Promise<Client & { fresh: boolean }> {
  // Builder-home pilot (Dec 7 2026): a FRESH Builder chat binds to the paired builder customer 'tony-builder'
  // (broker.json pairedCustomer: tony-builder -> tony), so the Builder runs in its own home with its own profile
  // and memory, sharing the business Brain. The launcher ignores `customer` for a chat already in its registry,
  // so existing builder chats stay bound to the tony home forever; only fresh builder chats land in the new home.
  const e = await ensureOnce(id, opts.profile === 'builder' && !opts.customer ? { ...opts, customer: 'tony-builder' } : opts)
  chatsCache?.ids.add(id)
  let c = clients.get(id) ? await clients.get(id)!.catch(() => null) : null
  if (!c || c.token !== e.token) {
    if (c) void c.ctx.fiber.dispose()
    const profile = opts.profile ?? (await harnessChat(id))?.profile
    const p = connect(e, profile === 'builder')
    clients.set(id, p)
    p.catch(() => clients.delete(id))
    c = await p
  }
  return { ...c, fresh: e.fresh }
}

function ok<T>(r: { ok: boolean; value?: T; error?: { message?: string } }, what: string): T {
  if (!r.ok) throw new AgentLabError(`${what} failed: ${r.error?.message ?? 'harness error'}`, 502)
  return r.value as T
}

/** Image types the stock prompt accepts as picture parts (the host stores them with its attachment service). */
const PROMPT_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const PROMPT_IMAGE_MAX_BYTES = 5 * 2 ** 20
const PROMPT_IMAGE_MAX = 4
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
export async function harnessPrompt(id: string, text: string, opts: { agentId?: string; main?: boolean; profile?: string; timezone?: string; requestId?: string; images?: PromptImage[]; plan?: boolean; later?: boolean } = {}) {
  const c = await harness(id, { agentId: opts.agentId, main: opts.main, profile: opts.profile })
  if (c.fresh) ok(await c.remote.session.create({ cwd: HOST_JOBS + id, sessionId: c.sessionId }), 'Starting the chat')
  const working = c.fresh ? false : (await harnessChat(id))?.turn === 'working'
  if (opts.plan && !working) {
    // Builder "plan first": the stock plan mode (dsh-plan-mode `/plan <message>`), run as the stock commands RPC exactly as
    // the web composer runs it. The agent plans, then exit_plan_mode asks for approval through the Builder's plan card.
    const r = await (c.ctx as any).connection.rpc.call('/api', 'commands/execute', {
      args: { agentId: c.sessionId, line: `/plan ${text.replaceAll('/workspace/jobs/', HOST_JOBS)}`, submittedAttachments: [] },
    })
    ok(r, 'Starting the plan')
    if (r.value?.result?.kind && r.value.result.kind !== 'success') throw new AgentLabError(`Starting the plan failed: ${r.value.result.text ?? r.value.result.kind}`, 502)
    return
  }
  ok(await c.remote.session.prompt({
    requestId: opts.requestId ?? crypto.randomUUID(),
    sessionId: c.sessionId,
    // later (Builder item 8): the customer chose "after this run": a stock next-turn queue item they can still edit or remove.
    mode: working && !opts.later ? 'steer' : 'queue',
    content: [{ type: 'text', text: text.replaceAll('/workspace/jobs/', HOST_JOBS) }, ...(opts.images ?? [])],
    ...(opts.timezone ? { clientTimeZone: opts.timezone } : {}),
  }), 'Sending the message')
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

/**
 * One chat's record (id, customer, profile, title, turn, limit, ...) by id. Dec 11 2026 (GB-195): the read service's
 * GET /v1/chats/<id> reads the registry entry and that chat's own log only, instead of listing all chats of every customer
 * and searching the list. A 404 from the service is final (undefined); only when the service gives no answer does this
 * fall back to the launcher's list. Always current (no list cache), so callers that needed `fresh` get it for free.
 * Throws when neither source answers (route handlers turn that into an error response).
 */
export async function harnessChatById(id: string): Promise<Chat | undefined> {
  const r = await agentReadOne<{ chat: Chat }>(`/v1/chats/${encodeURIComponent(id)}`)
  if (r && 'value' in r) {
    chatsCache?.ids.add(id)
    return r.value.chat
  }
  if (r && 'missing' in r) return undefined
  return (await launcher<{ chats: Chat[] }>('/chats', undefined, 8_000)).chats.find((c) => c.id === id)
}

/** The launcher's view of one chat, including any limit we impose on its customer; undefined when unknown or unreadable. */
export async function harnessChat(id: string): Promise<Chat | undefined> {
  return harnessChatById(id).catch(() => undefined)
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
      if (text) out.push({ id, ts, type: 'message', role: 'user', text: toPagePaths(text) })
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
      if (callId) out.push({ id, ts, type: 'observation', text: '', step: { callId, state: e.data?.message?.isError ? 'failed' : 'done' } })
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

/** Whole history plus status, for the conversation route. */
async function loadEvents(c: Client): Promise<WireEvent[]> {
  const events: WireEvent[] = []
  let beforeSeq: number | undefined
  for (let i = 0; i < 20; i++) {
    const page = ok<any>(await c.remote.session.page({ address: { kind: 'session', sessionId: c.sessionId }, ...(beforeSeq ? { beforeSeq } : {}), maxMessages: 200 }), 'Reading the chat')
    const evs = (page.records ?? []).map((r: any) => r.event)
    events.unshift(...evs)
    if (!page.hasMore || !evs.length) break
    beforeSeq = evs[0].seq
  }
  return events
}

/** The Session's events, read at most once every 3 s per chat (the Files list and the checklist poll alongside the thread). */
const eventsCache = new Map<string, { at: number; events: Promise<WireEvent[]> }>()
async function recentEvents(id: string, c: Client): Promise<WireEvent[]> {
  const hit = eventsCache.get(id)
  if (hit && Date.now() - hit.at < 3_000) return hit.events
  const events = loadEvents(c)
  eventsCache.set(id, { at: Date.now(), events })
  events.catch(() => eventsCache.delete(id))
  return events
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
  const last = [...(fromLog ?? (await recentEvents(id, await harness(id))))].reverse().find((e) => e.type === 'todo/write')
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
  const [listed, logged] = await Promise.all([listChatFiles(c.remote, c.sessionId), fromLog ? null : recentEvents(id, c)])
  const events: WireEvent[] = logged ?? fromLog!.events
  const lastTime = logged ? logged.at(-1)?.time : fromLog!.last?.time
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
      out.set(abs, { path: toPagePaths(abs), name: abs.split('/').pop() ?? 'file', size: size ?? 0, modifiedAt: new Date(e.time).toISOString(), description: typeof f.description === 'string' ? f.description : undefined })
    }
  }
  const when = lastTime !== undefined ? new Date(lastTime).toISOString() : new Date().toISOString()
  for (const f of listed) {
    const abs = dir + f.path
    if (!out.has(abs)) out.set(abs, { path: toPagePaths(abs), name: f.name, size: f.size, modifiedAt: when })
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

/** Whole history plus status, for the conversation route. */
export async function harnessHistory(id: string) {
  // Dec 6 2026: the events the page shows, straight from the session log (Rust read service): no host start, no host
  // socket, no multi-MB page transfer. Only a chat with an open turn asks its host for the live state (running + queue).
  const [log, chat] = await Promise.all([sessionLog(id, HISTORY_TYPES, { customerOnly: true, stripStream: true }), harnessChat(id)])
  if (log) {
    const events = log.events
    let state: any = null
    if (log.open) {
      const c = await harness(id)
      state = await c.remote.session.state({ sessionId: c.sessionId })
    }
    const lastEnd = [...events].reverse().find((e) => e.type === 'turn/end')
    const status = state?.ok && state.value.running ? 'running' : lastEnd ? turnEndStatus(lastEnd) : 'idle'
    const title = [...events].reverse().find((e) => e.type === 'session/title')?.data?.title
    return { status, title: title as string | undefined, items: harnessItems(events, chat?.limit as OurLimit), lastTs: log.last ? new Date(log.last.time).toISOString() : null, queued: queuedOf(state) }
  }
  const c = await harness(id)
  const events = await loadEvents(c)
  const state = await c.remote.session.state({ sessionId: c.sessionId })
  const lastEnd = [...events].reverse().find((e) => e.type === 'turn/end')
  const status = state.ok && state.value.running ? 'running' : lastEnd ? turnEndStatus(lastEnd) : 'idle'
  const title = [...events].reverse().find((e) => e.type === 'session/title')?.data?.title
  const limit = chat?.limit as OurLimit
  return { status, title: title as string | undefined, items: harnessItems(events, limit), lastTs: events.length ? new Date(events.at(-1)!.time).toISOString() : null, queued: queuedOf(state) }
}

/** The Session event types the history needs: what harnessItems shows, the title, the finish check's records (LC11), and tool/result — the step end states the live progress line closes on. */
export const HISTORY_TYPES = ['user/message', 'assistant/message', 'deliverables/presented', 'turn/end', 'session/title', 'plugin:agentlab/builder', 'tool/result']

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

/** Live follow: durable events and the host's live assistant text (`assistant-stream` text deltas). */
export async function harnessFollow(
  id: string,
  signal: AbortSignal,
  on: { event: (e: WireEvent, replay?: boolean) => void; text: (t: string, meta?: DraftFrameMeta) => void; snapshot?: () => void },
) {
  const c = await harness(id)
  const stream = c.remote.session.follow({ address: { kind: 'session', sessionId: c.sessionId }, assistantStream: true, activate: true }, signal)
  let draft = ''
  for await (const f of stream) {
    if (signal.aborted) break
    if (f.type === 'snapshot') {
      on.snapshot?.()
      for (const r of f.records ?? []) on.event(r.event, true)
    } else if (f.type === 'event') {
      on.event(f.event)
    } else if (f.type === 'assistant-stream') {
      const fr = f.frame
      if (fr.type === 'start' || fr.type === 'end') draft = ''
      else if (fr.type === 'chunk' && fr.chunk?.type === 'text-delta') draft += String(fr.chunk.text ?? '')
      else continue
      // Phase 1 delivery integrity: the frame's attempt identity travels with the text (it used to be discarded
      // here), so the page keys its draft by (session, attemptId) and can drop a stale attempt's text on sight.
      on.text(toPagePaths(draft), { attemptId: fr.attemptId ?? null, revision: fr.revision ?? null, phase: fr.type, ...(fr.type === 'end' ? { outcome: fr.outcome ?? null } : {}) })
    }
  }
}

/**
 * Live typing only (Dec 6 2026): the host's `assistant-stream` text deltas, without the opening snapshot (maxMessages 1: a few KB
 * instead of the whole Session). Durable events come from the Rust live feed; the host connection is kept just for the reply
 * the model is writing right now.
 */
export type DraftFrameMeta = { attemptId: string | null; revision: number | null; phase: string; outcome?: unknown }

export async function harnessDrafts(id: string, signal: AbortSignal, onText: (t: string, meta?: DraftFrameMeta) => void) {
  const c = await harness(id)
  const stream = c.remote.session.follow({ address: { kind: 'session', sessionId: c.sessionId }, assistantStream: true, activate: true, maxMessages: 1 }, signal)
  let draft = ''
  for await (const f of stream) {
    if (signal.aborted) break
    if (f.type !== 'assistant-stream') continue
    const fr = f.frame
    if (fr.type === 'start' || fr.type === 'end') draft = ''
    else if (fr.type === 'chunk' && fr.chunk?.type === 'text-delta') draft += String(fr.chunk.text ?? '')
    else continue
    onText(toPagePaths(draft), { attemptId: fr.attemptId ?? null, revision: fr.revision ?? null, phase: fr.type, ...(fr.type === 'end' ? { outcome: fr.outcome ?? null } : {}) })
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
