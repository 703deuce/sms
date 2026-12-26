import { redactSlackSecrets } from '@/lib/server/slack/crypto'
import { slackListChannels } from '@/lib/server/slack/slack-api'
import { getDecryptedBotToken, getInstallForCustomer, resolveSlackCustomer } from '@/lib/server/slack/store'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const install = await getInstallForCustomer(auth.customerId)
  if (!install) {
    return Response.json({ error: 'No Slack workspace is connected.' }, { status: 404 })
  }

  try {
    const botToken = getDecryptedBotToken(install)
    const raw = await slackListChannels(botToken)
    const channels = raw.map((c) => ({
      id: c.id,
      name: c.name,
      is_private: c.isPrivate,
      is_member: c.isMember,
      isPrivate: c.isPrivate,
      isMember: c.isMember,
    }))
    return Response.json({ channels })
  } catch (err) {
    return Response.json(
      { error: redactSlackSecrets(err instanceof Error ? err.message : 'Failed to list Slack channels') },
      { status: 502 },
    )
  }
}
