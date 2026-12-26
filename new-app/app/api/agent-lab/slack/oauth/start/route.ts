import { signSlackOAuthState } from '@/lib/server/slack/crypto'
import { isSlackOAuthConfigured, publicAppOrigin, resolveSlackCustomer } from '@/lib/server/slack/store'

export const dynamic = 'force-dynamic'

const SLACK_BOT_SCOPES = [
  'app_mentions:read',
  'chat:write',
  'channels:history',
  'groups:history',
  'im:history',
  'mpim:history',
  'channels:read',
  'groups:read',
  'im:read',
  'users:read',
  'files:read',
  'files:write',
  'reactions:write',
  'assistant:write',
].join(',')

export async function GET(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  if (!isSlackOAuthConfigured()) {
    return Response.json(
      {
        error:
          'One-click Slack OAuth is not configured on this server yet (SLACK_CLIENT_ID / SLACK_CLIENT_SECRET / SLACK_SIGNING_SECRET missing). Use Manual Bot Token + Signing Secret setup instead.',
        configured: false,
      },
      { status: 503 },
    )
  }

  const origin = publicAppOrigin(request)
  const redirectUri = `${origin}/api/agent-lab/slack/oauth/callback`
  const reqUrl = new URL(request.url)
  const returnTo = reqUrl.searchParams.get('returnTo')?.trim() || '/agent-lab?tab=connections'
  const safeReturnTo = returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/agent-lab?tab=connections'
  const state = signSlackOAuthState(auth.customerId, safeReturnTo)

  const authorizeUrl = new URL('https://slack.com/oauth/v2/authorize')
  authorizeUrl.searchParams.set('client_id', process.env.SLACK_CLIENT_ID!.trim())
  authorizeUrl.searchParams.set('scope', SLACK_BOT_SCOPES)
  authorizeUrl.searchParams.set('redirect_uri', redirectUri)
  authorizeUrl.searchParams.set('state', state)

  if (reqUrl.searchParams.get('format') === 'json') {
    return Response.json({ url: authorizeUrl.toString(), redirectUri })
  }
  return Response.redirect(authorizeUrl.toString(), 302)
}
