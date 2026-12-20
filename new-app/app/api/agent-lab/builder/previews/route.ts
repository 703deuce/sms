import { harnessBuilderFeature, harnessBuilderPreviews } from '@/lib/server/agent-lab-harness'
import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

/** BLD-FEAT-006 & BLD-FEAT-008: Builder preview + hosting status + sanitized runtime errors. */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    // Optional slug availability check: GET ?chat=<id>&slug=<slug> answers 200 { available } (same source as POST check-slug).
    const slug = new URL(req.url).searchParams.get('slug')
    if (slug !== null) {
      const chk = await harnessBuilderFeature<{ ok?: boolean; slug?: string; slugAvailable?: boolean; reason?: string }>('POST', chat, '/hosting', {
        action: 'check-slug',
        slug,
      })
      return Response.json(
        { ok: chk.ok !== false, slug: chk.slug ?? slug, available: chk.slugAvailable === true, slugAvailable: chk.slugAvailable === true, ...(chk.reason ? { reason: chk.reason } : {}) },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }
    const [state, hosting, runtime] = await Promise.all([
      harnessBuilderPreviews(chat),
      harnessBuilderFeature<Record<string, unknown>>('GET', chat, '/hosting').catch(() => null),
      harnessBuilderFeature<{ errors?: unknown[]; summary?: string }>('GET', chat, '/runtime-errors').catch(() => null),
    ])
    return Response.json(
      {
        ...state,
        hosting: hosting ?? undefined,
        runtimeErrors: runtime?.errors ?? [],
        errorSummary: runtime?.summary ?? '',
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** BLD-FEAT-006: Static Website Subdomain Hosting Control (publish | unpublish | rollback | check-slug | status) with real liveOk verification. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      chat?: string; action?: string; app?: string; slug?: string; versionId?: string
    } | null
    const chat = typeof body?.chat === 'string' ? body.chat : ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const action =
      body?.action === 'unpublish' || body?.action === 'rollback' || body?.action === 'check-slug' || body?.action === 'status'
        ? body.action
        : 'publish'
    const data = await harnessBuilderFeature<Record<string, unknown>>('POST', chat, '/hosting', {
      action,
      ...(typeof body?.app === 'string' ? { app: body.app } : {}),
      ...(typeof body?.slug === 'string' ? { slug: body.slug } : {}),
      ...(typeof body?.versionId === 'string' ? { versionId: body.versionId } : {}),
    })
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
