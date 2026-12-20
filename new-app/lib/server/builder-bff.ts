import 'server-only'
import { harnessCancel, harnessChats, launcherRaw } from '@/lib/server/agent-lab-harness'
import { deleteGatewayPreviews } from '@/lib/server/agent-lab-preview'
import { chatOwnedByPrincipal, fileOwnerScope, type BuilderPrincipal } from '@/lib/server/builder-auth'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'

/**
 * BLD-PERF-017: shared thin pass-through from a Builder BFF route to launcher-rs (/builder/*).
 * The caller has already run requireBuilderAccess. Upstream status + JSON body are returned unchanged
 * (100% status-code & schema parity); transport failures become the standard customer-safe error response.
 */
export async function proxyBuilderLauncher(
  method: Method,
  path: string,
  opts: { query?: URLSearchParams; body?: unknown } = {},
): Promise<Response> {
  try {
    const qs = opts.query && [...opts.query].length ? '?' + opts.query.toString() : ''
    const up = await launcherRaw(method, path + qs, opts.body)
    return new Response(up.body, {
      status: up.status,
      headers: { 'Content-Type': up.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** Read a JSON body without throwing; returns null for non-JSON bodies. */
export async function readJsonSafe<T>(res: Request | Response): Promise<T | null> {
  return (await res.json().catch(() => null)) as T | null
}

type ProjectRow = { id: string; [k: string]: unknown }

/**
 * GET /builder/projects with per-principal tenant isolation. launcher-rs rows carry no customer, so the BFF lists wide
 * (limit 100 unless asked) and keeps only projects whose chat the principal owns, capped at the requested limit (default 60).
 * Real non-owner users are additionally narrowed upstream by their customer namespace.
 */
export async function listOwnedBuilderProjects(req: Request, principal: BuilderPrincipal): Promise<Response> {
  const u = new URL(req.url)
  const limit = Math.min(100, Math.max(1, Number(u.searchParams.get('limit')) || 60))
  const q = new URLSearchParams({ ownerScope: fileOwnerScope(principal) })
  q.set('limit', u.searchParams.get('limit') || '100')
  q.set('enrichLimit', u.searchParams.get('enrichLimit') || '24')
  const ownerEmail = (process.env.TRANSOVO_OWNER_EMAIL || '').trim().toLowerCase()
  const legacyOwner = !!ownerEmail && principal.email?.toLowerCase() === ownerEmail
  if (!principal.isTestMode && !legacyOwner) q.set('customer', principal.customerKey)
  const up = await proxyBuilderLauncher('GET', '/builder/projects', { query: q })
  if (!up.ok) return up
  const data = (await readJsonSafe<{ projects?: ProjectRow[] }>(up)) ?? {}
  const owned = new Set((await harnessChats()).filter((c) => chatOwnedByPrincipal(c, principal)).map((c) => c.id))
  const projects = (data.projects ?? []).filter((p) => owned.has(p.id)).slice(0, limit)
  return Response.json({ ...data, projects }, { headers: { 'Cache-Control': 'no-store' } })
}

/** Archive in launcher-rs, then tear down the live site/preview and stop any active build turn (response keeps previewTeardown). */
export async function deleteBuilderProject(id: string): Promise<Response> {
  const up = await proxyBuilderLauncher('DELETE', '/builder/projects', { query: new URLSearchParams({ id }) })
  if (!up.ok) return up
  const data = (await readJsonSafe<Record<string, unknown>>(up)) ?? {}
  const [previewTeardown] = await Promise.all([
    deleteGatewayPreviews(id).catch((err) => ({ ok: false, error: err instanceof Error ? err.message : 'delete failed' })),
    harnessCancel(id).catch(() => null),
  ])
  return Response.json({ ...data, previewTeardown }, { headers: { 'Cache-Control': 'no-store' } })
}

/** GET /previews?chat=&slug= slug availability, mapped to the { available, slugAvailable } shape callers rely on. */
export async function checkBuilderSlug(chat: string, slug: string): Promise<Response> {
  const up = await proxyBuilderLauncher('POST', '/builder/previews', { body: { chat, action: 'check-slug', slug } })
  if (!up.ok) return up
  const chk = (await readJsonSafe<{ ok?: boolean; slug?: string; slugAvailable?: boolean; reason?: string }>(up)) ?? {}
  const available = chk.slugAvailable === true
  return Response.json(
    { ok: chk.ok !== false, slug: chk.slug ?? slug, available, slugAvailable: available, ...(chk.reason ? { reason: chk.reason } : {}) },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
