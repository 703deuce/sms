import {
  getInstallForCustomer,
  publicAppOrigin,
  replaceRoutesForCustomer,
  resolveSlackCustomer,
  toSafeInstallView,
  updateSlackInstallSettings,
  type SlackRouteInput,
} from '@/lib/server/slack/store'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const install = await getInstallForCustomer(auth.customerId)
  if (!install) {
    return Response.json({ connected: false, routes: [] })
  }
  const safe = toSafeInstallView(install, publicAppOrigin(request))
  return Response.json({
    connected: install.status === 'connected',
    approvalsInSlack: safe.approvalsInSlack,
    allowedSlackUserIds: safe.allowedSlackUserIds,
    defaultAgentId: safe.defaultAgentId,
    routes: safe.routes,
  })
}

async function saveRoutes(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => null)) as {
    routes?: unknown
    approvalsInSlack?: unknown
    allowedSlackUserIds?: unknown
    defaultAgentId?: unknown
  } | null
  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const existing = await getInstallForCustomer(auth.customerId)
  if (!existing) {
    return Response.json({ error: 'Connect a Slack workspace before configuring routes.' }, { status: 404 })
  }

  if (
    typeof body.approvalsInSlack === 'boolean' ||
    Array.isArray(body.allowedSlackUserIds) ||
    body.defaultAgentId !== undefined
  ) {
    await updateSlackInstallSettings(auth.customerId, {
      ...(typeof body.approvalsInSlack === 'boolean' ? { approvalsInSlack: body.approvalsInSlack } : {}),
      ...(Array.isArray(body.allowedSlackUserIds)
        ? { allowedSlackUserIds: body.allowedSlackUserIds.map((s) => String(s)) }
        : {}),
      ...(body.defaultAgentId !== undefined
        ? { defaultAgentId: body.defaultAgentId === null ? null : String(body.defaultAgentId) }
        : {}),
    })
  }

  let updated = await getInstallForCustomer(auth.customerId)
  if (Array.isArray(body.routes)) {
    const parsedRoutes: SlackRouteInput[] = body.routes
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map((r) => ({
        channelId: String(r.channelId ?? ''),
        channelName: typeof r.channelName === 'string' ? r.channelName : undefined,
        agentId: String(r.agentId ?? ''),
        projectSlug: typeof r.projectSlug === 'string' ? r.projectSlug : null,
        requireMention: typeof r.requireMention === 'boolean' ? r.requireMention : undefined,
        postResponsibilityUpdates: Boolean(r.postResponsibilityUpdates),
      }))
    updated = await replaceRoutesForCustomer(auth.customerId, parsedRoutes)
  }

  if (!updated) {
    return Response.json({ error: 'Slack install not found.' }, { status: 404 })
  }

  const safe = toSafeInstallView(updated, publicAppOrigin(request))
  return Response.json({ ok: true, install: safe, routes: safe.routes })
}

export async function PUT(request: Request) {
  return saveRoutes(request)
}

export async function POST(request: Request) {
  return saveRoutes(request)
}
