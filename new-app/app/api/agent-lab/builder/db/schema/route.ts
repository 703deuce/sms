import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderFeature } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/
const APP = /^[A-Za-z0-9._-]{1,80}$/

/** BLD-FEAT-003: Built-In Zero-Signup SQLite appdb schema, row counts & migrations. */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams
    const chat = q.get('chat') ?? q.get('projectId') ?? ''
    if (!CHAT_ID.test(chat)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const app = q.get('app') ?? ''
    const qs = APP.test(app) ? `?app=${encodeURIComponent(app)}` : ''
    const data = await harnessBuilderFeature('GET', chat, `/appdb/schema${qs}`)
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
