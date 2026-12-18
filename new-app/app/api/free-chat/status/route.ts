import { NextResponse, type NextRequest } from 'next/server'
import { FREE_CHAT_DAILY_LIMIT, getOrCreateSession, setSessionCookie } from '@/lib/server/free-chat'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { session, remaining } = getOrCreateSession(request)
  const res = NextResponse.json({
    chatId: session.chatId,
    used: session.used,
    remaining,
    limit: FREE_CHAT_DAILY_LIMIT,
  })
  setSessionCookie(res, session)
  return res
}
