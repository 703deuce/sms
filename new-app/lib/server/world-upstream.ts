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

export async function proxyWorldJson(upstreamPath: string, timeoutMs = 12_000): Promise<NextResponse> {
  const url = `${worldUpstreamBase()}${upstreamPath}`
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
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
    const res = await fetch(`${worldUpstreamBase()}${upstreamPath}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return empty()
    const text = await res.text()
    try {
      JSON.parse(text)
    } catch {
      return empty()
    }
    return new NextResponse(text, {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  } catch {
    return empty()
  }
}

/** Validate an inhabitant id from the URL (same rule as /api/world/inhabitants/[id]). */
export function isValidInhabitantId(id: string | undefined | null): id is string {
  return Boolean(id && /^[a-z0-9_-]{1,40}$/i.test(id))
}
