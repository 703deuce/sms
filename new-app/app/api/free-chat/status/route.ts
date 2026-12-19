import { NextResponse, type NextRequest } from 'next/server'
import { getOrCreateSession, setSessionCookie } from '@/lib/server/free-chat'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { session } = getOrCreateSession(request)
  const res = NextResponse.json({
    chatId: session.chatId,
    used: session.used,
    unlimited: true,
  })
  setSessionCookie(res, session)
  return res
}
