import { agentLabErrorResponse, redactSecrets, runnerFetch } from '@/lib/server/agent-lab'
import { fileToken } from '@/lib/server/agent-lab-files'

export const dynamic = 'force-dynamic'

/**
 * GB-14 proxy: /api/agent-lab/gb14/<path> -> runner /gb14/<path> (permissions, responsibilities, activity, needs you,
 * assignments, files, calendar, calls, knowledge, skills, templates). Contract: agentlab-takeover-kit/docs/GB14_API.md.
 * The runner token stays on this server. Permission writes are accepted by the runner only from this host.
 */
const SEGMENT = /^[A-Za-z0-9_.-]{1,120}$/
const ALLOWED_ROOTS = new Set([
  'permissions', 'overview', 'responsibilities', 'activity', 'needs-you', 'assignments', 'files', 'calendar', 'calls',
  'knowledge', 'skills', 'notifications', 'templates', 'dashboard', 'run-flags',
  // GB-18: team of agents, business brain, goals, hand-offs
  'agents', 'brain', 'goals', 'delegations', 'team',
  // Skills page: standard + private skills (writes need the front-end host on the runner side)
  'skill-library',
])

function target(path: string[] | undefined, search: string): string | null {
  if (!path?.length || !ALLOWED_ROOTS.has(path[0]) || !path.every((s) => SEGMENT.test(s))) return null
  // The browser may not post customer-message directly; the chat send route records it server-side.
  if (path[0] === 'permissions' && path[1] === 'customer-message') return null
  return `/gb14/${path.map(encodeURIComponent).join('/')}${search}`
}

/** chattest-batch: a workspace file path in a JSON reply becomes an opaque file id (+ `url`); links never show the server folder. */
function opaquePaths(v: unknown, depth = 0): unknown {
  if (depth > 8 || v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map((x) => opaquePaths(x, depth + 1))
  const o: Record<string, unknown> = {}
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (k === 'path' && typeof x === 'string' && x.startsWith('/workspace/jobs/')) {
      const t = fileToken(x)
      if (t) {
        o.path = t
        o.url = `/api/agent-lab/file?f=${t}`
        continue
      }
    }
    o[k] = opaquePaths(x, depth + 1)
  }
  return o
}

async function relay(res: Response, opaque = false): Promise<Response> {
  let text = await res.text()
  if (opaque && (res.headers.get('Content-Type') || '').includes('json')) {
    try {
      text = JSON.stringify(opaquePaths(JSON.parse(text)))
    } catch {
      /* not JSON: relay as is */
    }
  }
  return new Response(redactSecrets(text), {
    status: res.status,
    headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/json', 'Cache-Control': 'no-store' },
  })
}

export async function GET(request: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  try {
    const { path } = await ctx.params
    const url = target(path, new URL(request.url).search)
    if (!url) return Response.json({ error: 'Not found' }, { status: 404 })
    return relay(await runnerFetch(url, { timeoutMs: 30_000 }), true)
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

export async function POST(request: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  try {
    const { path } = await ctx.params
    const url = target(path, '')
    if (!url) return Response.json({ error: 'Not found' }, { status: 404 })
    const body = await request.text()
    if (body.length > 64_000) return Response.json({ error: 'Request too large' }, { status: 413 })
    return relay(await runnerFetch(url, { method: 'POST', body: body || '{}', timeoutMs: 90_000 }))
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
