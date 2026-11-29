import { AgentLabError, agentLabErrorResponse, agentLabJson, listConversationEvents, redactSecrets, runnerJson, toAgentLabItems } from '@/lib/server/agent-lab'
import { conversationModel } from '@/lib/server/agent-lab-models'
import { linkifyAgentFiles } from '@/lib/server/agent-lab-files'

export const dynamic = 'force-dynamic'

/**
 * The agent server stamps an event when it is CREATED but stores it when it is DONE, so a slow reply can be saved after
 * events that carry later stamps (an injected job result, hook events). Asking only for `timestamp >= newest seen`
 * then skipped it until a page reload. Ask for a trailing window instead; the client already drops items it has.
 */
const OVERLAP_MS = 180_000
function earlier(ts: string | null): string | null {
  if (!ts) return null
  const zoned = /[zZ]|[+-]\d\d:?\d\d$/.test(ts)
  const ms = Date.parse(zoned ? ts : `${ts}Z`)
  if (!Number.isFinite(ms)) return ts
  const iso = new Date(ms - OVERLAP_MS).toISOString()
  return zoned ? iso : iso.replace('Z', '')
}

type ReminderNote = { id: number; kind: string; title: string; created_at: string }

/** The agent server stamps events in its own zone (America/New_York, no offset); reminders are stored in UTC. */
function serverLocal(isoUtc: string): string {
  const d = new Date(isoUtc)
  if (Number.isNaN(d.getTime())) return isoUtc
  const s = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(d)
  return `${s.replace(' ', 'T')}.000000`
}

/**
 * chattest-batch 2026-11-28: a reminder fired (routine_fires + notification 560 at 7:13 PM ET) but only reached the
 * notifications bell; the chat it was set from never showed it. The chat now shows its own reminders as agent messages.
 */
async function reminderItems(id: string, sinceLocal: string | null) {
  const data = await runnerJson<{ items: ReminderNote[] }>(`/notifications?conversation_id=${encodeURIComponent(id)}&kinds=reminder`, { timeoutMs: 5_000 }).catch(() => null)
  return (data?.items ?? [])
    .map((n) => ({
      id: `note-${n.id}`,
      ts: serverLocal(n.created_at),
      type: 'message' as const,
      role: 'agent' as const,
      text: redactSecrets(/^late reminder/i.test(n.title) ? `\u23F0 ${n.title}` : `\u23F0 Reminder: ${n.title}`),
    }))
    .filter((n) => !sinceLocal || n.ts >= sinceLocal)
}

type RunnerRunRow = { conversation_id?: string | null; status?: string; error?: string | null }

/**
 * A chat the page just created exists as a queued run before the agent server has its conversation (starting the agent
 * can take a minute). Report that as "queued/running with nothing yet" instead of a 404, and a failed start plainly.
 */
async function notStartedYet(id: string, since: string | null) {
  const runs = await runnerJson<{ items: RunnerRunRow[] }>('/runs', { timeoutMs: 8_000 }).catch(() => null)
  const key = id.replace(/-/g, '').toLowerCase()
  const run = runs?.items.find((r) => String(r.conversation_id ?? '').replace(/-/g, '').toLowerCase() === key)
  if (!run) return null
  const base = { id, title: 'New conversation', model: null, lastTs: since }
  if (run.status === 'queued' || run.status === 'starting' || run.status === 'running') {
    return { ...base, status: run.status === 'running' ? 'running' : 'queued', items: [] }
  }
  if (run.status === 'failed') {
    return {
      ...base,
      status: 'failed',
      items: [{ id: `start-failed-${key}`, ts: new Date().toISOString(), type: 'error', text: 'This chat could not start. Please send your message again.', isError: true }],
    }
  }
  return null
}

/** Conversation status plus chat items; `?since=<ISO timestamp>` returns events newer than it (minus a safety window). */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const since = new URL(request.url).searchParams.get('since')
    let info: { title?: string | null; execution_status?: string; stats?: any; current_model_id?: string | null; agent?: { llm?: { model?: string | null } | null } | null }
    let events: Awaited<ReturnType<typeof listConversationEvents>>
    try {
      ;[info, events] = await Promise.all([
        agentLabJson<{ title?: string | null; execution_status?: string; stats?: any; current_model_id?: string | null; agent?: { llm?: { model?: string | null } | null } | null }>(`/api/conversations/${encodeURIComponent(id)}`),
        listConversationEvents(id, earlier(since)),
      ])
    } catch (err) {
      if (err instanceof AgentLabError && err.status === 404) {
        const pre = await notStartedYet(id, since)
        if (pre) return Response.json(pre)
      }
      throw err
    }
    const lastTs = events.length ? String(events[events.length - 1].timestamp ?? '') : since
    // Agent replies: a file the agent names by its job-folder path becomes an opaque download link with a plain title.
    const items: Array<Record<string, any>> = toAgentLabItems(events).map((i) =>
      i.type === 'message' && i.role === 'agent' ? { ...i, text: linkifyAgentFiles(i.text, id) } : i,
    )
    const notes = await reminderItems(id, earlier(since))
    for (const n of notes) {
      const at = items.findIndex((i) => String(i.ts ?? '') > n.ts)
      if (at < 0) items.push(n)
      else items.splice(at, 0, n)
    }
    return Response.json({
      id,
      title: redactSecrets(info.title || 'New conversation'),
      status: info.execution_status ?? 'idle',
      model: conversationModel(info),
      lastTs,
      items,
    })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
