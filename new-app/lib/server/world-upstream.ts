import { NextResponse, type NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/server/auth/session'

/**
 * Resolve the Transovo World village backend origin on 77.216.244.28:6290.
 * Protected at the network layer by UFW (6200:6299/tcp allowed exclusively from Coolify 77.216.245.0).
 */
export function worldUpstreamBase(): string {
  const explicit = process.env.TRANSOVO_WORLD_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const raw = process.env.AGENT_LAB_URL?.trim()
  if (raw) {
    try {
      const u = new URL(raw)
      return `http://${u.hostname}:6290`
    } catch {
      // fall through
    }
  }
  return 'http://77.216.244.28:6290'
}

type CachedWorldPayload = {
  at: number
  status: number
  contentType: string
  body: string
}

const WORLD_CACHE_TTL_MS = 2_500
const WORLD_CACHE_MAX_KEYS = 64

const g = globalThis as typeof globalThis & {
  __transovoWorldReadCache?: Map<string, CachedWorldPayload>
  __transovoWorldInflight?: Map<string, Promise<CachedWorldPayload>>
}
const readCache = (g.__transovoWorldReadCache ??= new Map())
const inflight = (g.__transovoWorldInflight ??= new Map())

function setCacheEntry(key: string, entry: CachedWorldPayload) {
  if (readCache.size >= WORLD_CACHE_MAX_KEYS && !readCache.has(key)) {
    const oldest = readCache.keys().next().value
    if (oldest !== undefined) readCache.delete(oldest)
  }
  readCache.set(key, entry)
}

/**
 * Bounded 2.5s micro-cache + singleflight deduplication for public read-only /world/* endpoints.
 * Collapses 1,000 concurrent spectators into 1 upstream fetch per endpoint every 2.5s while
 * keeping live state fresh alongside the SSE stream (/api/world/events).
 */
async function fetchWorldCached(upstreamPath: string, timeoutMs: number): Promise<CachedWorldPayload> {
  const now = Date.now()
  const hit = readCache.get(upstreamPath)
  if (hit && now - hit.at < WORLD_CACHE_TTL_MS) {
    return hit
  }

  const pending = inflight.get(upstreamPath)
  if (pending) return pending

  const url = `${worldUpstreamBase()}${upstreamPath}`
  const work = (async (): Promise<CachedWorldPayload> => {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    })
    const body = await res.text()
    const payload: CachedWorldPayload = {
      at: Date.now(),
      status: res.status,
      contentType: res.headers.get('content-type') || 'application/json; charset=utf-8',
      body,
    }
    if (res.ok) {
      setCacheEntry(upstreamPath, payload)
    }
    return payload
  })().finally(() => {
    inflight.delete(upstreamPath)
  })

  if (inflight.size < WORLD_CACHE_MAX_KEYS * 2) {
    inflight.set(upstreamPath, work)
  }
  return work
}

export async function proxyWorldJson(upstreamPath: string, timeoutMs = 12_000): Promise<NextResponse> {
  try {
    const res = await fetchWorldCached(upstreamPath, timeoutMs)
    return new NextResponse(res.body, {
      status: res.status,
      headers: {
        'Content-Type': res.contentType,
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')
    return NextResponse.json(
      { error: isTimeout ? 'Transovo World upstream timed out' : 'Transovo World upstream unavailable' },
      { status: isTimeout ? 504 : 502, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

/**
 * World v3 read proxy with a graceful empty fallback: if the village backend is briefly
 * unavailable or returns a non-JSON body, spectators get the endpoint's empty shape
 * (HTTP 200, `unavailable: true`) instead of an error, so /world keeps rendering.
 */
export async function proxyWorldJsonWithFallback(
  upstreamPath: string,
  fallback: Record<string, unknown>,
  timeoutMs = 10_000,
): Promise<NextResponse> {
  const empty = () =>
    NextResponse.json({ ...fallback, unavailable: true }, { status: 200, headers: { 'Cache-Control': 'no-store' } })
  try {
    const res = await fetchWorldCached(upstreamPath, timeoutMs)
    if (res.status < 200 || res.status >= 300) return empty()
    try {
      JSON.parse(res.body)
    } catch {
      return empty()
    }
    return new NextResponse(res.body, {
      status: 200,
      headers: { 'Content-Type': res.contentType, 'Cache-Control': 'no-store' },
    })
  } catch {
    return empty()
  }
}

export function isValidInhabitantId(id: string | undefined | null): id is string {
  return Boolean(id && /^[a-z0-9_-]{1,40}$/i.test(id))
}


function getAdminEmailSet(): Set<string> {
  const raw = process.env.ADMIN_EMAILS || process.env.OWNER_EMAIL || ''
  const set = new Set<string>()
  for (const part of raw.split(',')) {
    const e = part.trim().toLowerCase()
    if (e) set.add(e)
  }
  return set
}

export type WorldAdminCheck =
  | { ok: true; email: string }
  | { ok: false; status: 401 | 403; error: string }

/**
 * Strictly gate World Director controls to authenticated platform admins/owners.
 */
export async function checkWorldAdmin(request: NextRequest | Request): Promise<WorldAdminCheck> {
  const user = await getAuthenticatedUser(request)
  if (!user) {
    return { ok: false, status: 401, error: 'Authentication required' }
  }
  const email = (user.email || user.supabaseUser?.email || '').trim().toLowerCase()
  const admins = getAdminEmailSet()
  if (!email || admins.size === 0 || !admins.has(email)) {
    return { ok: false, status: 403, error: 'Admin access required' }
  }
  return { ok: true, email }
}

/**
 * Forward authenticated admin requests to the World backend's /api/director* endpoints.
 * Never cached; uses server-side WORLD_ADMIN_TOKEN only.
 */
export async function proxyWorldDirector(
  upstreamPath: string,
  options: { method: 'GET' | 'POST'; body?: string; timeoutMs?: number },
): Promise<NextResponse> {
  const token = process.env.WORLD_ADMIN_TOKEN?.trim()
  if (!token) {
    return NextResponse.json(
      { error: 'World Director token is not configured on this server' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  try {
    const url = `${worldUpstreamBase()}${upstreamPath}`
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    }
    if (options.method === 'POST') {
      headers['Content-Type'] = 'application/json'
    }
    const res = await fetch(url, {
      method: options.method,
      headers,
      body: options.method === 'POST' ? (options.body ?? '{}') : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(options.timeoutMs ?? 12_000),
    })
    const text = await res.text()
    return new NextResponse(text, {
      status: res.status,
      headers: {
        'Content-Type': res.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')
    return NextResponse.json(
      { error: isTimeout ? 'World Director upstream timed out' : 'World Director upstream unavailable' },
      { status: isTimeout ? 504 : 502, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
