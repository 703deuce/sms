import { after } from 'next/server'
import { buildIsolatedAgentPrefix } from '@/lib/server/agent-lab-agents'
import { harnessBuilderContext, harnessChat, harnessPrompt, harnessUploadFile, isHarnessChat, promptImages } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse, agentLabJson, attachmentNote, readMessageRequest, recordCustomerMessage, runnerJson, saveAttachments, userMessage } from '@/lib/server/agent-lab'
import { requireAgentConversationAccess } from '@/lib/server/agent-lab-workers'
import { planModeForChat } from '@/lib/agent-lab/plan-mode-gate'

export const dynamic = 'force-dynamic'

/** Send Rick's message (JSON `{message}` or multipart with `message` + `files`) to a conversation. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const access = await requireAgentConversationAccess(request, id)
    if (!access.ok) return access.response
    const { message: text, files, context, later, plan } = await readMessageRequest(request)
    if (!text && !files.length) return Response.json({ error: 'Message is required' }, { status: 400 })
    const onHarness = access.chat ? true : await isHarnessChat(id).catch(() => false)
    // A harness chat's folder is private to its customer's user: its attachments are written by the launcher, not the old agent server.
    const saved = files.length ? await saveAttachments(id, files, onHarness ? harnessUploadFile : undefined) : []
    const message = (text || 'Please look at the attached files.') + attachmentNote(saved, { files })
    if (onHarness) {
      // Stock harness chat: straight into its Session's inbox (durable; the request id makes a retried send land once).
      // Attached pictures also go in as native image parts; every file stays in the job folder for the agent's tools.
      const images = await promptImages(files)
      const hMessage = (text || 'Please look at the attached files.') + attachmentNote(saved, { inlineImages: images.length > 0, files })
      // Builder select-and-ask: the context goes in first (hidden note for the agent's next step), so it is there when the message
      // lands; a context the launcher refuses never blocks the message itself. Removed again if the message is not accepted.
      let withContext = false
      if (context) {
        withContext = await harnessBuilderContext(id, context).then((r) => r.queued === true, (e) => {
          console.warn(`[agent-lab] builder context for ${id} not queued: ${e instanceof Error ? e.message : String(e)}`)
          return false
        })
      }
      try {
        const chatMeta = access.chat ?? (await harnessChat(id).catch(() => undefined))
        const agentPrefix = chatMeta?.profile === 'builder' ? '' : await buildIsolatedAgentPrefix(id, chatMeta?.agentId).catch(() => '')
        await harnessPrompt(id, agentPrefix + hMessage, {
          requestId: request.headers.get('x-request-id') ?? undefined,
          images,
          later,
          // P2-16: only a Builder chat may enter plan mode; an Agent Lab ask never does.
          plan: planModeForChat(chatMeta?.profile, plan),
          knownTurn: chatMeta?.turn ?? null,
          reuseWarm: true,
        })
      } catch (err) {
        if (withContext) await harnessBuilderContext(id, null, true).catch(() => undefined)
        throw err
      }
      return Response.json({ ok: true, attachments: saved, context: withContext })
    }
    // Hand the message to the run daemon: it saves it to a spool, delivers it in order through the chat's own queue (so a
    // long agent step cannot make this request time out and look like a dropped message) and starts or continues the run.
    // ecom-audit3: one client id per message. A first try that timed out may still have been queued by the runner, so the
    // retry carries the same id and the runner does not queue it twice; only when both fail does the page post directly.
    const clientId = crypto.randomUUID()
    const toRunner = (timeoutMs: number) =>
      runnerJson<{ queued?: boolean }>('/runs/message', {
        method: 'POST',
        body: JSON.stringify({ conversation_id: id, text: message, client_id: clientId }),
        timeoutMs,
      })
        .then((r) => r.queued === true)
        .catch(() => false)
    let queued = await toRunner(8_000)
    if (!queued) {
      console.warn(`[agent-lab] runner did not take message ${clientId} for ${id} in 8 s; retrying once with the same id`)
      queued = await toRunner(15_000)
    }
    if (!queued) {
      console.warn(`[agent-lab] runner unreachable for message ${clientId} (${id}); saving it directly on the agent server`)
      // Fallback (daemon unreachable): persist first (run: false) so a dropped response never loses the text, then start
      // the turn after this response is sent; if that call fails the message is already in the transcript.
      await agentLabJson(`/api/conversations/${encodeURIComponent(id)}/events`, {
        method: 'POST',
        body: JSON.stringify(userMessage(message, false)),
        timeoutMs: 20_000,
      })
      after(() =>
        agentLabJson(`/api/conversations/${encodeURIComponent(id)}/run`, {
          method: 'POST',
          body: '{}',
          timeoutMs: 20_000,
        }).catch(() => {
          /* already saved */
        }),
      )
    }
    if (text) recordCustomerMessage(id, text)
    return Response.json({ ok: true, attachments: saved })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
