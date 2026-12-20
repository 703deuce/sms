import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { STARTERS } from '@/lib/agent-lab/builder'

const src = (p: string) => readFileSync(resolve(__dirname, '../../', p), 'utf8')

vi.mock('@/lib/server/builder-auth', () => ({ requireBuilderAccess: vi.fn(async () => ({ ok: true, userId: 'u' })) }))
const mockFeature = vi.fn(async () => ({ ok: true, slug: 'coffee-roastery', slugAvailable: false }))
const mockLauncherRaw = vi.fn(async () => Response.json({ ok: true, slug: 'coffee-roastery', slugAvailable: false }))
vi.mock('@/lib/server/agent-lab-harness', () => ({
  launcherRaw: (...a: unknown[]) => mockLauncherRaw(...(a as [])),
  harnessBuilderFeature: (...a: unknown[]) => mockFeature(...(a as [])),
  harnessBuilderPreviews: vi.fn(async () => ({ previews: [] })),
}))

describe('Builder V1 BV fixes', () => {
  it('starter cards render the STARTERS label/teach fields (no blank titles)', () => {
    const home = src('components/agent-lab/builder/builder-home.tsx')
    expect(home).toContain('{s.label}')
    expect(home).toContain('{s.teach}')
    expect(home).not.toMatch(/\{s\.title\}|\{s\.blurb\}/)
    for (const s of STARTERS) {
      expect(s.label.trim().length).toBeGreaterThan(0)
      expect(s.teach.trim().length).toBeGreaterThan(0)
    }
  })

  it('publish sheet checks slug via POST check-slug with chat and never claims available on failure', () => {
    const sheet = src('components/agent-lab/builder/publish-sheet.tsx')
    expect(sheet).not.toContain('previews?slug=')
    expect(sheet).toContain("action: 'check-slug'")
    expect(sheet).toContain('Could not check availability')
    expect(sheet).not.toMatch(/catch\(\(\) => \{\s*if \(!ctl\.signal\.aborted\) setSlugState\('available'\)/)
  })

  it('GET /previews?chat=&slug= answers 200 with availability', async () => {
    const { GET } = await import('@/app/api/agent-lab/builder/previews/route')
    const r = await GET(new Request('http://x/api/agent-lab/builder/previews?chat=11111111-2222-4333-8444-555555555555&slug=coffee-roastery'))
    expect(r.status).toBe(200)
    const j = (await r.json()) as { available: boolean }
    expect(j.available).toBe(false)
    expect(mockLauncherRaw).toHaveBeenCalledWith('POST', '/builder/previews', { chat: '11111111-2222-4333-8444-555555555555', action: 'check-slug', slug: 'coffee-roastery' })
  })

  it('preview cards never fetch *.sites.transovo.ai/__preview/status from the browser', () => {
    const card = src('components/agent-lab/agent-lab-preview-card.tsx')
    expect(card).toContain('/api/agent-lab/preview-status?slug=')
    expect(card).toMatch(/base\.startsWith\('https:\/\/'\)/)
  })
})
