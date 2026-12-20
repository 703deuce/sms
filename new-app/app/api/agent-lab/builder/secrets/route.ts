import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { harnessBuilderFeature } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/
const APP = /^[A-Za-z0-9._-]{1,80}$/
const NAME = /^[A-Z][A-Z0-9_]{0,63}$/

/**
 * BLD-FEAT-002: Builder API Keys & Secrets Vault.
 * AES-256-GCM encrypted at rest in launcher-rs; works even before a preview exists; GET never returns plaintext values.
 */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams
    const chat = q.get('chat') ?? q.get('projectId') ?? ''
    if (!CHAT_ID.test(chat)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const data = await harnessBuilderFeature('GET', chat, '/vault')
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

async function handleMutation(req: Request, defaultAction: 'list' | 'set' | 'rotate' | 'delete') {
  const b = (await req.json().catch(() => null)) as {
    chat?: string; projectId?: string; app?: string; action?: string;
    name?: string; value?: string; env?: 'preview' | 'production' | 'both'; isPublic?: boolean
  } | null
  const chat = typeof b?.chat === 'string' ? b.chat : typeof b?.projectId === 'string' ? b.projectId : ''
  if (!CHAT_ID.test(chat)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
  const auth = await requireBuilderAccess(req, chat)
  if (!auth.ok) return auth.response
  const app = typeof b?.app === 'string' && APP.test(b.app) ? b.app : undefined
  const action =
    b?.action === 'set' || b?.action === 'rotate' || b?.action === 'delete' || b?.action === 'list'
      ? b.action
      : defaultAction
  if (action !== 'list' && (typeof b?.name !== 'string' || !NAME.test(b.name))) {
    return Response.json({ ok: false, error: 'Use a name like STRIPE_KEY: capital letters, digits and _' }, { status: 400 })
  }
  if ((action === 'set' || action === 'rotate') && (typeof b?.value !== 'string' || !b.value || b.value.length > 4000 || /[\r\n\0]/.test(b.value))) {
    return Response.json({ ok: false, error: 'The value must be one line, up to 4000 characters' }, { status: 400 })
  }
  const data = await harnessBuilderFeature('POST', chat, '/vault', {
    action,
    ...(app ? { app } : {}),
    ...(b?.name ? { name: b.name } : {}),
    ...(b?.value ? { value: b.value } : {}),
    ...(b?.env ? { env: b.env } : {}),
    ...(typeof b?.isPublic === 'boolean' ? { isPublic: b.isPublic } : {}),
  })
  return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: Request) {
  try { return await handleMutation(req, 'list') } catch (err) { return agentLabErrorResponse(err) }
}
export async function PATCH(req: Request) {
  try { return await handleMutation(req, 'rotate') } catch (err) { return agentLabErrorResponse(err) }
}
export async function DELETE(req: Request) {
  try { return await handleMutation(req, 'delete') } catch (err) { return agentLabErrorResponse(err) }
}
