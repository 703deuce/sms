import { processSlackInteractionsWebhook } from '@/lib/server/slack/webhook-handlers'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return processSlackInteractionsWebhook(request)
}
