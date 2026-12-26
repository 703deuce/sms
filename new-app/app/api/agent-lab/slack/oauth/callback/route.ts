import { redactSlackSecrets, verifySlackOAuthState } from '@/lib/server/slack/crypto'
import { slackOAuthV2Access } from '@/lib/server/slack/slack-api'
import { isSlackOAuthConfigured, publicAppOrigin, upsertSlackInstall } from '@/lib/server/slack/store'

export const dynamic = 'force-dynamic'

function redirectWithStatus(origin: string, returnTo: string, status: string, detail?: string): Response {
  const target = new URL(returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/agent-lab?tab=connections', origin)
  target.searchParams.set('slack', status)
  if (detail) target.searchParams.set('slack_error', detail.slice(0, 140))
  return Response.redirect(target.toString(), 302)
}

export async function GET(request: Request) {
  const origin = publicAppOrigin(request)
  const url = new URL(request.url)
  const errorParam = url.searchParams.get('error')
  const stateRaw = url.searchParams.get('state')
  const code = url.searchParams.get('code')?.trim()

  const state = verifySlackOAuthState(stateRaw)
  const returnTo = state?.returnTo || '/agent-lab?tab=connections'

  if (errorParam) {
    return redirectWithStatus(origin, returnTo, 'error', errorParam)
  }
  if (!state) {
    return Response.json({ error: 'Invalid or expired Slack OAuth state.' }, { status: 400 })
  }
  if (!code) {
    return redirectWithStatus(origin, returnTo, 'error', 'missing_code')
  }
  if (!isSlackOAuthConfigured()) {
    return Response.json({ error: 'Slack OAuth is not configured on this server.' }, { status: 503 })
  }

  try {
    const redirectUri = `${origin}/api/agent-lab/slack/oauth/callback`
    const oauth = await slackOAuthV2Access({
      clientId: process.env.SLACK_CLIENT_ID!.trim(),
      clientSecret: process.env.SLACK_CLIENT_SECRET!.trim(),
      code,
      redirectUri,
    })

    await upsertSlackInstall({
      customerId: state.customerId,
      mode: 'oauth',
      teamId: oauth.teamId,
      teamName: oauth.teamName,
      botUserId: oauth.botUserId,
      botToken: oauth.botToken,
      installerSlackUserId: oauth.installerSlackUserId,
      allowedSlackUserIds: oauth.installerSlackUserId ? [oauth.installerSlackUserId] : [],
      approvalsInSlack: true,
    })

    return redirectWithStatus(origin, returnTo, 'connected')
  } catch (err) {
    const msg = redactSlackSecrets(err instanceof Error ? err.message : 'oauth_failed')
    return redirectWithStatus(origin, returnTo, 'error', msg)
  }
}
