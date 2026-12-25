import type { NextRequest } from 'next/server'
import {
  deriveScopedChatId,
  getOrCreateSession,
  isValidUuid,
  setSessionCookie,
  streamFreeChatRecover,
} from '@/lib/server/free-chat'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

const ENC = new TextEncoder()

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { chatId?: unknown } | null
  const { session } = getOrCreateSession(request)
  const clientChatId = typeof body?.chatId === 'string' && isValidUuid(body.chatId) ? body.chatId.trim().toLowerCase() : null
  if (!clientChatId) {
    return Response.json({ error: 'Missing chat id.' }, { status: 400 })
  }
  const scopedHarnessChatId = deriveScopedChatId(session.vid, clientChatId)

  const streamAbort = new AbortController()
  const onReqAbort = () => streamAbort.abort()
  request.signal.addEventListener('abort', onReqAbort, { once: true })

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false
      const send = (event: string, data: unknown) => {
        if (closed) return
        try {
          controller.enqueue(ENC.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch {
          closed = true
          streamAbort.abort()
        }
      }

      const pingIntervalHandle = setInterval(() => send('ping', {}), 10_000)

      const close = () => {
        if (closed) return
        closed = true
        clearInterval(pingIntervalHandle)
        request.signal.removeEventListener('abort', onReqAbort)
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }

      void streamFreeChatRecover({
        chatId: scopedHarnessChatId,
        signal: streamAbort.signal,
        onActivity: (activity) => send('activity', activity),
        onDelta: (fullText) => send('delta', { text: fullText }),
        onSources: (sources, citations) => send('sources', { sources, citations }),
      })
        .then((result) => {
          send('done', {
            text: result.text,
            stillRunning: result.stillRunning,
            sources: result.sources,
            citations: result.citations,
          })
          close()
        })
        .catch(() => {
          send('error', { message: 'Could not recover that answer right now.' })
          close()
        })
    },
    cancel() {
      streamAbort.abort()
      request.signal.removeEventListener('abort', onReqAbort)
    },
  })

  const res = new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive', // pragma: allowlist secret
      'X-Accel-Buffering': 'no',
    },
  })
  setSessionCookie(res, session)
  return res
}