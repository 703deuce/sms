import { agentLabErrorResponse, voiceFetch } from '@/lib/server/agent-lab'
import { requireSiteAccess } from '@/lib/site-access'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

const MAX_BYTES = 25 * 1024 * 1024

/** A recording from the chat's mic button (raw audio body) -> its words, via Whisper on the agent server. The page then sends the words like typed text. */
export async function POST(request: Request) {
  const denied = await requireSiteAccess(request)
  if (denied) return denied
  try {
    const audio = await request.arrayBuffer()
    if (!audio.byteLength) return Response.json({ error: 'The recording was empty' }, { status: 400 })
    if (audio.byteLength > MAX_BYTES) return Response.json({ error: 'The recording is too long' }, { status: 413 })
    const res = await voiceFetch('/voice/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': request.headers.get('content-type') || 'audio/webm' },
      body: audio,
      timeoutMs: 170_000,
    })
    const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string }
    if (!res.ok) return Response.json({ error: data.error || 'Could not turn the recording into text' }, { status: res.status >= 500 ? 502 : res.status })
    return Response.json({ text: String(data.text ?? '').trim() })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
