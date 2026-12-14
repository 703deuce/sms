import { describe, expect, it, vi, beforeEach } from 'vitest'

/**
 * Adversarial negative test: an unauthenticated request to the Security proxy must fail closed (401).
 * We mock requireAuthenticatedUser to throw AuthRequiredError the same way a missing session does.
 */

vi.mock('@/lib/server/auth/session', () => {
  class AuthRequiredError extends Error {
    readonly status = 401
    constructor() {
      super('Authentication required')
      this.name = 'AuthRequiredError'
    }
  }
  return {
    AuthRequiredError,
    requireAuthenticatedUser: vi.fn(async () => {
      throw new AuthRequiredError()
    }),
  }
})

vi.mock('@/lib/server/security', () => ({
  securityFetch: vi.fn(async () => {
    throw new Error('securityFetch must not be called when auth fails')
  }),
  securityBase: () => 'http://sec.test',
}))

describe('security proxy fail-closed', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('GET /api/agent-lab/security/reports/2 without a session returns 401 and never hits sec-api', async () => {
    const { GET } = await import('@/app/api/agent-lab/security/[...path]/route')
    const { securityFetch } = await import('@/lib/server/security')
    const req = new Request('http://localhost/api/agent-lab/security/reports/2')
    const res = await GET(req, { params: Promise.resolve({ path: ['reports', '2'] }) })
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toMatch(/auth/i)
    expect(securityFetch).not.toHaveBeenCalled()
  })
})
