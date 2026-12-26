import { timingSafeEqual } from 'node:crypto'
import { postResponsibilityUpdateToSlack } from '@/lib/server/slack/deliver'
import { publicAppOrigin, resolveSlackCustomer } from '@/lib/server/slack/store'

export const dynamic = 'force-dynamic'

function hasInternalKey(request: Request): boolean {
  const expected = process.env.AGENT_LAB_TOKEN?.trim()
  const provided = request.headers.get('x-session-api-key')?.trim()
  if (!expected || !provided) return false
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    customerId?: unknown
    agentId?: unknown
    projectSlug?: unknown
    title?: unknown
    summary?: unknown
    conversationId?: unknown
  } | null

  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  let customerId = ''
  if (hasInternalKey(request) && typeof body.customerId === 'string' && body.customerId.trim()) {
    customerId = body.customerId.trim()
  } else {
    const auth = await resolveSlackCustomer(request)
    if (!auth.ok) return auth.response
    customerId = auth.customerId
  }

  const agentId = String(body.agentId ?? '').trim()
  const summary = String(body.summary ?? '').trim()
  if (!agentId || !summary) {
    return Response.json({ error: 'agentId and summary are required' }, { status: 400 })
  }

  const result = await postResponsibilityUpdateToSlack({
    customerId,
    agentId,
    projectSlug: typeof body.projectSlug === 'string' ? body.projectSlug.trim() || null : null,
    title: typeof body.title === 'string' ? body.title : 'Responsibility update',
    summary,
    conversationId: typeof body.conversationId === 'string' ? body.conversationId.trim() || null : null,
    appOrigin: publicAppOrigin(request),
  })

  return Response.json({ ok: true, ...result })
}
