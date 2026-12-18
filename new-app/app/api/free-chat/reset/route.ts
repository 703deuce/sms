import crypto from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { FREE_CHAT_DAILY_LIMIT, getOrCreateSession, setSessionCookie } from '@/lib/server/free-chat'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const { session, remaining } = getOrCreateSession(request)
  const next = { ...session, chatId: crypto.randomUUID() }
  const res = NextResponse.json({
    chatId: next.chatId,
    used: next.used,
    remaining,
    limit: FREE_CHAT_DAILY_LIMIT,
  })
  setSessionCookie(res, next)
  return res
}
