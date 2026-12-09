import { harnessChats } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import { answerQuestion, pendingQuestions, type PendingQuestion, type QuestionAnswer } from '@/lib/server/agent-lab-questions'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

async function builderChat(chat: string | null): Promise<string | null> {
  if (!chat || !CHAT_ID.test(chat)) return null
  const found = (await harnessChats()).find((c) => c.id === chat)
  return found?.profile === 'builder' ? chat : null
}

/** Any AgentLab chat: approval cards (Dec 8 2026) are held for every chat, not only Builder projects. */
async function anyChat(chat: string | null): Promise<string | null> {
  if (!chat || !CHAT_ID.test(chat)) return null
  return (await harnessChats()).some((c) => c.id === chat) ? chat : null
}

const isApproval = (q: PendingQuestion) => q.questions.some((x) => x.intent?.kind === 'approval')

/**
 * An approval is the customer's act: it is never listed by GET (cards reach the page on its live stream only), and an
 * answer that comes from the AgentLab server itself (where every agent's own network traffic leaves from) is refused.
 * The client address is the one the front proxy (Traefik) sets in x-real-ip.
 */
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

/** Builder: the questions / plan approvals the agent is waiting on in this project (held by its harness connection). */
export async function GET(req: Request) {
  try {
    const chat = await builderChat(new URL(req.url).searchParams.get('chat'))
    if (!chat) return Response.json({ error: 'Unknown project' }, { status: 404 })
    return Response.json({ questions: pendingQuestions(chat).filter((q) => !isApproval(q)) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** Answer one: `{ chat, key, answer: { answers: [{ id, selected: string[], custom? }] } }`. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { chat?: string; key?: string; answer?: QuestionAnswer }
    const chat = await anyChat(body.chat ?? null)
    if (!chat || typeof body.key !== 'string') return Response.json({ error: 'Unknown project' }, { status: 404 })
    const held = pendingQuestions(chat).find((q) => q.key === body.key)
    // Non-approval questions stay Builder-only, as before.
    if (held && !isApproval(held) && !(await builderChat(chat))) return Response.json({ error: 'Unknown project' }, { status: 404 })
    if (held && isApproval(held) && fromAgentLabServer(req)) return Response.json({ error: 'Only the customer can approve this.' }, { status: 403 })
    const r = answerQuestion(chat, body.key, body.answer as QuestionAnswer)
    if (r === 'gone') return Response.json({ error: 'That question is no longer open.' }, { status: 409 })
    if (r === 'bad') return Response.json({ error: 'Please answer each question.' }, { status: 400 })
    return Response.json({ ok: true })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
