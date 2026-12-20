import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderExportClean } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/
const APP = /^[A-Za-z0-9._-]{1,80}$/

/** BLD-FEAT-005: Clean standalone ZIP download (or ?summary=1 metadata) excluding node_modules/.env/.git and including .env.example + README.md. */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams
    const chat = q.get('chat') ?? q.get('projectId') ?? ''
    const appRaw = q.get('app') ?? ''
    const summary = q.get('summary') === '1' || q.get('summary') === 'true'
    if (!CHAT_ID.test(chat)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const app = APP.test(appRaw) ? appRaw : undefined
    return await harnessBuilderExportClean(chat, app, summary)
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
