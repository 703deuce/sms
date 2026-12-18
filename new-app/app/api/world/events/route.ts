import type { NextRequest } from 'next/server'
import { worldUpstreamBase } from '@/lib/server/world-upstream'
import { relaySse } from '@/lib/server/sse-relay'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * True streaming SSE proxy to Transovo World (/world/events).
 * Zero polling; uses relaySse so client disconnects and graceful SIGTERM shutdowns
 * abort upstream immediately and never leak sockets under 100-1,000 concurrent users.
 */
export async function GET(request: NextRequest) {
  let upstreamRes: Response
  try {
    upstreamRes = await fetch(`${worldUpstreamBase()}/world/events`, {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
      cache: 'no-store',
      signal: request.signal,
    })
  } catch {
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
    return new Response('event: error\ndata: {"error":"upstream_error"}\n\n', {
      status: upstreamRes.status || 502,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    })
  }

  return relaySse(upstreamRes, request)
}
