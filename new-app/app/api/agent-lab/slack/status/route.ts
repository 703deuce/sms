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
  const oauthAvailable = isSlackOAuthConfigured()
  const install = await getInstallForCustomer(auth.customerId)

  if (!install) {
    const suggestedInstallId = generateSlackInstallId()
    const eventsUrl = `${origin}/api/agent-lab/slack/events/${suggestedInstallId}`
    const interactionsUrl = `${origin}/api/agent-lab/slack/interactions/${suggestedInstallId}`
    return Response.json({
      status: 'disconnected',
      connected: false,
      mode: null,
      install_id: suggestedInstallId,
      events_url: eventsUrl,
      interactions_url: interactionsUrl,
      oauth_available: oauthAvailable,
      oauthConfigured: oauthAvailable,
      install: null,
      manualSetup: {
        suggestedInstallId,
        eventsUrl,
        interactionsUrl,
      },
    })
  }

  const safe = toSafeInstallView(install, origin)
  return Response.json({
    status: safe.status,
    connected: install.status === 'connected',
    oauth_available: oauthAvailable,
    oauthConfigured: oauthAvailable,
    install: safe,
  })
}
