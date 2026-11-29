import { agentLabErrorResponse, voiceFetch } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/** One chat bubble read aloud (Kokoro, voice af_heart). Body `{ text, part }`; returns MP3 for that part and `X-Parts` (how many parts the bubble has). */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { text?: unknown; part?: unknown } | null
    const text = typeof body?.text === 'string' ? body.text : ''
    const part = Number.isInteger(body?.part) ? (body?.part as number) : 0
    if (!text.trim()) return Response.json({ error: 'Nothing to read aloud' }, { status: 400 })
    if (text.length > 60_000) return Response.json({ error: 'This message is too long to read aloud' }, { status: 413 })
    const res = await voiceFetch('/voice/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, part }), timeoutMs: 110_000 })
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      return Response.json({ error: data.error || 'Could not read this message aloud' }, { status: res.status >= 500 ? 502 : res.status })
    }
    return new Response(res.body, {
      headers: {
        'Content-Type': 'audio/mpeg',
        'X-Parts': res.headers.get('X-Parts') || '1',
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
