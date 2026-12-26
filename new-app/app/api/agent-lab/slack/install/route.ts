import { timingSafeEqual } from 'node:crypto'
import { redactSlackSecrets } from '@/lib/server/slack/crypto'
import { slackAuthTest } from '@/lib/server/slack/slack-api'
import {
  deleteInstallForCustomer,
  getDecryptedBotToken,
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
  const oauthAvailable = isSlackOAuthConfigured()
  return Response.json({
    status: install ? install.status : 'disconnected',
    connected: Boolean(install && install.status === 'connected'),
    oauth_available: oauthAvailable,
    oauthConfigured: oauthAvailable,
    install: install ? toSafeInstallView(install, origin) : null,
  })
}

export async function POST(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const existing = await getInstallForCustomer(auth.customerId)
  const rawBotToken = String(body.bot_token ?? body.botToken ?? '').trim()
  const rawSigningSecret = String(body.signing_secret ?? body.signingSecret ?? '').trim()

  const botToken = rawBotToken || (existing ? getDecryptedBotToken(existing) : '')
  const signingSecret = rawSigningSecret || (existing?.mode === 'manual' ? '' : '')

  if (!botToken || !botToken.startsWith('xoxb-')) {
    return Response.json({ error: 'A valid Slack Bot User OAuth Token (xoxb-...) is required.' }, { status: 400 })
  }
  if (!rawSigningSecret && !(existing && existing.mode === 'manual' && existing.signingSecretEnc)) {
    return Response.json({ error: 'A valid Slack Signing Secret is required.' }, { status: 400 })
  }
  if (rawSigningSecret && rawSigningSecret.length < 16) {
    return Response.json({ error: 'A valid Slack Signing Secret is required.' }, { status: 400 })
  }

  const skipAuthTest = body.verify === false && hasValidInternalApiKey(request)
  let teamId = String(body.team_id ?? body.teamId ?? '').trim()
  let teamName = String(body.team_name ?? body.teamName ?? '').trim()
  let botUserId = String(body.bot_user_id ?? body.botUserId ?? '').trim()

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

  const rawAllow = body.allowed_slack_user_ids ?? body.allowedSlackUserIds
  const allowedSlackUserIds = Array.isArray(rawAllow) ? rawAllow.map((s) => String(s)) : undefined
  const rawInstaller = body.installer_slack_user_id ?? body.installerSlackUserId
  const installerSlackUserId =
    typeof rawInstaller === 'string' && rawInstaller.trim() ? rawInstaller.trim() : undefined
  const rawDefaultAgent = body.default_agent_id ?? body.defaultAgentId
  const defaultAgentId =
    typeof rawDefaultAgent === 'string' && rawDefaultAgent.trim() ? rawDefaultAgent.trim() : undefined
  const rawApprovals = body.approvals_in_slack ?? body.approvalsInSlack
  const rawInstallId = body.install_id ?? body.installId

  try {
    const saved = await upsertSlackInstall({
      customerId: auth.customerId,
      mode: 'manual',
      teamId,
      teamName,
      botUserId,
      botToken,
      signingSecret: signingSecret || null,
      installerSlackUserId,
      allowedSlackUserIds,
      approvalsInSlack: typeof rawApprovals === 'boolean' ? rawApprovals : true,
      defaultAgentId,
      installId: typeof rawInstallId === 'string' ? rawInstallId : undefined,
    })

    const safe = toSafeInstallView(saved, publicAppOrigin(request))
    return Response.json({
      ok: true,
      connected: true,
      status: safe.status,
      oauth_available: safe.oauth_available,
      install: safe,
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

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const rawApprovals = body.approvals_in_slack ?? body.approvalsInSlack
  const rawAllow = body.allowed_slack_user_ids ?? body.allowedSlackUserIds
  const rawDefaultAgent = body.default_agent_id ?? body.defaultAgentId

  const updated = await updateSlackInstallSettings(auth.customerId, {
    ...(typeof rawApprovals === 'boolean' ? { approvalsInSlack: rawApprovals } : {}),
    ...(Array.isArray(rawAllow) ? { allowedSlackUserIds: rawAllow.map((s) => String(s)) } : {}),
    ...(rawDefaultAgent !== undefined
      ? { defaultAgentId: rawDefaultAgent === null ? null : String(rawDefaultAgent) }
      : {}),
  })

  if (!updated) {
    return Response.json({ error: 'No Slack workspace is connected.' }, { status: 404 })
  }
  const safe = toSafeInstallView(updated, publicAppOrigin(request))
  return Response.json({ ok: true, status: safe.status, install: safe })
}

export async function DELETE(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const deleted = await deleteInstallForCustomer(auth.customerId)
  return Response.json({ ok: true, status: 'disconnected', disconnected: deleted })
}
