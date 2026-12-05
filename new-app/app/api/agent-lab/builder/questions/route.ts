import { harnessChats } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import { answerQuestion, pendingQuestions, type QuestionAnswer } from '@/lib/server/agent-lab-questions'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

async function builderChat(chat: string | null): Promise<string | null> {
  if (!chat || !CHAT_ID.test(chat)) return null
  const found = (await harnessChats()).find((c) => c.id === chat)
  return found?.profile === 'builder' ? chat : null
}

/** Builder: the questions / plan approvals the agent is waiting on in this project (held by its harness connection). */
export async function GET(req: Request) {
  try {
    const chat = await builderChat(new URL(req.url).searchParams.get('chat'))
    if (!chat) return Response.json({ error: 'Unknown project' }, { status: 404 })
    return Response.json({ questions: pendingQuestions(chat) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** Answer one: `{ chat, key, answer: { answers: [{ id, selected: string[], custom? }] } }`. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { chat?: string; key?: string; answer?: QuestionAnswer }
    const chat = await builderChat(body.chat ?? null)
    if (!chat || typeof body.key !== 'string') return Response.json({ error: 'Unknown project' }, { status: 404 })
    const r = answerQuestion(chat, body.key, body.answer as QuestionAnswer)
    if (r === 'gone') return Response.json({ error: 'That question is no longer open.' }, { status: 409 })
    if (r === 'bad') return Response.json({ error: 'Please answer each question.' }, { status: 400 })
    return Response.json({ ok: true })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
