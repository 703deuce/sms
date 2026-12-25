import { agentLabErrorResponse, operatorFrontJson } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

/**
 * Live browser takeover (GB-199). When the agent hands its browser to the customer (browser_session action=handoff), this
 * route lets the chat page show that SAME live page and drive it:
 *  - GET  ?conversation=<id>                      -> { waiting, token, reason, expires_in_s, streaming }
 *  - GET  ?stream=1&token=<token>                 -> SSE stream pushing frame/status events as new frames arrive (zero client polling)
 *  - POST { action: 'frame', token, after }       -> newest frame (base64 JPEG) + page url/title, or no frame if unchanged
 *  - POST { action: 'input', token, events }      -> clicks / keys / text / scrolls replayed on the live page
 *  - POST { action: 'done', token }               -> ends the takeover; the agent keeps the signed-in browser and resumes
 * The one-time token is issued per takeover by the agent server and only works while that takeover is waiting.
 */
const UUIDISH = /^[A-Za-z0-9_-]{6,64}$/
const TOKEN = /^[a-f0-9]{48}$/
const ENC = new TextEncoder()

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    if (url.searchParams.get('stream') === '1') {
      const token = url.searchParams.get('token') ?? ''
      if (!TOKEN.test(token)) return Response.json({ error: 'takeover token required' }, { status: 400 })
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
            try { controller.close() } catch { /* already closed */ }
          }
          request.signal.addEventListener('abort', close, { once: true })
          void (async () => {
            let seq = 0
            let lastLive: boolean | null = null
            let lastPing = Date.now()
            while (!closed && !request.signal.aborted) {
              try {
                const d = (await operatorFrontJson('/front/frame', {
                  method: 'POST',
                  body: JSON.stringify({ token, after: seq }),
                })) as { ok?: boolean; seq?: number; frame?: string; meta?: Record<string, unknown>; live?: boolean; state?: string }
                if (closed || request.signal.aborted) break
                if (!d.ok && d.state && d.state !== 'waiting') {
                  send('ended', { state: d.state })
                  break
                }
                const liveNow = !!d.live
                if (d.frame && typeof d.seq === 'number' && d.seq !== seq) {
                  seq = d.seq
                  lastLive = liveNow
                  send('frame', { seq: d.seq, frame: d.frame, meta: d.meta ?? null, live: liveNow })
                  lastPing = Date.now()
                } else if (lastLive !== liveNow) {
                  lastLive = liveNow
                  send('state', { live: liveNow })
                  lastPing = Date.now()
                } else if (Date.now() - lastPing >= 15_000) {
                  send('ping', {})
                  lastPing = Date.now()
                }
              } catch (e) {
                if (closed || request.signal.aborted) break
                send('err', { error: e instanceof Error ? e.message : String(e) })
              }
              await new Promise((r) => setTimeout(r, 250))
            }
            close()
          })()
        },
      })
      return new Response(stream, {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      })
    }
    const conversation = url.searchParams.get('conversation') ?? ''
    if (!UUIDISH.test(conversation)) return Response.json({ error: 'conversation required' }, { status: 400 })
    const d = await operatorFrontJson(`/front/takeover?chat=${encodeURIComponent(conversation)}`)
    return Response.json(d, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    return agentLabErrorResponse(e)
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const action = String(body.action ?? '')
    const token = String(body.token ?? '')
    if (!TOKEN.test(token)) return Response.json({ error: 'takeover token required' }, { status: 400 })
    if (action === 'frame') {
      const after = Number.isFinite(Number(body.after)) ? Number(body.after) : 0
      return Response.json(await operatorFrontJson('/front/frame', { method: 'POST', body: JSON.stringify({ token, after }) }), { headers: { 'Cache-Control': 'no-store' } })
    }
    if (action === 'input') {
      const events = Array.isArray(body.events) ? body.events.slice(0, 50) : []
      return Response.json(await operatorFrontJson('/front/input', { method: 'POST', body: JSON.stringify({ token, events }) }))
    }
    if (action === 'done') return Response.json(await operatorFrontJson('/front/done', { method: 'POST', body: JSON.stringify({ token }) }))
    return Response.json({ error: 'unknown action' }, { status: 400 })
  } catch (e) {
    return agentLabErrorResponse(e)
  }
}
