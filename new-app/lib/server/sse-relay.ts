/**
 * Relay an upstream Server-Sent Events body to the browser without breaking HTTP/2.
 *
 * Why (test pass Dec 6 2026, ERR_HTTP2_PROTOCOL_ERROR on /api/agent-lab/sms/events):
 * - `Connection: keep-alive` is a connection-specific header that HTTP/2 forbids; a proxy that forwards it makes
 *   Chrome reset the stream. We never send it.
 * - Passing `upstream.body` straight through means an upstream hiccup (service restart, socket reset) errors the
 *   response mid-stream, which the edge turns into RST_STREAM (also ERR_HTTP2_PROTOCOL_ERROR). Here an upstream
 *   error ends the stream cleanly, with a `retry:` hint so EventSource reconnects by itself.
 * - A container swap (deploy) or restart used to kill open streams mid-chunk: Traefik then resets the HTTP/2 stream and Chrome reports
 *   ERR_HTTP2_PROTOCOL_ERROR even though nothing else was wrong. On SIGTERM the server now ends each stream cleanly first.
 * - `Content-Encoding: identity`: Traefik's gzip middleware compresses text/event-stream (it only skips responses that already
 *   carry a Content-Encoding); a compressor in the middle of a long-lived stream adds buffering and one more thing to break.
 * - Our own comment ping every 15s keeps idle edges (Traefik/Cloudflare) from cutting a quiet stream.
 */
/** Every open relayed stream, so a shutting-down server can end them cleanly (see instrumentation.ts, which calls
 *  endAllSseStreams on SIGTERM/SIGINT). Shared via globalThis because instrumentation and route handlers are
 *  separate bundles. */
const REGISTRY = Symbol.for('transovo.sse.streams')
function registry(): Set<() => void> {
  const g = globalThis as unknown as Record<symbol, Set<() => void> | undefined>
  return (g[REGISTRY] ??= new Set())
}
/** End every open stream with a proper final chunk + `retry:` so browsers reconnect quietly. Returns how many were open. */
export function endAllSseStreams(): number {
  const all = [...registry()]
  for (const end of all) end()
  return all.length
}

export function relaySse(upstream: Response, req: Request): Response {
  const src = upstream.body
  if (!src) return Response.json({ error: 'live updates unavailable' }, { status: 502 })
  const enc = new TextEncoder()
  let ping: ReturnType<typeof setInterval> | undefined
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let closed = false
  let endNow: () => void = () => {}
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const finish = (retry: boolean) => {
        if (closed) return
        closed = true
        registry().delete(endNow)
        if (ping) clearInterval(ping)
        try {
          if (retry) controller.enqueue(enc.encode('retry: 3000\n\n'))
          controller.close()
        } catch {
          /* already closed */
        }
        reader?.cancel().catch(() => {})
      }
      endNow = () => finish(true)
      registry().add(endNow)
      controller.enqueue(enc.encode('retry: 3000\n: connected\n\n'))
      ping = setInterval(() => {
        try {
          controller.enqueue(enc.encode(': ping\n\n'))
        } catch {
          finish(false)
        }
      }, 15_000)
      req.signal.addEventListener('abort', () => finish(false), { once: true })
      reader = src.getReader()
      ;(async () => {
        try {
          for (;;) {
            const { done, value } = await reader!.read()
            if (done || closed) break
            if (value) controller.enqueue(value)
          }
        } catch {
          /* upstream dropped: end cleanly instead of erroring the HTTP/2 stream */
        }
        finish(true)
      })()
    },
    cancel() {
      closed = true
      registry().delete(endNow)
      if (ping) clearInterval(ping)
      reader?.cancel().catch(() => {})
    },
  })
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Content-Encoding': 'identity', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' },
  })
}
