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
import { Agent, fetch as tlsFetch } from 'undici'
import WebSocket from 'ws'
import { AgentLabError } from '@/lib/server/agent-lab'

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

type Ensure = { url: string; token: string; sessionId: string; fresh: boolean }
type Chat = { id: string; agentId?: string | null; createdAt?: string | null; running: boolean }

let chatsCache: { at: number; ids: Set<string>; chats: Chat[] } | null = null
export async function harnessChats(): Promise<Chat[]> {
  if (!chatsCache || Date.now() - chatsCache.at > 5_000) {
    const { chats } = await launcher<{ chats: Chat[] }>('/chats', undefined, 8_000)
    chatsCache = { at: Date.now(), ids: new Set(chats.map((c) => c.id)), chats }
  }
  return chatsCache.chats
}
/** True for chats that run on the harness (everything started since the switch); older chats stay read-only history. */
export async function isHarnessChat(id: string): Promise<boolean> {
  if (chatsCache?.ids.has(id)) return true
  chatsCache = null
  return (await harnessChats()).some((c) => c.id === id)
}

type Client = { ctx: Context; remote: any; sessionId: string; token: string }
const clients = new Map<string, Promise<Client>>()

async function connect(e: Ensure): Promise<Client> {
  const r = await tlsFetch(new URL(`connect?token=${encodeURIComponent(e.token)}&interactions=none`, e.url), { redirect: 'manual', dispatcher })
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0]
  if (r.status !== 302 || !cookie) throw new AgentLabError(`AgentLab chat host refused the connection (${r.status})`, 502)
  const ctx = new Context()
  installConnection(ctx, {
    interactions: 'none',
    transport: {
      streamBaseUrl: e.url,
      fetch: ((input: string, init: RequestInit) =>
        tlsFetch(new URL(input, e.url), { ...(init as any), headers: { ...Object.fromEntries(new Headers(init.headers)), cookie }, dispatcher })) as any,
      createWebSocket: (url: string) => {
        const ws = new WebSocket(url, { headers: { cookie }, ca: CA })
        ws.on('close', () => clients.delete(e.sessionId.slice('session-'.length)))
        return ws as any
      },
    },
  } as any)
  await ctx.plugin(TypertRegistry)
  await ctx.plugin(Gateway as any)
  await (ctx as any).remote.$mount(SessionRemote)
  return { ctx, remote: (ctx as any).remote, sessionId: e.sessionId, token: e.token }
}

/** Start the chat's host if needed (launcher) and return a connected stock client; `fresh` = the chat is brand new. */
export async function harness(id: string, opts: { agentId?: string; main?: boolean } = {}): Promise<Client & { fresh: boolean }> {
  const e = await launcher<Ensure>(`/chats/${id}/ensure`, opts)
  chatsCache?.ids.add(id)
  let c = clients.get(id) ? await clients.get(id)!.catch(() => null) : null
  if (!c || c.token !== e.token) {
    if (c) void c.ctx.fiber.dispose()
    const p = connect(e)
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

/** Queue one customer message (requestId makes a retried send land once). Creates the Session on the chat's first message. */
export async function harnessPrompt(id: string, text: string, opts: { agentId?: string; main?: boolean; timezone?: string; requestId?: string } = {}) {
  const c = await harness(id, opts)
  if (c.fresh) ok(await c.remote.session.create({ cwd: HOST_JOBS + id, sessionId: c.sessionId }), 'Starting the chat')
  ok(await c.remote.session.prompt({
    requestId: opts.requestId ?? crypto.randomUUID(),
    sessionId: c.sessionId,
    mode: 'queue',
    content: [{ type: 'text', text: text.replaceAll('/workspace/jobs/', HOST_JOBS) }],
    ...(opts.timezone ? { clientTimeZone: opts.timezone } : {}),
  }), 'Sending the message')
}

export async function harnessCancel(id: string) {
  const c = await harness(id)
  ok(await c.remote.session.cancel({ sessionId: c.sessionId }), 'Stopping')
}

/** Paths the host prints are host paths; the page's file links know the job-folder form. */
export const toPagePaths = (s: string) => s.replaceAll(HOST_JOBS, '/workspace/jobs/')

type WireEvent = { type: string; seq: number; time: number; data: any }
const textOf = (content: any[]) => (Array.isArray(content) ? content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n').trim() : '')

/** Status for the page from a turn end (completed -> finished, cancelled -> stopped, anything else -> error). */
export function turnEndStatus(e: WireEvent): string {
  const kind = String(e.data?.reason?.kind ?? '')
  return kind === 'completed' ? 'finished' : /cancel/.test(kind) ? 'stopped' : 'error'
}

/** Durable Session events -> the page's chat items (customer messages, agent replies, tool steps, failed turns). */
export function harnessItems(events: WireEvent[]): Array<Record<string, any>> {
  const out: Array<Record<string, any>> = []
  for (const e of events) {
    const ts = new Date(e.time).toISOString()
    const id = `h-${e.seq}`
    if (e.type === 'user/message' && e.data?.source?.kind === 'user') {
      const text = textOf(e.data.content)
      if (text) out.push({ id, ts, type: 'message', role: 'user', text: toPagePaths(text) })
    } else if (e.type === 'assistant/message') {
      const blocks = e.data?.message?.content ?? []
      const text = textOf(blocks)
      if (text) out.push({ id, ts, type: 'message', role: 'agent', text: toPagePaths(text) })
      blocks.filter((b: any) => b?.type === 'tool-call').forEach((b: any, i: number) => {
        let args: any = {}
        try { args = JSON.parse(b.arguments || '{}') } catch { /* raw */ }
        out.push({ id: `${id}-t${i}`, ts, type: 'action', tool: b.name, title: args.description ?? b.name, text: toPagePaths(String(args.command ?? b.arguments ?? '')) })
      })
    } else if (e.type === 'turn/end' && turnEndStatus(e) === 'error') {
      out.push({ id, ts, type: 'error', isError: true, text: 'Something went wrong on our side; please try again' })
    }
  }
  return out
}

/** Whole history plus status, for the conversation route. */
export async function harnessHistory(id: string) {
  const c = await harness(id)
  const events: WireEvent[] = []
  let beforeSeq: number | undefined
  for (let i = 0; i < 20; i++) {
    const page = ok<any>(await c.remote.session.page({ address: { kind: 'session', sessionId: c.sessionId }, ...(beforeSeq ? { beforeSeq } : {}), maxMessages: 200 }), 'Reading the chat')
    const evs = (page.records ?? []).map((r: any) => r.event)
    events.unshift(...evs)
    if (!page.hasMore || !evs.length) break
    beforeSeq = evs[0].seq
  }
  const state = await c.remote.session.state({ sessionId: c.sessionId })
  const lastEnd = [...events].reverse().find((e) => e.type === 'turn/end')
  const status = state.ok && state.value.running ? 'running' : lastEnd ? turnEndStatus(lastEnd) : 'idle'
  const title = [...events].reverse().find((e) => e.type === 'session/title')?.data?.title
  return { status, title: title as string | undefined, items: harnessItems(events), lastTs: events.length ? new Date(events.at(-1)!.time).toISOString() : null }
}

/** Live follow: durable events and the host's live assistant text (`assistant-stream` text deltas). */
export async function harnessFollow(id: string, signal: AbortSignal, on: { event: (e: WireEvent) => void; text: (t: string) => void }) {
  const c = await harness(id)
  const stream = c.remote.session.follow({ address: { kind: 'session', sessionId: c.sessionId }, assistantStream: true, activate: true }, signal)
  let draft = ''
  for await (const f of stream) {
    if (signal.aborted) break
    if (f.type === 'snapshot') {
      for (const r of f.records ?? []) on.event(r.event)
    } else if (f.type === 'event') {
      on.event(f.event)
    } else if (f.type === 'assistant-stream') {
      const fr = f.frame
      if (fr.type === 'start' || fr.type === 'end') draft = ''
      else if (fr.type === 'chunk' && fr.chunk?.type === 'text-delta') draft += String(fr.chunk.text ?? '')
      else continue
      on.text(toPagePaths(draft))
    }
  }
}
