import { HISTORY_PAGE_LIMIT, INITIAL_HISTORY_LIMIT, harnessHistory, isHarnessChat } from '@/lib/server/agent-lab-harness'
import { cleanThreadTitle } from '@/lib/agent-lab/strip-agent-identity'
import { AgentLabError, agentLabErrorResponse, agentLabJson, listConversationEvents, redactSecrets, runnerJson, toAgentLabItems } from '@/lib/server/agent-lab'
import { conversationModel } from '@/lib/server/agent-lab-models'
import { linkifyAgentFiles } from '@/lib/server/agent-lab-files'
import { earlier, reminderItems } from '@/lib/server/agent-lab-reminders'
import { requireAgentConversationAccess } from '@/lib/server/agent-lab-workers'

export const dynamic = 'force-dynamic'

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
    const access = await requireAgentConversationAccess(request, id)
    if (!access.ok) return access.response
    const url = new URL(request.url)
    const since = url.searchParams.get('since')
    const beforeSeqRaw = Number(url.searchParams.get('beforeSeq') ?? '')
    const beforeSeq = Number.isFinite(beforeSeqRaw) && beforeSeqRaw > 0 ? Math.floor(beforeSeqRaw) : undefined
    const limitRaw = Number(url.searchParams.get('limit') ?? '')
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 1000) : (beforeSeq ? HISTORY_PAGE_LIMIT : INITIAL_HISTORY_LIMIT)
    // Reuse access.chat already fetched by requireAgentConversationAccess instead of doing duplicate harnessChatById/isHarnessChat lookups.
    if (access.chat || (await isHarnessChat(id).catch(() => false))) {
      const h = await harnessHistory(id, { limit, beforeSeq, chat: access.chat })
      // Files the agent made arrive as `files` items from its own `present` calls (see harnessItems); reply text is not rewritten.
      return Response.json({
        id,
        title: redactSecrets(cleanThreadTitle(h.title)),
        status: h.status,
        model: 'muse-ember-1.1',
        lastTs: h.lastTs,
        items: h.items,
        queued: h.queued,
        hasMore: h.hasMore,
        firstSeq: h.firstSeq,
      })
    }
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
      title: redactSecrets(cleanThreadTitle(info.title)),
      status: info.execution_status ?? 'idle',
      model: conversationModel(info),
      lastTs,
      items,
    })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
