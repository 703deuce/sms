import { planModeForChat } from '@/lib/agent-lab/plan-mode-gate'
import { harness, harnessChats, harnessPrompt, harnessUploadFile, invalidateHarnessChatsCache, noteHarnessChatKnown, promptImages, reasonStatus } from '@/lib/server/agent-lab-harness'
import { buildIsolatedAgentPrefix } from '@/lib/server/agent-lab-agents'
import { cleanThreadTitle } from '@/lib/agent-lab/strip-agent-identity'
import { agentLabErrorResponse, attachmentNote, readMessageRequest, redactSecrets, runnerJson, saveAttachments } from '@/lib/server/agent-lab'
import { agentChatOwnedByPrincipal, requireAgentPrincipal } from '@/lib/server/agent-lab-workers'
export const dynamic = 'force-dynamic'

type ConvInfo = {
  id: string
  title?: string | null
  execution_status?: string
  created_at?: string
  updated_at?: string
  current_model_id?: string | null
  agent?: { llm?: { model?: string | null } | null } | null
  tags?: Record<string, string> | null
}

type QueuedRun = { conversation_id?: string | null; source?: string | null; parent_conversation_id?: string | null; title?: string | null; status?: string; created_at?: string | null }

/**
 * A chat the customer just started is a queued run on the runner for up to a minute before the agent server has its
 * conversation (POST below answers as soon as the run is queued). The agent server's list cannot show it yet, so History
 * missed every new chat. The runner's own run list knows it from the first second: add those, newest first.
 */
function startingChats(known: Set<string>, runs: { items: QueuedRun[] } | null) {
  return (runs?.items ?? [])
    .filter((r) => r.source === 'user' && !r.parent_conversation_id && r.conversation_id && (r.status === 'queued' || r.status === 'starting'))
    .filter((r) => !known.has(String(r.conversation_id).replace(/-/g, '').toLowerCase()))
    .map((r) => ({
      id: String(r.conversation_id),
      title: redactSecrets(cleanThreadTitle(r.title)),
      status: 'running',
      createdAt: r.created_at ?? null,
      updatedAt: r.created_at ?? null,
    }))
}

export async function GET(request: Request) {
  try {
    const auth = await requireAgentPrincipal(request)
    if (!auth.ok) return auth.response
    // Dec 6 2026: the three sources are read in parallel (they were one after another: ~210 + 85 + 220 ms).
    // Dec 11 2026 (Contabo cutover): chats run on the stock harness (launcher :6190). The legacy agent server (:8000) and
    // its run daemon (:8010) are retired and absent on the new server, so their lists are optional: when they are not
    // there the history is the harness list alone, never an error for the whole page.
    const url = new URL(request.url)
    const limitRaw = Number(url.searchParams.get('limit') ?? '')
    // Default to the last 5 chats; Load more fetches 5 more each time (?offset=&limit=5). Older chats can be found with ?q=.
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 50) : 5
    const offsetRaw = Number(url.searchParams.get('offset') ?? '')
    const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.floor(offsetRaw) : 0
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
    // Legacy agent server (:8000) is retired and absent; do not burn latency attempting to connect to it.
    const [runs, harnessList] = await Promise.all([
      runnerJson<{ items: QueuedRun[] }>('/runs', { timeoutMs: 3_000 }).catch(() => null),
      harnessChats().catch(() => []),
    ])
    const harness = harnessList
      // Builder projects (chats started on the Builder page, with a profile) are listed on the Builder page, not in this chat history.
      .filter((c) => !c.profile && agentChatOwnedByPrincipal(c, auth.principal))
      // Titles and state come from each chat's own session log (the harness's own title events), read by the launcher.
      .map((c) => ({ id: c.id, title: redactSecrets(cleanThreadTitle(c.title)), status: reasonStatus(c.turn), createdAt: c.createdAt ?? null, updatedAt: c.updatedAt ?? c.createdAt ?? null }))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    const starting = startingChats(new Set(harness.map((c) => c.id.replace(/-/g, '').toLowerCase())), runs)
    const combined = [...starting, ...harness]
    const allConversations = q ? combined.filter((c) => (c.title || '').toLowerCase().includes(q)) : combined
    const slice = allConversations.slice(offset, offset + limit)
    return Response.json({
      conversations: slice,
      total: allConversations.length,
      hasMore: offset + slice.length < allConversations.length,
      nextOffset: offset + slice.length,
    })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/**
 * Start a conversation on the stock harness (Dec 4 2026): the AgentLab launcher starts the chat's own harness host (one per
 * chat) and the first message becomes its Session's first prompt, sent by this server with the stock client. The page picks
 * the id first so attachments land in /workspace/jobs/<id>/inputs before the agent starts. Answers once the prompt is
 * accepted (the harness queues it durably); the reply streams on the live route.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAgentPrincipal(request)
    if (!auth.ok) return auth.response
    const { message: text, files, timezone, agentId, agentMain, profile, plan } = await readMessageRequest(request)
    if (!text && !files.length) return Response.json({ error: 'Message is required' }, { status: 400 })
    const id = crypto.randomUUID()
    const saved = files.length ? await saveAttachments(id, files, harnessUploadFile) : []
    const images = await promptImages(files)
    const message = (text || 'Please look at the attached files.') + attachmentNote(saved, { inlineImages: images.length > 0, files })
    // The chat runs on the stock harness: its own host (started by the launcher), its own Session; no runner in between.
    // `plan` (approve a plan before building) is a Builder option only. A Builder project is never an agent's main chat
    // (team hand-offs go to the customer's main agent, not to a project).
    const mainFlag = profile === 'builder' ? false : agentMain !== false
    const [agentPrefix, preparedClient] = await Promise.all([
      profile === 'builder' ? Promise.resolve('') : buildIsolatedAgentPrefix(id, agentId).catch(() => ''),
      harness(id, { agentId, main: mainFlag, profile }),
    ])
    await harnessPrompt(id, agentPrefix + message, { agentId, main: mainFlag, profile, timezone, requestId: crypto.randomUUID(), images, plan: planModeForChat(profile, plan), client: preparedClient })
    invalidateHarnessChatsCache()
    noteHarnessChatKnown(id, { agentId, profile })
    return Response.json({ id, runId: null })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
