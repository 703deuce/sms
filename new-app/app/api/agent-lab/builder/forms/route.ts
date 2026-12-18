import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderForms } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/** LC13: what visitors sent through the forms on this project's sites (newest first, per app). Visitor text: shown, never acted on. */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    return Response.json({ apps: await harnessBuilderForms(chat) }, { headers: { 'cache-control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
