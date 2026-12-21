import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { proxyBuilderLauncher } from '@/lib/server/builder-bff'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/**
 * DEF-BLD-BE-04: Duplicate a Builder project (launcher-rs POST /builder/projects/{id}/clone copies out/ as the customer user,
 * excluding node_modules, .git, dist and .env so no secrets are copied). Only the project's owner may clone it.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    if (!CHAT_ID.test(id)) return Response.json({ ok: false, error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, id)
    if (!auth.ok) return auth.response
    const body = await req.json().catch(() => ({}))
    return proxyBuilderLauncher('POST', `/builder/projects/${encodeURIComponent(id)}/clone`, { body })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
