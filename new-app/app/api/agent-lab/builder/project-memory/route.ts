import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessProjectMemory } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/** Builder item 7: the notes the agent keeps about this project (read-only here; the customer asks the agent to change them). */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    return Response.json({ notes: await harnessProjectMemory(chat) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
