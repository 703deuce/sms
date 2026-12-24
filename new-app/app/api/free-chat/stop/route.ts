import type { NextRequest } from 'next/server'
import {
  cancelFreeChatHarnessTurn,
  deriveScopedChatId,
  getOrCreateSession,
  isValidUuid,
  setSessionCookie,
} from '@/lib/server/free-chat'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { chatId?: unknown } | null
  const { session } = getOrCreateSession(request)
  const clientChatId = typeof body?.chatId === 'string' && isValidUuid(body.chatId) ? body.chatId.trim().toLowerCase() : null
  if (!clientChatId) {
    return Response.json({ error: 'Missing chat id.' }, { status: 400 })
  }
  const scopedHarnessChatId = deriveScopedChatId(session.vid, clientChatId)
  await cancelFreeChatHarnessTurn(scopedHarnessChatId)
  const res = Response.json({ ok: true })
  setSessionCookie(res, session)
  return res
}