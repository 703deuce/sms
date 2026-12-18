import { NextResponse } from 'next/server'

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
