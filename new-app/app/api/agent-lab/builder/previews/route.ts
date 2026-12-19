import { harnessBuilderPreviews } from '@/lib/server/agent-lab-harness'
import { publishGatewayPreview } from '@/lib/server/agent-lab-preview'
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

/** Direct 1-click Publish: stamps rec.published + alwaysOn in the preview gateway registry and verifies live HTTP 200. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { chat?: string; action?: string; app?: string; slug?: string } | null
    const chat = typeof body?.chat === 'string' ? body.chat : ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const state = await harnessBuilderPreviews(chat)
    const target =
      (body?.app ? state.previews.find((p) => p.name === body.app || p.key === body.app) : null) ??
      state.previews[0] ??
      null
    if (!target) {
      return Response.json({ ok: false, error: 'No built preview is ready to publish yet. Run a build first.' }, { status: 404 })
    }

    const stamped = await publishGatewayPreview({
      key: target.key,
      name: target.name,
      task: chat,
      slug: typeof body?.slug === 'string' ? body.slug : undefined,
      on: body?.action !== 'unpublish',
    })

    const mergedPublished = stamped.ok && stamped.preview?.published ? stamped.preview.published : target.published ?? null
    const liveUrl = mergedPublished?.url || (mergedPublished?.slug ? `https://${mergedPublished.slug}.sites.transovo.ai/` : target.url) || target.url

    let liveOk = true
    if (liveUrl) {
      try {
        const check = await fetch(liveUrl, { method: 'HEAD', signal: AbortSignal.timeout(8_000) })
        liveOk = check.ok || check.status === 304 || check.status === 307 || check.status === 308
      } catch {
        liveOk = false
      }
    }

    return Response.json(
      {
        ok: true,
        published: Boolean(mergedPublished?.at),
        liveOk,
        preview: { ...target, url: liveUrl, published: mergedPublished },
        url: liveUrl,
        publishedAt: mergedPublished?.at ?? null,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
