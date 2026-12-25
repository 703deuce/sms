import { requireCodeTerminalAccess, terminalBase, terminalHeaders } from '@/lib/server/code-terminal'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, ctx: { params: Promise<{ session: string }> }) {
  const { session } = await ctx.params
  const url = new URL(req.url)
  const project = url.searchParams.get('project') || ''
  const denied = await requireCodeTerminalAccess(req, project)
  if (denied) return denied
  if (!/^[0-9a-f]{32}$/.test(session)) {
    return Response.json({ error: 'Invalid terminal session' }, { status: 400 })
  }
  const bytes = Buffer.from(await req.arrayBuffer())
  if (bytes.length > 16_384) return Response.json({ error: 'Input too large' }, { status: 413 })
  try {
    const upstream = await fetch(`${terminalBase()}/session/${session}/input`, {
      method: 'POST',
      headers: await terminalHeaders({ 'content-type': 'application/octet-stream' }),
      body: bytes,
      cache: 'no-store',
    })
    const data = await upstream.json().catch(() => ({}))
    return Response.json(data, { status: upstream.status })
  } catch {
    return Response.json({ error: 'The project terminal service is not reachable' }, { status: 503 })
  }
}
