import { explainCodeWithEmber } from '@/lib/server/agent-lab-ember-media'
import { requireAgentPrincipal } from '@/lib/server/agent-lab-workers'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => ({}))) as { code?: string; filePath?: string; selection?: string }
  const result = await explainCodeWithEmber({
    code: typeof body.code === 'string' ? body.code : '',
    filePath: typeof body.filePath === 'string' ? body.filePath : undefined,
    selection: typeof body.selection === 'string' ? body.selection : undefined,
  })
  return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
}
