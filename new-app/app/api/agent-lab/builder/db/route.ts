import { harnessAppDb, harnessChats } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/** Builder Database pane: the tables and first rows of a Builder project's own app databases (read-only). */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    if (!CHAT_ID.test(chat)) return Response.json({ error: 'Unknown project' }, { status: 400 })
    const found = (await harnessChats()).find((c) => c.id === chat)
    if (!found || found.profile !== 'builder') return Response.json({ error: 'Unknown project' }, { status: 404 })
    return Response.json({ dbs: await harnessAppDb(chat) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
