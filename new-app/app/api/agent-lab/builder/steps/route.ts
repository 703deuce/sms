import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderSteps } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/** Builder History (item 4): the per-step checkpoints of recent runs, newest first, with the files each step changed. */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    return Response.json({ steps: await harnessBuilderSteps(chat) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
