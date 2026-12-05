import { harnessChats, harnessVersions } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/** Builder History: the project's real versions (git commits of each app folder), oldest first. */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    if (!CHAT_ID.test(chat)) return Response.json({ error: 'Unknown project' }, { status: 400 })
    const found = (await harnessChats()).find((c) => c.id === chat)
    if (!found || found.profile !== 'builder') return Response.json({ error: 'Unknown project' }, { status: 404 })
    // App folder names go into the restore request the agent runs: only plain names are listed.
    return Response.json({ versions: (await harnessVersions(chat)).filter((v) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(v.app) && /^[0-9a-f]{40}$/.test(v.commit)) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
