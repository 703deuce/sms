import { harnessBuilderSeo, harnessChats } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/
const APP = /^[A-Za-z0-9._-]{1,80}$/

/** Builder SEO screen: POST {chat, app} -> { url, ok[], warn[], bad[] }, the SEO / share-card check run against the app's live address. */
export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => null)) as { chat?: string; app?: string } | null
    if (!b || typeof b.chat !== 'string' || !CHAT_ID.test(b.chat)) return Response.json({ error: 'Unknown project' }, { status: 400 })
    const found = (await harnessChats()).find((c) => c.id === b.chat)
    if (!found || found.profile !== 'builder') return Response.json({ error: 'Unknown project' }, { status: 404 })
    if (typeof b.app !== 'string' || !APP.test(b.app)) return Response.json({ error: 'Unknown app' }, { status: 400 })
    return Response.json(await harnessBuilderSeo(b.chat, b.app), { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
