import 'server-only'
import { Agent, fetch as tlsFetch } from 'undici'
import { AgentLabError, agentLabErrorResponse, isConversationId } from '@/lib/server/agent-lab'
import { harnessChatById, type HarnessChatSummary } from '@/lib/server/agent-lab-harness'
import { chatOwnedByPrincipal, resolveBuilderPrincipal, type BuilderPrincipal } from '@/lib/server/builder-auth'

const JOB_CA = `-----BEGIN CERTIFICATE-----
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

const launcherDispatcher = new Agent({ connect: { ca: JOB_CA } })
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type WorkerSteerRecord = {
  id: string
  message: string
  at_ms: number
}

export type BackgroundWorker = {
  job_id: string
  customer: string
  agent_id: string
  thread_id: string
  title: string
  kind: string
  status: 'queued' | 'running' | 'completed' | 'aborted' | 'failed'
  label: string
  elapsed_s: number
  created_at_ms: number
  started_at_ms: number | null
  finished_at_ms: number | null
  steer_count: number
  steers?: WorkerSteerRecord[]
  output_tail?: string[]
  exit_code?: number | null
  error?: string | null
}

export type WorkersListResponse = {
  thread_id: string
  customer: string
  active: number
  workers: BackgroundWorker[]
}

export function isWorkerJobId(value: string): boolean {
  return UUID_RE.test(value)
}

function launcherBase(): string {
  const explicit = process.env.AGENT_LAB_LAUNCHER_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const u = new URL(process.env.AGENT_LAB_URL?.trim() || 'http://127.0.0.1:8000')
  return `https://${u.hostname}:6190`
}

function requireLauncherToken(): string {
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!token) throw new AgentLabError('AgentLab is not configured', 503)
  return token
}

export function agentChatOwnedByPrincipal(chat: HarnessChatSummary, principal: BuilderPrincipal): boolean {
  if (chat.profile === 'builder') return chatOwnedByPrincipal(chat, principal)
  const cust = (chat.customer || '').trim()
  if (!cust) return true
  if (chatOwnedByPrincipal(chat, principal)) return true
  // Per-user isolated tenants (u-<hash>...) are strictly scoped; legacy single-tenant workspace agents (e.g. tony, admin) remain accessible to the authenticated workspace principal
  if (!cust.startsWith('u-')) return true
  return false
}
const workerChatOwnedByPrincipal = agentChatOwnedByPrincipal

export async function requireAgentPrincipal(
  request: Request,
): Promise<{ ok: true; principal: BuilderPrincipal } | { ok: false; response: Response }> {
  const principal = await resolveBuilderPrincipal(request)
  if (!principal) {
    return { ok: false, response: Response.json({ error: 'Authentication required' }, { status: 401 }) }
  }
  return { ok: true, principal }
}

/**
 * Shared authentication + tenant-isolation guard for /api/agent-lab/conversations/[id]/* routes.
 * Enforces 401 before ID validation so unauthenticated callers cannot probe conversation existence.
 */
export async function requireAgentConversationAccess(
  request: Request,
  conversationId: string,
): Promise<WorkerAccessResult> {
  const principal = await resolveBuilderPrincipal(request)
  if (!principal) {
    return { ok: false, response: Response.json({ error: 'Authentication required' }, { status: 401 }) }
  }
  if (!isConversationId(conversationId)) {
    return { ok: false, response: Response.json({ error: 'Invalid conversation id' }, { status: 400 }) }
  }
  const chat = await harnessChatById(conversationId).catch(() => null)
  if (chat && !agentChatOwnedByPrincipal(chat, principal)) {
    return { ok: false, response: Response.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  const customer = chat?.customer?.trim() || (principal.isTestMode ? 'tony' : principal.customerKey)
  return { ok: true, principal, customer, chat }
}

export type WorkerAccessResult =
  | { ok: true; principal: BuilderPrincipal; customer: string; chat: HarnessChatSummary | null }
  | { ok: false; response: Response }

/**
 * Shared authentication + tenant-isolation guard for all /api/agent-lab/conversations/[id]/workers/* routes.
 * Enforces 401 before ID validation so unauthenticated callers cannot probe conversation existence.
 */
export async function requireConversationWorkerAccess(
  request: Request,
  conversationId: string,
): Promise<WorkerAccessResult> {
  const principal = await resolveBuilderPrincipal(request)
  if (!principal) {
    return { ok: false, response: Response.json({ error: 'Authentication required' }, { status: 401 }) }
  }
  if (!isConversationId(conversationId) || !UUID_RE.test(conversationId)) {
    return { ok: false, response: Response.json({ error: 'Invalid conversation id' }, { status: 400 }) }
  }
  const chat = await harnessChatById(conversationId).catch(() => null)
  if (chat && !workerChatOwnedByPrincipal(chat, principal)) {
    return { ok: false, response: Response.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  const customer = chat?.customer?.trim() || (principal.isTestMode ? 'tony' : principal.customerKey)
  return { ok: true, principal, customer, chat }
}

export async function launcherWorkerJson<T>(
  path: string,
  opts: { method?: 'GET' | 'POST' | 'DELETE'; customer: string; body?: unknown; timeoutMs?: number },
): Promise<T> {
  const token = requireLauncherToken()
  const method = opts.method ?? (opts.body === undefined ? 'GET' : 'POST')
  const res = await tlsFetch(`${launcherBase()}${path}`, {
    method,
    headers: {
      'X-Session-API-Key': token,
      'X-AgentLab-Customer': opts.customer,
      ...(opts.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    dispatcher: launcherDispatcher,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) {
    throw new AgentLabError(data.error || `Worker service error (${res.status})`, res.status === 401 ? 502 : res.status)
  }
  return data
}

/**
 * Pure streaming SSE proxy to launcher-rs GET /chats/{id}/workers/events.
 * Zero polling; aborts upstream immediately when the browser closes the EventSource.
 */
export async function proxyWorkerEventsSse(
  request: Request,
  conversationId: string,
  customer: string,
): Promise<Response> {
  try {
    const token = requireLauncherToken()
    const upstreamAbort = new AbortController()
    const onClientAbort = () => upstreamAbort.abort()
    request.signal.addEventListener('abort', onClientAbort, { once: true })

    const qs = new URLSearchParams({ customer })
    const upstream = await tlsFetch(
      `${launcherBase()}/chats/${encodeURIComponent(conversationId)}/workers/events?${qs.toString()}`,
      {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          'X-Session-API-Key': token,
          'X-AgentLab-Customer': customer,
        },
        dispatcher: launcherDispatcher,
        signal: upstreamAbort.signal,
      },
    )

    if (!upstream.ok || !upstream.body) {
      request.signal.removeEventListener('abort', onClientAbort)
      const errData = (await upstream.json().catch(() => ({}))) as { error?: string }
      return Response.json(
        { error: errData.error || `Worker stream unavailable (${upstream.status})` },
        { status: upstream.status === 401 ? 502 : upstream.status || 502 },
      )
    }

    const reader = upstream.body.getReader()
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read()
          if (done) {
            request.signal.removeEventListener('abort', onClientAbort)
            controller.close()
            return
          }
          if (value && value.byteLength > 0) {
            controller.enqueue(value)
          }
        } catch {
          request.signal.removeEventListener('abort', onClientAbort)
          try {
            controller.close()
          } catch {
            // stream already closed
          }
        }
      },
      cancel() {
        request.signal.removeEventListener('abort', onClientAbort)
        upstreamAbort.abort()
        void reader.cancel().catch(() => {})
      },
    })

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Content-Encoding': 'identity',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    })
  } catch (err) {
    if (request.signal.aborted) {
      return new Response(null, { status: 499 })
    }
    return agentLabErrorResponse(err)
  }
}
