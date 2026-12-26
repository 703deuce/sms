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
    return Response.json({ status: 'disconnected', connected: false, routes: [] })
  }
  const safe = toSafeInstallView(install, publicAppOrigin(request))
  return Response.json({
    status: safe.status,
    connected: install.status === 'connected',
    approvals_in_slack: safe.approvals_in_slack,
    allowed_slack_user_ids: safe.allowed_slack_user_ids,
    default_agent_id: safe.default_agent_id,
    approvalsInSlack: safe.approvalsInSlack,
    allowedSlackUserIds: safe.allowedSlackUserIds,
    defaultAgentId: safe.defaultAgentId,
    routes: safe.routes,
  })
}

async function saveRoutes(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const existing = await getInstallForCustomer(auth.customerId)
  if (!existing) {
    return Response.json({ error: 'Connect a Slack workspace before configuring routes.' }, { status: 404 })
  }

  const rawApprovals = body.approvals_in_slack ?? body.approvalsInSlack
  const rawAllow = body.allowed_slack_user_ids ?? body.allowedSlackUserIds
  const rawDefaultAgent = body.default_agent_id ?? body.defaultAgentId

  if (typeof rawApprovals === 'boolean' || Array.isArray(rawAllow) || rawDefaultAgent !== undefined) {
    await updateSlackInstallSettings(auth.customerId, {
      ...(typeof rawApprovals === 'boolean' ? { approvalsInSlack: rawApprovals } : {}),
      ...(Array.isArray(rawAllow) ? { allowedSlackUserIds: rawAllow.map((s) => String(s)) } : {}),
      ...(rawDefaultAgent !== undefined
        ? { defaultAgentId: rawDefaultAgent === null ? null : String(rawDefaultAgent) }
        : {}),
    })
  }

  let updated = await getInstallForCustomer(auth.customerId)
  if (Array.isArray(body.routes)) {
    const parsedRoutes: SlackRouteInput[] = body.routes
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map((r) => {
        const reqMention = r.require_mention ?? r.requireMention
        const postResp = r.post_responsibility_updates ?? r.postResponsibilityUpdates
        const proj = r.project_slug ?? r.projectSlug
        const chName = r.channel_name ?? r.channelName
        return {
          channelId: String(r.channel_id ?? r.channelId ?? ''),
          channelName: typeof chName === 'string' ? chName : undefined,
          agentId: String(r.agent_id ?? r.agentId ?? ''),
          projectSlug: typeof proj === 'string' ? proj : null,
          requireMention: typeof reqMention === 'boolean' ? reqMention : undefined,
          postResponsibilityUpdates: Boolean(postResp),
        }
      })
    updated = await replaceRoutesForCustomer(auth.customerId, parsedRoutes)
  }

  if (!updated) {
    return Response.json({ error: 'Slack install not found.' }, { status: 404 })
  }

  const safe = toSafeInstallView(updated, publicAppOrigin(request))
  return Response.json({ ok: true, status: safe.status, install: safe, routes: safe.routes })
}

export async function PUT(request: Request) {
  return saveRoutes(request)
}

export async function POST(request: Request) {
  return saveRoutes(request)
}
