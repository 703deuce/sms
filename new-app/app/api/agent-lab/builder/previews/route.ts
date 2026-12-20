import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { checkBuilderSlug, proxyBuilderLauncher, readJsonSafe } from '@/lib/server/builder-bff'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'
export const dynamic = 'force-dynamic'
export async function GET(req: Request) {
  try {
    const u = new URL(req.url)
    const chat = u.searchParams.get('chat') ?? ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const slug = u.searchParams.get('slug')
    if (slug !== null) return checkBuilderSlug(chat, slug)
    return proxyBuilderLauncher('GET', '/builder/previews', { query: new URLSearchParams({ chat }) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
export async function POST(req: Request) {
  try {
    const body = await readJsonSafe<{ chat?: string }>(req)
    const auth = await requireBuilderAccess(req, typeof body?.chat === 'string' ? body.chat : '')
    if (!auth.ok) return auth.response
    return proxyBuilderLauncher('POST', '/builder/previews', { body })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
