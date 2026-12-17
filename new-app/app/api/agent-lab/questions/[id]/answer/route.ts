import { agentLabErrorResponse, runnerJson } from '@/lib/server/agent-lab'
import { clientIp, rateLimit, rateLimitedResponse } from '@/lib/server/agent-lab-rate-limit'
import { answerQuestionText, parseHarnessQuestionId } from '@/lib/server/agent-lab-questions'

export const dynamic = 'force-dynamic'

/** Answer one open question the agent asked (Needs you page): `{ answer: string }`. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!rateLimit(`${clientIp(request)}:question-answer`, 20)) return rateLimitedResponse()
    const { id } = await ctx.params
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return Response.json({ error: 'Invalid question' }, { status: 400 })
    const body = (await request.json().catch(() => ({}))) as { answer?: unknown }
    const answer = String(body.answer ?? '').trim().slice(0, 3000)
    if (!answer) return Response.json({ error: 'Answer required' }, { status: 400 })
    // Dec 16 2026 (P1-3): a question the harness is holding (Agent or Builder chat) is answered right here, so the agent
    // resumes at once; only old runner questions still go to the runner.
    const held = parseHarnessQuestionId(id)
    if (held) {
      const r = answerQuestionText(held.chatId, held.key, answer)
      if (r === 'gone') return Response.json({ error: 'This question was already answered or has expired.' }, { status: 409 })
      if (r === 'bad') return Response.json({ error: 'Please answer this one in the chat.' }, { status: 400 })
      return Response.json({ ok: true })
    }
    const data = await runnerJson<{ ok: boolean }>(`/questions/${encodeURIComponent(id)}/answer`, {
      method: 'POST',
      body: JSON.stringify({ answer }),
    })
    return Response.json({ ok: Boolean(data.ok) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
