import { timingSafeEqual } from 'node:crypto'
import { redactSlackSecrets } from '@/lib/server/slack/crypto'
import { slackAuthTest } from '@/lib/server/slack/slack-api'
import {
  deleteInstallForCustomer,
  getInstallForCustomer,
  isSlackOAuthConfigured,
  publicAppOrigin,
  resolveSlackCustomer,
  toSafeInstallView,
  updateSlackInstallSettings,
  upsertSlackInstall,
} from '@/lib/server/slack/store'

export const dynamic = 'force-dynamic'

function hasValidInternalApiKey(request: Request): boolean {
  const expected = process.env.AGENT_LAB_TOKEN?.trim()
  const provided = request.headers.get('x-session-api-key')?.trim()
  if (!expected || !provided) return false
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function GET(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const install = await getInstallForCustomer(auth.customerId)
  const origin = publicAppOrigin(request)
  return Response.json({
    connected: Boolean(install && install.status === 'connected'),
    oauthConfigured: isSlackOAuthConfigured(),
    install: install ? toSafeInstallView(install, origin) : null,
  })
}

export async function POST(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => null)) as {
    botToken?: unknown
    signingSecret?: unknown
    installerSlackUserId?: unknown
    allowedSlackUserIds?: unknown
    approvalsInSlack?: unknown
    defaultAgentId?: unknown
    installId?: unknown
    verify?: unknown
    teamId?: unknown
    teamName?: unknown
    botUserId?: unknown
  } | null

  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const botToken = String(body.botToken ?? '').trim()
  const signingSecret = String(body.signingSecret ?? '').trim()
  if (!botToken || !botToken.startsWith('xoxb-')) {
    return Response.json({ error: 'A valid Slack Bot User OAuth Token (xoxb-...) is required.' }, { status: 400 })
  }
  if (!signingSecret || signingSecret.length < 16) {
    return Response.json({ error: 'A valid Slack Signing Secret is required.' }, { status: 400 })
  }

  const skipAuthTest = body.verify === false && hasValidInternalApiKey(request)
  let teamId = String(body.teamId ?? '').trim()
  let teamName = String(body.teamName ?? '').trim()
  let botUserId = String(body.botUserId ?? '').trim()

  if (!skipAuthTest) {
    try {
      const tested = await slackAuthTest(botToken)
      teamId = tested.teamId
      teamName = tested.teamName
      botUserId = tested.botUserId
    } catch (err) {
      return Response.json(
        { error: redactSlackSecrets(err instanceof Error ? err.message : 'Slack auth.test failed') },
        { status: 400 },
      )
    }
  } else if (!teamId || !teamName || !botUserId) {
    return Response.json({ error: 'teamId, teamName, and botUserId are required when verify=false' }, { status: 400 })
  }

  const allowedSlackUserIds = Array.isArray(body.allowedSlackUserIds)
    ? body.allowedSlackUserIds.map((s) => String(s))
    : undefined
  const installerSlackUserId =
    typeof body.installerSlackUserId === 'string' && body.installerSlackUserId.trim()
      ? body.installerSlackUserId.trim()
      : undefined
  const defaultAgentId =
    typeof body.defaultAgentId === 'string' && body.defaultAgentId.trim()
      ? body.defaultAgentId.trim()
      : undefined

  try {
    const saved = await upsertSlackInstall({
      customerId: auth.customerId,
      mode: 'manual',
      teamId,
      teamName,
      botUserId,
      botToken,
      signingSecret,
      installerSlackUserId,
      allowedSlackUserIds,
      approvalsInSlack: typeof body.approvalsInSlack === 'boolean' ? body.approvalsInSlack : true,
      defaultAgentId,
      installId: typeof body.installId === 'string' ? body.installId : undefined,
    })

    return Response.json({
      ok: true,
      connected: true,
      install: toSafeInstallView(saved, publicAppOrigin(request)),
    })
  } catch (err) {
    const status = (err as { status?: number })?.status || 500
    return Response.json(
      { error: redactSlackSecrets(err instanceof Error ? err.message : 'Failed to save Slack install') },
      { status },
    )
  }
}

export async function PATCH(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => null)) as {
    approvalsInSlack?: unknown
    allowedSlackUserIds?: unknown
    defaultAgentId?: unknown
  } | null
  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const updated = await updateSlackInstallSettings(auth.customerId, {
    ...(typeof body.approvalsInSlack === 'boolean' ? { approvalsInSlack: body.approvalsInSlack } : {}),
    ...(Array.isArray(body.allowedSlackUserIds)
      ? { allowedSlackUserIds: body.allowedSlackUserIds.map((s) => String(s)) }
      : {}),
    ...(body.defaultAgentId !== undefined
      ? { defaultAgentId: body.defaultAgentId === null ? null : String(body.defaultAgentId) }
      : {}),
  })

  if (!updated) {
    return Response.json({ error: 'No Slack workspace is connected.' }, { status: 404 })
  }
  return Response.json({ ok: true, install: toSafeInstallView(updated, publicAppOrigin(request)) })
}

export async function DELETE(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const deleted = await deleteInstallForCustomer(auth.customerId)
  return Response.json({ ok: true, disconnected: deleted })
}
