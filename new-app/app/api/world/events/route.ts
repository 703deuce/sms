import type { NextRequest } from 'next/server'
import { worldUpstreamBase } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * True streaming SSE proxy to Transovo World (/world/events).
 * Zero polling; aborts upstream immediately when the client disconnects so 100-1,000 concurrent users never leak sockets.
 */
export async function GET(request: NextRequest) {
  const upstreamController = new AbortController()
  const onAbort = () => upstreamController.abort()
  request.signal.addEventListener('abort', onAbort, { once: true })

  let upstreamRes: Response
  try {
    upstreamRes = await fetch(`${worldUpstreamBase()}/world/events`, {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
      cache: 'no-store',
      signal: upstreamController.signal,
    })
  } catch {
    request.signal.removeEventListener('abort', onAbort)
    return new Response('event: error\ndata: {"error":"upstream_unavailable"}\n\n', {
      status: 502,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    })
  }

  if (!upstreamRes.ok || !upstreamRes.body) {
    request.signal.removeEventListener('abort', onAbort)
    upstreamController.abort()
    return new Response('event: error\ndata: {"error":"upstream_error"}\n\n', {
      status: upstreamRes.status || 502,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    })
  }

  const reader = upstreamRes.body.getReader()
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (done) {
          request.signal.removeEventListener('abort', onAbort)
          controller.close()
          return
        }
        if (value) controller.enqueue(value)
      } catch {
        request.signal.removeEventListener('abort', onAbort)
        try {
          controller.close()
        } catch {
          // already closed
        }
      }
    },
    async cancel() {
      request.signal.removeEventListener('abort', onAbort)
      upstreamController.abort()
      try {
        await reader.cancel()
      } catch {
        // ignore
      }
    },
  })

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
