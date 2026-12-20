import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { builderPartners } from '@/lib/agent-lab/builder-partners'

export const dynamic = 'force-dynamic'

/** Hosting + Shopify partner links for the Publish menu, read at request time (set BUILDER_AFF_* and restart; no rebuild). */
export async function GET(req: Request) {
  const auth = await requireBuilderAccess(req)
  if (!auth.ok) return auth.response
  return Response.json(builderPartners())
}
