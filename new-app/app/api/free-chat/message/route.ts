import type { NextRequest } from 'next/server'
import {
  FREE_CHAT_DAILY_LIMIT,
  FREE_CHAT_MAX_CHARS,
  getOrCreateSession,
  recordTurnUsage,
  setSessionCookie,
  streamFreeChatTurn,
} from '@/lib/server/free-chat'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const ENC = new TextEncoder()

export async function POST(request: NextRequest) {
  const { session, ip, remaining } = getOrCreateSession(request)

  let body: { message?: unknown } = {}
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const raw = typeof body.message === 'string' ? body.message.trim() : ''
  if (!raw) {
    return Response.json({ error: 'Please enter a message.' }, { status: 400 })
  }
  if (raw.length > FREE_CHAT_MAX_CHARS) {
    return Response.json(
      { error: `Message is too long (max ${FREE_CHAT_MAX_CHARS} characters in free chat).` },
      { status: 400 },
    )
  }

  if (remaining <= 0) {
    const res = Response.json(
      {
        error: 'You have used all 5 free messages for today. Sign up to unlock unlimited Chat, the autonomous Agent, Builder, and Security.',
        code: 'RATE_LIMITED',
        remaining: 0,
        limit: FREE_CHAT_DAILY_LIMIT,
      },
      { status: 429 },
    )
    setSessionCookie(res, session)
    return res
  }

  const { session: updatedSession, remaining: nextRemaining } = recordTurnUsage(session, ip)

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false
      const send = (event: string, data: unknown) => {
        if (closed) return
        try {
          controller.enqueue(ENC.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch {
          closed = true
        }
      }
      const close = () => {
        if (closed) return
        closed = true
        clearInterval(keepalive)
        if (deltaTimer) clearTimeout(deltaTimer)
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }

      const keepalive = setInterval(() => send('ping', {}), 15_000)

      let pendingDelta: string | null = null
      let deltaTimer: ReturnType<typeof setTimeout> | undefined
      const flushDelta = () => {
        deltaTimer = undefined
        if (pendingDelta !== null) {
          send('delta', { text: pendingDelta })
          pendingDelta = null
        }
      }

      send('meta', {
        chatId: updatedSession.chatId,
        used: updatedSession.used,
        remaining: nextRemaining,
        limit: FREE_CHAT_DAILY_LIMIT,
      })

      void streamFreeChatTurn({
        chatId: updatedSession.chatId,
        message: raw,
        signal: request.signal,
        onActivity: (activity) => send('activity', activity),
        onSources: (sources) => send('sources', { sources }),
        onImages: (images) => send('images', { images }),
        onDelta: (fullText) => {
          pendingDelta = fullText
          if (!deltaTimer) deltaTimer = setTimeout(flushDelta, 45)
        },
      })
        .then((result) => {
          flushDelta()
          send('done', {
            text: result.text,
            sources: result.sources,
            images: result.images,
            elapsedMs: result.elapsedMs,
            used: updatedSession.used,
            remaining: nextRemaining,
            limit: FREE_CHAT_DAILY_LIMIT,
          })
          close()
        })
        .catch((err) => {
          flushDelta()
          const msg = err instanceof Error ? err.message : 'Something went wrong.'
          console.error('[free-chat] turn error:', msg)
          send('error', { message: 'Could not complete that answer right now. Please try again.' })
          close()
        })
    },
  })

  const res = new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
  setSessionCookie(res, updatedSession)
  return res
}
