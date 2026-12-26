import { generateSlackInstallId } from '@/lib/server/slack/crypto'
import {
  getInstallForCustomer,
  isSlackOAuthConfigured,
  publicAppOrigin,
  resolveSlackCustomer,
  toSafeInstallView,
} from '@/lib/server/slack/store'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const origin = publicAppOrigin(request)
  const install = await getInstallForCustomer(auth.customerId)

  if (!install) {
    const suggestedInstallId = generateSlackInstallId()
    return Response.json({
      connected: false,
      oauthConfigured: isSlackOAuthConfigured(),
      install: null,
      manualSetup: {
        suggestedInstallId,
        eventsUrl: `${origin}/api/agent-lab/slack/events/${suggestedInstallId}`,
        interactionsUrl: `${origin}/api/agent-lab/slack/interactions/${suggestedInstallId}`,
      },
    })
  }

  return Response.json({
    connected: install.status === 'connected',
    oauthConfigured: isSlackOAuthConfigured(),
    install: toSafeInstallView(install, origin),
  })
}
