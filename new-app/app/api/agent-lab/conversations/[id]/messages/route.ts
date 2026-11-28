import { after } from 'next/server'
import { agentLabErrorResponse, agentLabJson, attachmentNote, isConversationId, readMessageRequest, recordCustomerMessage, runnerJson, saveAttachments, userMessage } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

/** Send Rick's message (JSON `{message}` or multipart with `message` + `files`) to a conversation. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    if (!isConversationId(id)) return Response.json({ error: 'Invalid conversation id' }, { status: 400 })
    const { message: text, files } = await readMessageRequest(request)
    if (!text && !files.length) return Response.json({ error: 'Message is required' }, { status: 400 })
    const saved = files.length ? await saveAttachments(id, files) : []
    const message = (text || 'Please look at the attached files.') + attachmentNote(saved)
    // Hand the message to the run daemon: it saves it to a spool, delivers it in order through the chat's own queue (so a
    // long agent step cannot make this request time out and look like a dropped message) and starts or continues the run.
    const queued = await runnerJson<{ queued?: boolean }>('/runs/message', {
      method: 'POST',
      body: JSON.stringify({ conversation_id: id, text: message }),
      timeoutMs: 8_000,
    })
      .then((r) => r.queued === true)
      .catch(() => false)
    if (!queued) {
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
