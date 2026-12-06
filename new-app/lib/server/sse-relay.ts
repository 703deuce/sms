/**
 * Relay an upstream Server-Sent Events body to the browser without breaking HTTP/2.
 *
 * Why (test pass Dec 6 2026, ERR_HTTP2_PROTOCOL_ERROR on /api/agent-lab/sms/events):
 * - `Connection: keep-alive` is a connection-specific header that HTTP/2 forbids; a proxy that forwards it makes
 *   Chrome reset the stream. We never send it.
 * - Passing `upstream.body` straight through means an upstream hiccup (service restart, socket reset) errors the
 *   response mid-stream, which the edge turns into RST_STREAM (also ERR_HTTP2_PROTOCOL_ERROR). Here an upstream
 *   error ends the stream cleanly, with a `retry:` hint so EventSource reconnects by itself.
 * - Our own comment ping every 15s keeps idle edges (Traefik/Cloudflare) from cutting a quiet stream.
 */
export function relaySse(upstream: Response, req: Request): Response {
  const src = upstream.body
  if (!src) return Response.json({ error: 'live updates unavailable' }, { status: 502 })
  const enc = new TextEncoder()
  let ping: ReturnType<typeof setInterval> | undefined
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let closed = false
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const finish = (retry: boolean) => {
        if (closed) return
        closed = true
        if (ping) clearInterval(ping)
        try {
          if (retry) controller.enqueue(enc.encode('retry: 3000\n\n'))
          controller.close()
        } catch {
          /* already closed */
        }
        reader?.cancel().catch(() => {})
      }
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
      if (ping) clearInterval(ping)
      reader?.cancel().catch(() => {})
    },
  })
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' },
  })
}
