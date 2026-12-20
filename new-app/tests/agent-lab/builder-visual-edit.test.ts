import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/server/builder-auth', () => ({
  requireBuilderAccess: vi.fn().mockResolvedValue({ ok: true, userId: 'u-test' }),
}))

const mockHarness = vi.fn()
vi.mock('@/lib/server/agent-lab-harness', () => ({
  harnessBuilderFeature: (...args: unknown[]) => mockHarness(...args),
}))

import { GET, POST } from '@/app/api/builder/projects/[id]/visual-edit/route'

const VALID_ID = 'ae76a07b-147d-4e7f-bb8e-86639a65a7b9'

describe('BLD-FEAT-019 /api/builder/projects/[id]/visual-edit', () => {
  beforeEach(() => {
    mockHarness.mockReset()
  })

  it('rejects invalid project id on GET and POST', async () => {
    const r1 = await GET(new Request('http://localhost/api/builder/projects/bad/visual-edit'), { params: Promise.resolve({ id: 'bad' }) })
    expect(r1.status).toBe(400)
    const r2 = await POST(
      new Request('http://localhost/api/builder/projects/bad/visual-edit', { method: 'POST', body: JSON.stringify({ action: 'reorder' }) }),
      { params: Promise.resolve({ id: 'bad' }) }
    )
    expect(r2.status).toBe(400)
  })

  it('rejects unsupported visual-edit action', async () => {
    const r = await POST(
      new Request('http://localhost/api/builder/projects/' + VALID_ID + '/visual-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'absolute-drag' }),
      }),
      { params: Promise.resolve({ id: VALID_ID }) }
    )
    expect(r.status).toBe(400)
    expect(mockHarness).not.toHaveBeenCalled()
  })

  it('delegates valid reorder/nudge/undo to launcher-rs /visual-edit', async () => {
    mockHarness.mockResolvedValueOnce({ ok: true, action: 'nudge', file: 'src/App.tsx', canUndo: true, canRedo: false, elapsedMs: 4 })
    const payload = { file: 'src/App.tsx', action: 'nudge', elementId: 'hero', viewport: 'desktop', value: { dx: 16, dy: -8 }, rebuild: true }
    const r = await POST(
      new Request('http://localhost/api/builder/projects/' + VALID_ID + '/visual-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
      { params: Promise.resolve({ id: VALID_ID }) }
    )
    expect(r.status).toBe(200)
    const j = await r.json()
    expect(j.ok).toBe(true)
    expect(mockHarness).toHaveBeenCalledWith('POST', VALID_ID, '/visual-edit', payload)
  })

  it('delegates GET history to launcher-rs /visual-edit/history', async () => {
    mockHarness.mockResolvedValueOnce({ ok: true, canUndo: true, canRedo: false, undoCount: 1, redoCount: 0, undo: [], redo: [] })
    const r = await GET(
      new Request('http://localhost/api/builder/projects/' + VALID_ID + '/visual-edit'),
      { params: Promise.resolve({ id: VALID_ID }) }
    )
    expect(r.status).toBe(200)
    expect(mockHarness).toHaveBeenCalledWith('GET', VALID_ID, '/visual-edit/history')
  })
})
