import { agentLabErrorResponse, isConversationId } from '@/lib/server/agent-lab'
import { requireSiteAccess } from '@/lib/site-access'

export const dynamic = 'force-dynamic'

/**
 * Phase 4 (platformfix4): the Working-on card's data — the transovo-jobs job registry
 * (127.0.0.1:8108) is the single source of truth for concurrent agent jobs in this
 * conversation. Server-side only: the jobs token never reaches the browser.
 * JOBS_SVC_URL / JOBS_TENANT follow the *_SVC_URL pattern of the other Rust services;
 * the jobs service token falls back to AGENT_LAB_TOKEN on the host (same token family
 * the service itself reads from /opt/agent/.env).
 */
function jobsBase(): string {
  const set = process.env.JOBS_SVC_URL?.trim()
  if (set) return set.replace(/\/+$/, '')
  // Dec 8 2026: the front end runs on its own host, so its loopback never has transovo-jobs. Without JOBS_SVC_URL the jobs
  // service is on the AgentLab server, the same host as AGENT_LAB_URL (BILLING_SVC_URL etc. point there too), port 8108.
  try {
    const host = new URL(process.env.AGENT_LAB_URL?.trim() || '').hostname
    if (host) return `http://${host}:8108`
  } catch {
    /* fall through */
  }
  return 'http://127.0.0.1:8108'
}

async function jobsFetch(path: string, init?: RequestInit): Promise<unknown> {
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  const res = await fetch(`${jobsBase()}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'x-session-api-key': token } : {}),
      'x-tenant-id': process.env.JOBS_TENANT?.trim() || 'agent-lab',
      ...(init?.headers ?? {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Jobs service failed (${res.status})`)
  return data
}

type RegistryJob = {
  id: string
  name?: string
  state?: string
  current_activity?: string
  result_summary?: string | null
  finish_check_status?: string | null
  spend_actual?: number
  spend_ceiling?: number | null
  queue_position?: number | null
  elapsed_s?: number | null
  artefacts?: unknown
  created_at?: string
  started_at?: string | null
}

function fmtElapsed(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return ''
  const s = Math.max(0, Math.round(sec))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const r = s % 60
  return r ? `${m}m ${r}s` : `${m}m`
}

/** Consumer-language state labels only — registry state names never reach the UI raw. */
function stateLabel(state: string): string {
  switch (state) {
    case 'running': return 'Working'
    case 'verifying': return 'Checking the result'
    case 'needs_input': return 'Needs your answer'
    case 'blocked_approval': return 'Waiting for your OK'
    case 'queued': return 'In line'
    case 'done': return 'Done'
    case 'failed': return 'Could not finish'
    case 'cancelled': return 'Stopped'
    default: return 'Working'
  }
}

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireSiteAccess(_request)
  if (denied) return denied
  try {
    const { id } = await ctx.params
    if (!isConversationId(id)) return Response.json({ error: 'Invalid conversation id' }, { status: 400 })
    const data = (await jobsFetch(`/v1/agent-jobs?conversation_id=${encodeURIComponent(id)}&active=1`)) as {
      items?: RegistryJob[]
      aggregate?: { running?: number; queued?: number; parked?: number; spend_actual?: number; cap?: number }
    }
    const raw = Array.isArray(data.items) ? data.items : []
    const jobs = raw.map((j) => ({
      id: j.id,
      name: typeof j.name === 'string' && j.name.trim() ? j.name.trim() : 'Background job',
      state: String(j.state ?? 'queued'),
      stateLabel: stateLabel(String(j.state ?? 'queued')),
      activity: typeof j.current_activity === 'string' ? j.current_activity : '',
      summary: typeof j.result_summary === 'string' ? j.result_summary : '',
      finishCheck: j.finish_check_status ?? null,
      spend: typeof j.spend_actual === 'number' ? j.spend_actual : 0,
      ceiling: typeof j.spend_ceiling === 'number' ? j.spend_ceiling : null,
      queuePosition: typeof j.queue_position === 'number' ? j.queue_position : null,
      elapsed: fmtElapsed(j.elapsed_s),
      artefacts: Array.isArray(j.artefacts) ? j.artefacts : [],
    }))
    const active = jobs.filter((j) => !['done', 'failed', 'cancelled'].includes(j.state))
    return Response.json({
      jobs,
      active: active.length,
      cap: data.aggregate?.cap ?? 4,
      spendTotal: typeof data.aggregate?.spend_actual === 'number' ? data.aggregate.spend_actual : jobs.reduce((a, j) => a + j.spend, 0),
    })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** Card actions: stop a job, or move a queued job to the front. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireSiteAccess(request)
  if (denied) return denied
  try {
    const { id } = await ctx.params
    if (!isConversationId(id)) return Response.json({ error: 'Invalid conversation id' }, { status: 400 })
    const body = (await request.json().catch(() => ({}))) as { jobId?: string; action?: string; text?: string }
    if (!body.jobId || !['cancel', 'next', 'answer'].includes(String(body.action))) {
      return Response.json({ error: 'jobId and a valid action are required' }, { status: 400 })
    }
    const data = await jobsFetch(`/v1/agent-jobs/${encodeURIComponent(body.jobId)}/${body.action}`, {
      method: 'POST',
      body: JSON.stringify(body.action === 'answer' ? { text: body.text ?? '' } : {}),
    })
    return Response.json(data as Record<string, unknown>)
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
