import { harnessBuilderExport, harnessChats } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/
const APP = /^[A-Za-z0-9._-]{1,80}$/

/** Builder "Download code": GET ?chat&app = zip of the app's latest saved version (.env never included). */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams
    const chat = q.get('chat') ?? ''
    const app = q.get('app') ?? ''
    if (!CHAT_ID.test(chat) || !APP.test(app)) return Response.json({ error: 'Unknown project' }, { status: 400 })
    const found = (await harnessChats()).find((c) => c.id === chat)
    if (!found || found.profile !== 'builder') return Response.json({ error: 'Unknown project' }, { status: 404 })
    return await harnessBuilderExport(chat, app)
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
