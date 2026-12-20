import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/server/builder-auth', () => ({
  requireBuilderAccess: vi.fn(async (_req: Request, chat: string) => {
    if (chat === '00000000-0000-4000-8000-000000000000') {
      return { ok: false, response: Response.json({ error: 'Unauthorized' }, { status: 401 }) }
    }
    return { ok: true, userId: 'test-user' }
  }),
}))

const mockFeature = vi.fn(async (_m: string, _id: string, _sub: string, _body?: unknown) => ({ ok: true }))
const mockExportClean = vi.fn(async () => Response.json({ ok: true, fileCount: 12 }))
const mockContext = vi.fn(async () => ({ ok: true }))
const mockPreviews = vi.fn(async () => ({ previews: [], pending: false, failed: false, errors: [] }))

const mockLauncherRaw = vi.fn(async (_m: string, path: string, body?: unknown) =>
  Response.json(path.startsWith('/builder/previews') && _m === 'GET' ? { previews: [], pending: [], failed: [], errors: {}, hosting: { ok: true }, runtimeErrors: [], errorSummary: '' } : { ok: true, path, body }),
)
vi.mock('@/lib/server/agent-lab-harness', () => ({
  launcherRaw: (...args: unknown[]) => mockLauncherRaw(...(args as [string, string, unknown?])),
  harnessBuilderFeature: (...args: unknown[]) => mockFeature(...(args as [string, string, string, unknown?])),
  harnessBuilderExportClean: (...args: unknown[]) => mockExportClean(...(args as [])),
  harnessBuilderContext: (...args: unknown[]) => mockContext(...(args as [])),
  harnessBuilderPreviews: (...args: unknown[]) => mockPreviews(...(args as [])),
}))

import { GET as stageGet, PATCH as stagePatch } from '@/app/api/agent-lab/builder/projects/[id]/stage/route'
import { GET as secretsGet, POST as secretsPost } from '@/app/api/agent-lab/builder/secrets/route'
import { GET as detectedGet } from '@/app/api/agent-lab/builder/secrets/detected/route'
import { GET as dbSchemaGet } from '@/app/api/agent-lab/builder/db/schema/route'
import { POST as dbMigratePost } from '@/app/api/agent-lab/builder/db/migrate/route'
import { GET as authCfgGet, PATCH as authCfgPatch } from '@/app/api/agent-lab/builder/auth-config/config/route'
import { GET as ghStatusGet } from '@/app/api/agent-lab/builder/github/status/route'
import { GET as exportGet } from '@/app/api/agent-lab/builder/export/route'
import { GET as previewsGet, POST as previewsPost } from '@/app/api/agent-lab/builder/previews/route'
import { POST as previewsErrPost } from '@/app/api/agent-lab/builder/previews/errors/route'
import { GET as domainsGet, POST as domainsPost } from '@/app/api/agent-lab/builder/domains/route'

const CID = '11111111-2222-4333-8444-555555555555'
const UNAUTH_CID = '00000000-0000-4000-8000-000000000000'

describe('Builder Wave 1 BFF routes (BLD-FEAT-001..008)', () => {
  beforeEach(() => {
    mockFeature.mockClear()
    mockExportClean.mockClear()
    mockContext.mockClear()
    mockPreviews.mockClear()
  })

  it('BLD-FEAT-001: enforces auth & validates buildStage 1..3', async () => {
    const unauth = await stageGet(new Request('http://x/stage'), { params: Promise.resolve({ id: UNAUTH_CID }) })
    expect(unauth.status).toBe(401)
    const bad = await stagePatch(new Request('http://x/stage', { method: 'PATCH', body: JSON.stringify({ buildStage: 9 }) }), { params: Promise.resolve({ id: CID }) })
    expect(bad.status).toBe(400)
    const ok = await stagePatch(new Request('http://x/stage', { method: 'PATCH', body: JSON.stringify({ buildStage: 2 }) }), { params: Promise.resolve({ id: CID }) })
    expect(ok.status).toBe(200)
    expect(mockFeature).toHaveBeenCalledWith('PATCH', CID, '/stage', { buildStage: 2 })
  })

  it('BLD-FEAT-002: supports GET/POST vault & detected env keys without requiring app preview', async () => {
    const g = await secretsGet(new Request(`http://x/secrets?chat=${CID}`))
    expect(g.status).toBe(200)
    expect(mockFeature).toHaveBeenCalledWith('GET', CID, '/vault')
    const p = await secretsPost(new Request('http://x/secrets', { method: 'POST', body: JSON.stringify({ chat: CID, action: 'set', name: 'MY_KEY', value: 'secret123', env: 'preview' }) }))
    expect(p.status).toBe(200)
    const d = await detectedGet(new Request(`http://x/detected?projectId=${CID}`))
    expect(d.status).toBe(200)
  })

  it('BLD-FEAT-003: proxies built-in SQLite appdb schema & migrate', async () => {
    const s = await dbSchemaGet(new Request(`http://x/db/schema?chat=${CID}`))
    expect(s.status).toBe(200)
    const m = await dbMigratePost(new Request('http://x/db/migrate', { method: 'POST', body: JSON.stringify({ chat: CID, sql: 'CREATE TABLE t(id INT);', approve: true }) }))
    expect(m.status).toBe(200)
    expect(mockFeature).toHaveBeenCalledWith('POST', CID, '/appdb/migrate', expect.objectContaining({ approve: true }))
  })

  it('BLD-FEAT-004: proxies Stage-3 SQLite auth config', async () => {
    const g = await authCfgGet(new Request(`http://x/auth?chat=${CID}`))
    expect(g.status).toBe(200)
    const p = await authCfgPatch(new Request('http://x/auth', { method: 'PATCH', body: JSON.stringify({ chat: CID, previewBypassRole: 'admin' }) }))
    expect(p.status).toBe(200)
  })

  it('BLD-FEAT-005: proxies GitHub status & clean ZIP export', async () => {
    const gh = await ghStatusGet(new Request(`http://x/gh?chat=${CID}`))
    expect(gh.status).toBe(200)
    const ex = await exportGet(new Request(`http://x/export?chat=${CID}&summary=1`))
    expect(ex.status).toBe(200)
    expect(mockExportClean).toHaveBeenCalled()
  })

  it('BLD-FEAT-006..008: proxies hosting, custom domains, and runtime errors', async () => {
    const pv = await previewsGet(new Request(`http://x/previews?chat=${CID}`))
    expect(pv.status).toBe(200)
    expect(await pv.json()).toMatchObject({ previews: [], runtimeErrors: [], errorSummary: '' })
    expect(mockLauncherRaw).toHaveBeenCalledWith('GET', `/builder/previews?chat=${CID}`, undefined)
    const pub = await previewsPost(new Request('http://x/previews', { method: 'POST', body: JSON.stringify({ chat: CID, action: 'unpublish' }) }))
    expect(pub.status).toBe(200)
    expect(mockLauncherRaw).toHaveBeenCalledWith('POST', '/builder/previews', { chat: CID, action: 'unpublish' })
    const domList = await domainsGet(new Request(`http://x/domains?chat=${CID}`))
    expect(domList.status).toBe(200)
    const domAdd = await domainsPost(new Request('http://x/domains', { method: 'POST', body: JSON.stringify({ chat: CID, domain: 'example.com' }) }))
    expect(domAdd.status).toBe(200)
    const errPost = await previewsErrPost(new Request('http://x/previews/errors', { method: 'POST', body: JSON.stringify({ chat: CID, errors: [{ kind: 'runtime', message: 'boom' }] }) }))
    expect(errPost.status).toBe(200)
  })
})
