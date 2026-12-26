import { requireCodeTerminalAccess, terminalBase, terminalHeaders } from '@/lib/server/code-terminal'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { project?: string; cols?: number; rows?: number; fresh?: boolean; tab?: string; sandbox?: boolean }
  const project = typeof body.project === 'string' ? body.project : ''
  const denied = await requireCodeTerminalAccess(req, project)
  if (denied) return denied
  try {
    const upstream = await fetch(`${terminalBase()}/session`, {
      method: 'POST',
      headers: await terminalHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify({ project, cols: body.cols, rows: body.rows, fresh: Boolean(body.fresh) }),
      cache: 'no-store',
    })
    const data = await upstream.json().catch(() => ({ error: 'Terminal service returned an unreadable response' }))
    return Response.json(data, { status: upstream.status })
  } catch {
    return Response.json({ error: 'The project terminal service is not reachable' }, { status: 503 })
  }
}
