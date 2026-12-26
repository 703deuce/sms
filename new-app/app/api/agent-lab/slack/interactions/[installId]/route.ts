import { processSlackInteractionsWebhook } from '@/lib/server/slack/webhook-handlers'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ installId: string }> }) {
  const { installId } = await ctx.params
  return processSlackInteractionsWebhook(request, installId)
}
