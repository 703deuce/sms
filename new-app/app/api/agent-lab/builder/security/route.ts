import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderSecurity } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/** Builder item 6: the security check of each app's current version (started on first ask; the result is pushed on the live stream). */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    return Response.json({ apps: await harnessBuilderSecurity(chat) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
