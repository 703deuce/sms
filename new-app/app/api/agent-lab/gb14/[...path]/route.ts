import { agentLabErrorResponse, redactSecrets, runnerFetch } from '@/lib/server/agent-lab'
import { fileToken } from '@/lib/server/agent-lab-files'

export const dynamic = 'force-dynamic'

/**
 * GB-14 proxy: /api/agent-lab/gb14/<path> -> runner /gb14/<path> (permissions, responsibilities, activity, needs you,
 * assignments, files, calendar, calls, knowledge, skills, templates, rules, improvements). Contract: agentlab-takeover-kit/docs/GB14_API.md.
 * The runner token stays on this server. Permission writes are accepted by the runner only from this host.
 */
const SEGMENT = /^[A-Za-z0-9_.-]{1,120}$/
const ALLOWED_ROOTS = new Set([
  'permissions', 'overview', 'responsibilities', 'activity', 'needs-you', 'assignments', 'files', 'calendar', 'calls',
  'knowledge', 'skills', 'notifications', 'templates', 'dashboard', 'run-flags',
  // GB-18: team of agents, business brain, goals, hand-offs
  'agents', 'brain', 'goals', 'delegations', 'team',
  // GB-37: standing rules (every agent + phone). The Rules page was shipping without this root, so
  // GET /api/agent-lab/gb14/rules 404'd in the proxy before the runner was called.
  'rules',
  // Supervisor safeguard 6: customer Improvements changelog + undo.
  'improvements',
  // Skills page: standard + private skills (writes need the front-end host on the runner side)
  'skill-library',
])

function pathLabel(path: string[] | undefined): string {
  return path?.length ? path.join('/') : '(empty)'
}

function blockedReason(path: string[] | undefined): string {
  if (!path?.length) return 'empty path'
  if (!ALLOWED_ROOTS.has(path[0])) return `root "${path[0]}" is not in ALLOWED_ROOTS`
  const bad = path.find((s) => !SEGMENT.test(s))
  if (bad) return `invalid segment "${bad}"`
  if (path[0] === 'permissions' && path[1] === 'customer-message') return 'customer-message is server-side only'
  return 'rejected'
}

function target(path: string[] | undefined, search: string): string | null {
  if (!path?.length || !ALLOWED_ROOTS.has(path[0]) || !path.every((s) => SEGMENT.test(s))) return null
  // The browser may not post customer-message directly; the chat send route records it server-side.
  if (path[0] === 'permissions' && path[1] === 'customer-message') return null
  return `/gb14/${path.map(encodeURIComponent).join('/')}${search}`
}

function logBlocked(method: string, path: string[] | undefined) {
  console.warn(`[agent-lab gb14] ${method} /api/agent-lab/gb14/${pathLabel(path)} returned 404: ${blockedReason(path)}`)
}

function logRunner(method: string, url: string, status: number) {
  const improvements = url.startsWith('/gb14/improvements')
  const line = `${improvements ? '[agent-lab improvements]' : '[agent-lab gb14]'} runner ${method} ${url} -> ${status}`
  if (status >= 400) console.warn(line)
  // Successful GETs of other roots are frequent page loads; always log rules, improvements and writes.
  else if (method !== 'GET' || url.startsWith('/gb14/rules') || improvements) console.info(line)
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
  const { path } = await ctx.params
  try {
    const url = target(path, new URL(request.url).search)
    if (!url) {
      logBlocked('GET', path)
      return Response.json({ error: 'Not found' }, { status: 404 })
    }
    const res = await runnerFetch(url, { timeoutMs: 30_000 })
    logRunner('GET', url, res.status)
    return relay(res, true)
  } catch (err) {
    console.error(`[agent-lab gb14] GET /api/agent-lab/gb14/${pathLabel(path)} failed`, err)
    return agentLabErrorResponse(err)
  }
}

export async function POST(request: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  const { path } = await ctx.params
  try {
    const url = target(path, '')
    if (!url) {
      logBlocked('POST', path)
      return Response.json({ error: 'Not found' }, { status: 404 })
    }
    const body = await request.text()
    if (body.length > 64_000) return Response.json({ error: 'Request too large' }, { status: 413 })
    const res = await runnerFetch(url, { method: 'POST', body: body || '{}', timeoutMs: 90_000 })
    logRunner('POST', url, res.status)
    return relay(res)
  } catch (err) {
    console.error(`[agent-lab gb14] POST /api/agent-lab/gb14/${pathLabel(path)} failed`, err)
    return agentLabErrorResponse(err)
  }
}
