import { requireCodeTerminalAccess, terminalBase, terminalHeaders } from '@/lib/server/code-terminal'

export const dynamic = 'force-dynamic'

export async function GET(req: Request, ctx: { params: Promise<{ session: string }> }) {
  const { session } = await ctx.params
  const project = new URL(req.url).searchParams.get('project') || ''
  const denied = await requireCodeTerminalAccess(req, project)
  if (denied) return denied
  if (!/^[0-9a-f]{32}$/.test(session)) {
    return Response.json({ error: 'Invalid terminal session' }, { status: 400 })
  }
  try {
    const upstream = await fetch(
      `${terminalBase()}/session/${session}/stream?project=${encodeURIComponent(project)}`,
      { headers: await terminalHeaders(), cache: 'no-store', signal: req.signal },
    )
    if (!upstream.ok || !upstream.body) {
      const data = await upstream.json().catch(() => ({ error: 'Terminal stream failed' }))
      return Response.json(data, { status: upstream.status || 502 })
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
      },
    })
  } catch {
    return Response.json({ error: 'The project terminal service is not reachable' }, { status: 503 })
  }
}
