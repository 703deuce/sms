import { harnessBuilderSecrets, harnessChats } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/
const APP = /^[A-Za-z0-9._-]{1,80}$/
const NAME = /^[A-Z][A-Z0-9_]{0,63}$/

/**
 * Builder Secrets: POST {chat, app, action: list|set|delete, name?, value?}. The launcher writes out/<app>/.env as the customer's
 * user and answers with secret NAMES only; values never come back, are never logged, and never reach the chat.
 */
export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => null)) as { chat?: string; app?: string; action?: string; name?: string; value?: string } | null
    if (!b || typeof b.chat !== 'string' || !CHAT_ID.test(b.chat)) return Response.json({ error: 'Unknown project' }, { status: 400 })
    const found = (await harnessChats()).find((c) => c.id === b.chat)
    if (!found || found.profile !== 'builder') return Response.json({ error: 'Unknown project' }, { status: 404 })
    if (typeof b.app !== 'string' || !APP.test(b.app)) return Response.json({ error: 'Unknown app' }, { status: 400 })
    const action = b.action === 'set' || b.action === 'delete' ? b.action : 'list'
    if (action !== 'list' && (typeof b.name !== 'string' || !NAME.test(b.name))) return Response.json({ error: 'Use a name like STRIPE_KEY: capital letters, digits and _' }, { status: 400 })
    if (action === 'set' && (typeof b.value !== 'string' || !b.value || b.value.length > 4000 || /[\r\n\0]/.test(b.value))) return Response.json({ error: 'The value must be one line, up to 4000 characters' }, { status: 400 })
    const r = await harnessBuilderSecrets(b.chat, { app: b.app, action, ...(action !== 'list' ? { name: b.name } : {}), ...(action === 'set' ? { value: b.value } : {}) })
    return Response.json({ ok: r.ok ?? true, secrets: r.secrets ?? [] })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
