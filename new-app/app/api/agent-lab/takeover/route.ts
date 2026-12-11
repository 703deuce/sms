import { agentLabErrorResponse, operatorFrontJson } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

/**
 * Live browser takeover (GB-199). When the agent hands its browser to the customer (browser_session action=handoff), this
 * route lets the chat page show that SAME live page and drive it:
 *  - GET  ?conversation=<id>                      -> { waiting, token, reason, expires_in_s, streaming }
 *  - POST { action: 'frame', token, after }       -> newest frame (base64 JPEG) + page url/title, or no frame if unchanged
 *  - POST { action: 'input', token, events }      -> clicks / keys / text / scrolls replayed on the live page
 *  - POST { action: 'done', token }               -> ends the takeover; the agent keeps the signed-in browser and resumes
 * The one-time token is issued per takeover by the agent server and only works while that takeover is waiting.
 */
const UUIDISH = /^[A-Za-z0-9_-]{6,64}$/
const TOKEN = /^[a-f0-9]{48}$/

export async function GET(request: Request) {
  try {
    const conversation = new URL(request.url).searchParams.get('conversation') ?? ''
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
