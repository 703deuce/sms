import { redactSlackSecrets } from '@/lib/server/slack/crypto'
import { slackAuthTest } from '@/lib/server/slack/slack-api'
import {
  getDecryptedBotToken,
  getInstallForCustomer,
  markInstallStatus,
  resolveSlackCustomer,
} from '@/lib/server/slack/store'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const install = await getInstallForCustomer(auth.customerId)
  if (!install) {
    return Response.json({ error: 'No Slack workspace is connected.' }, { status: 404 })
  }

  try {
    const botToken = getDecryptedBotToken(install)
    const tested = await slackAuthTest(botToken)
    if (install.status !== 'connected') {
      await markInstallStatus(install.id, 'connected')
    }
    return Response.json({
      ok: true,
      teamId: tested.teamId,
      teamName: tested.teamName,
      botUserId: tested.botUserId,
    })
  } catch (err) {
    await markInstallStatus(install.id, 'error').catch(() => {})
    return Response.json(
      { ok: false, error: redactSlackSecrets(err instanceof Error ? err.message : 'Slack connection test failed') },
      { status: 502 },
    )
  }
}
