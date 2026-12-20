import { describe, it, expect, vi, beforeEach } from 'vitest'
import { buildVisualEditPatch, toVisualEditRequest, type SelectedElement } from '@/lib/agent-lab/preview-bridge'

const EL: SelectedElement = { tag: 'section', selector: 'section#hero', attrs: { 'data-transovo-loc': 'src/App.tsx:12:4' }, source: { src: 'src/App.tsx', id: 'hero', exact: true } }

describe('BLD-FEAT-019 FE request mapping', () => {
  it('maps nudge, spacing, align and reorder onto the contract value shapes', () => {
    const n = toVisualEditRequest(buildVisualEditPatch(EL, 'nudge', { nudgeX: 16, nudgeY: -8 }), 'mobile', 'web')
    expect(n).toMatchObject({ action: 'nudge', file: 'src/App.tsx', line: 12, col: 4, elementId: 'hero', app: 'web', viewport: 'mobile', value: { dx: 16, dy: -8 }, rebuild: true })
    const s = toVisualEditRequest(buildVisualEditPatch(EL, 'spacing', { marginTop: 6, paddingY: 4 }), 'tablet')
    expect(s.viewport).toBe('desktop')
    expect(s.value).toEqual({ mt: 6, mb: 0, px: 0, py: 4, gap: 0 })
    expect(toVisualEditRequest(buildVisualEditPatch(EL, 'align', { align: 'center' })).value).toEqual({ text: 'center' })
    expect(toVisualEditRequest(buildVisualEditPatch(EL, 'reorder', { toIndex: 0, direction: 'up' })).value).toEqual({ targetIndex: 0 })
    expect(toVisualEditRequest(buildVisualEditPatch(EL, 'reset', {})).value).toEqual({})
  })
  it('toolbar posts to the BE visual-edit BFF path and never shows raw errors', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('components/agent-lab/builder/panels/layout-nudge-toolbar.tsx', 'utf8')
    expect(src).toContain("'/api/builder/projects/' + encodeURIComponent(chat) + '/visual-edit'")
    expect(src).not.toContain('/api/agent-lab/builder/projects/')
    expect(src).not.toContain('once backend deploys')
    expect(src).not.toMatch(/setInterval|setTimeout\([^)]*fetch/)
  })
})

vi.mock('server-only', () => ({}))
vi.mock('@/lib/server/builder-auth', () => ({
  requireBuilderAccess: vi.fn(async (_r: Request, id?: string) => (id === 'bad' ? { ok: false, response: Response.json({ error: 'Invalid project id' }, { status: 400 }) } : { ok: true, principal: { userId: 'u1', email: null, customerKey: 'u-abc-builder', isTestMode: false } })),
  fileOwnerScope: () => 'u1',
  chatOwnedByPrincipal: (c: { customer?: string }) => c.customer === 'u-abc-builder',
}))
const raw = vi.fn()
vi.mock('@/lib/server/agent-lab-harness', () => ({
  launcherRaw: (...a: unknown[]) => raw(...a),
  harnessChats: async () => [{ id: 'mine', customer: 'u-abc-builder' }, { id: 'theirs', customer: 'other' }],
  harnessCancel: async () => null,
}))
vi.mock('@/lib/server/agent-lab-preview', () => ({ deleteGatewayPreviews: async () => ({ ok: true }), proxyPreview: async () => new Response('x') }))

describe('BLD-PERF-017 thin BFF pass', () => {
  beforeEach(() => raw.mockReset())
  it('projects GET relays Rust rows, keeps tenant isolation, passes ownerScope + customer', async () => {
    raw.mockResolvedValueOnce(Response.json({ projects: [{ id: 'mine', title: 'A', ownerScope: 'u1' }, { id: 'theirs', title: 'B' }] }))
    const { GET } = await import('@/app/api/agent-lab/builder/projects/route')
    const r = await GET(new Request('http://x/api/agent-lab/builder/projects'))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ projects: [{ id: 'mine', title: 'A', ownerScope: 'u1' }] })
    const url = raw.mock.calls[0][1] as string
    expect(url.startsWith('/builder/projects?')).toBe(true)
    expect(url).toContain('ownerScope=u1')
    expect(url).toContain('customer=u-abc-builder')
  })
  it('projects PATCH relays upstream status unchanged', async () => {
    raw.mockResolvedValueOnce(Response.json({ error: 'Invalid project id' }, { status: 400 }))
    const { PATCH } = await import('@/app/api/agent-lab/builder/projects/route')
    const r = await PATCH(new Request('http://x/p', { method: 'PATCH', body: JSON.stringify({ id: 'zz', title: 'New' }) }))
    expect(r.status).toBe(400)
    expect(raw.mock.calls[0][0]).toBe('PATCH')
  })
  it('projects DELETE keeps previewTeardown in the response', async () => {
    raw.mockResolvedValueOnce(Response.json({ ok: true, id: 'mine', deleted: true }))
    const { DELETE } = await import('@/app/api/agent-lab/builder/projects/route')
    const r = await DELETE(new Request('http://x/p?id=mine', { method: 'DELETE' }))
    expect(await r.json()).toEqual({ ok: true, id: 'mine', deleted: true, previewTeardown: { ok: true } })
  })
  it('stock-photos relays { photos } and short-circuits empty q', async () => {
    const { GET } = await import('@/app/api/agent-lab/builder/stock-photos/route')
    expect(await (await GET(new Request('http://x/s?q='))).json()).toEqual({ photos: [] })
    expect(raw).not.toHaveBeenCalled()
    raw.mockResolvedValueOnce(Response.json({ photos: [{ id: '1', title: 't', url: 'https://a', thumbnail: 'https://a', creator: 'c', source: 'Openverse' }] }))
    const r = await GET(new Request('http://x/s?q=coffee'))
    expect(((await r.json()) as { photos: unknown[] }).photos).toHaveLength(1)
    expect(raw.mock.calls[0][1]).toBe('/builder/stock-photos?q=coffee')
  })
})
