import { deleteBuilderProject, listOwnedBuilderProjects, proxyBuilderLauncher, readJsonSafe } from '@/lib/server/builder-bff'
import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'
export const dynamic = 'force-dynamic'
export async function GET(req: Request) {
  try {
    const auth = await requireBuilderAccess(req)
    return auth.ok ? await listOwnedBuilderProjects(req, auth.principal) : auth.response
  } catch (err) { return agentLabErrorResponse(err) }
}
export async function PATCH(req: Request) {
  try {
    const body = await readJsonSafe<{ id?: string; title?: string }>(req); const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : ''
    if (!title) return Response.json({ error: 'Project title is required' }, { status: 400 })
    const auth = await requireBuilderAccess(req, typeof body?.id === 'string' ? body.id : '')
    return auth.ok ? proxyBuilderLauncher('PATCH', '/builder/projects', { body: { id: body?.id, title } }) : auth.response
  } catch (err) { return agentLabErrorResponse(err) }
}
export async function DELETE(req: Request) {
  try {
    const body = await readJsonSafe<{ id?: string }>(req); const id = new URL(req.url).searchParams.get('id') || (typeof body?.id === 'string' ? body.id : '')
    const auth = await requireBuilderAccess(req, id)
    return auth.ok ? await deleteBuilderProject(id) : auth.response
  } catch (err) { return agentLabErrorResponse(err) }
}
