import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import { answerQuestion, pendingQuestions, type PendingQuestion, type QuestionAnswer } from '@/lib/server/agent-lab-questions'

export const dynamic = 'force-dynamic'

const isApproval = (q: PendingQuestion) => q.questions.some((x) => x.intent?.kind === 'approval')

function fromAgentLabServer(req: Request): boolean {
  const ip = (req.headers.get('x-real-ip') || '').trim()
  let host = ''
  try {
    host = new URL(process.env.AGENT_LAB_URL || '').hostname
  } catch {
    host = ''
  }
  return !!ip && !!host && ip === host
}

/** Builder: the questions / plan approvals the agent is waiting on in this project. */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    return Response.json({ questions: pendingQuestions(chat).filter((q) => !isApproval(q)) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** Answer one: `{ chat, key, answer: { answers: [{ id, selected: string[], custom? }] } }`. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { chat?: string; key?: string; answer?: QuestionAnswer }
    const chat = typeof body.chat === 'string' ? body.chat : ''
    const auth = await requireBuilderAccess(req, chat, { requireBuilderProfile: false })
    if (!auth.ok) return auth.response
    if (typeof body.key !== 'string') return Response.json({ error: 'Unknown question' }, { status: 400 })
    const held = pendingQuestions(chat).find((q) => q.key === body.key)
    if (held && isApproval(held) && fromAgentLabServer(req)) return Response.json({ error: 'Only the customer can approve this.' }, { status: 403 })
    const r = answerQuestion(chat, body.key, body.answer as QuestionAnswer)
    if (r === 'gone') return Response.json({ error: 'That question is no longer open.' }, { status: 409 })
    if (r === 'bad') return Response.json({ error: 'Please answer each question.' }, { status: 400 })
    return Response.json({ ok: true })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
