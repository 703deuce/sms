import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import {
  deleteCustomerProject,
  isValidProjectSlug,
  resolveProjectCustomer,
} from '@/lib/server/agent-lab-projects'
import { requireAgentPrincipal } from '@/lib/server/agent-lab-workers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function DELETE(
  request: Request,
  ctx: { params: Promise<{ slug: string }> },
) {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return auth.response
  const { slug } = await ctx.params
  const clean = (slug || '').trim()
  if (!isValidProjectSlug(clean)) {
    return Response.json({ error: 'Invalid project slug' }, { status: 400 })
  }
  const customer = resolveProjectCustomer(auth.principal)
  try {
    await deleteCustomerProject(customer, clean)
    return Response.json({ ok: true, slug: clean })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
