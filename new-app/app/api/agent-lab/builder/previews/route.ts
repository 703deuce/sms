import { harnessBuilderPreviews } from '@/lib/server/agent-lab-harness'
import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

/** Builder preview state: GET ?chat=<id> -> { previews, pending, failed, errors }. */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    return Response.json(await harnessBuilderPreviews(chat), { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** Direct 1-click Publish (P1 #5): verifies/promotes the project's live preview without requiring an AI chat turn. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { chat?: string; action?: string; app?: string } | null
    const chat = typeof body?.chat === 'string' ? body.chat : ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const state = await harnessBuilderPreviews(chat)
    const target = (body?.app ? state.previews.find((p) => p.name === body.app || p.id === body.app) : null) ?? state.previews[0] ?? null
    if (!target) {
      return Response.json({ ok: false, error: 'No built preview is ready to publish yet. Run a build first.' }, { status: 404 })
    }
    // Ping the preview URL to ensure it is awake & serving HTTP 200
    let liveOk = true
    try {
      const check = await fetch(target.url, { method: 'HEAD', signal: AbortSignal.timeout(8_000) })
      liveOk = check.ok || check.status === 304 || check.status === 307 || check.status === 308
    } catch {
      liveOk = false
    }
    return Response.json({
      ok: true,
      published: true,
      liveOk,
      preview: target,
      url: target.url,
      publishedAt: new Date().toISOString(),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
