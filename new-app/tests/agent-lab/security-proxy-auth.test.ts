import { describe, expect, it, vi } from 'vitest'

/**
 * The Security API proxy is intentionally open: it forwards to sec-api with a server-side Bearer
 * and does NOT require a browser login (same access model as the other /api/agent-lab proxies).
 * This test guards against a login gate being re-added — an unauthenticated request must NOT 401.
 */

vi.mock('@/lib/server/security', () => ({
  securityFetch: vi.fn(async () => {
    throw new Error('securityFetch should not be reached when sec-api is unconfigured (demo fallback)')
  }),
  securityBase: () => '',
}))

describe('security proxy has no login gate', () => {
  it('GET /api/agent-lab/security/projects without a session returns 200 (not 401)', async () => {
    const { GET } = await import('@/app/api/agent-lab/security/[...path]/route')
    const req = new Request('http://localhost/api/agent-lab/security/projects')
    const res = await GET(req, { params: Promise.resolve({ path: ['projects'] }) })
    expect(res.status).toBe(200)
    expect(res.status).not.toBe(401)
    const body = await res.json()
    expect(body.demo).toBe(true)
    expect(Array.isArray(body.items)).toBe(true)
  })
})
