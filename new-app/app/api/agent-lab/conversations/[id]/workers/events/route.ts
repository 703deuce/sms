import { proxyWorkerEventsSse, requireConversationWorkerAccess } from '@/lib/server/agent-lab-workers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const access = await requireConversationWorkerAccess(request, id)
  if (!access.ok) return access.response
  return proxyWorkerEventsSse(request, id, access.customer)
}
