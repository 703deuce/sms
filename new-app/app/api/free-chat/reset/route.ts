import crypto from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { getOrCreateSession, setSessionCookie } from '@/lib/server/free-chat'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const { session } = getOrCreateSession(request)
  const next = { ...session, chatId: crypto.randomUUID() }
  const res = NextResponse.json({
    chatId: next.chatId,
    used: next.used,
    unlimited: true,
  })
  setSessionCookie(res, next)
  return res
}
