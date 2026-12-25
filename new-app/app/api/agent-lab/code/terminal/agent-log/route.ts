import { requireCodeTerminalAccess, terminalBase, terminalHeaders } from '@/lib/server/code-terminal'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const project = new URL(req.url).searchParams.get('project') || ''
  const denied = await requireCodeTerminalAccess(req, project)
  if (denied) return denied
  try {
    const upstream = await fetch(`${terminalBase()}/project/${encodeURIComponent(project)}/agent-log`, {
      headers: await terminalHeaders(),
      cache: 'no-store',
    })
    const data = await upstream.json().catch(() => ({ error: 'Agent terminal log failed' }))
    return Response.json(data, { status: upstream.status })
  } catch {
    return Response.json({ error: 'The project terminal service is not reachable' }, { status: 503 })
  }
}
