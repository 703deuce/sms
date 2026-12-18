import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessSelfCheck } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/** Builder item 12: screenshots the agent took while checking its work in the live preview (Self-check on). */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    return Response.json({ shots: await harnessSelfCheck(chat) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
