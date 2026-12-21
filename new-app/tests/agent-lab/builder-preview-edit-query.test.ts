import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildPreviewFrameSrc, previewSlugFromBase } from '@/components/agent-lab/builder/preview-pane'
import { bridgeQuery } from '@/lib/agent-lab/preview-bridge'

describe('Builder preview iframe carries the visual-edit bridge query (BLD-FEAT-019)', () => {
  const base = 'https://meridian-dental-ops-8r45.sites.transovo.ai'
  it('merges al-edit and al-s after the cache-busting r', () => {
    const q = bridgeQuery('https://transovo.ai', 'abc123')
    const src = buildPreviewFrameSrc(base, '/', 3, q)
    const u = new URL(src)
    expect(u.searchParams.get('r')).toBe('3')
    expect(u.searchParams.get('al-edit')).toBe('https://transovo.ai')
    expect(u.searchParams.get('al-s')).toBe('abc123')
  })
  it('keeps non-root routes and previewAuth', () => {
    const src = buildPreviewFrameSrc(base, '/pricing', 1, bridgeQuery('https://transovo.ai', 's'), true)
    const u = new URL(src)
    expect(u.pathname).toBe('/pricing')
    expect(u.searchParams.get('previewAuth')).toBe('admin')
    expect(u.searchParams.get('al-s')).toBe('s')
  })
  it('without a bridge query keeps the plain cache-busted src', () => {
    expect(buildPreviewFrameSrc(base, '/', 0)).toBe(`${base}?r=0`)
  })
  it('derives the preview slug for the same-origin status proxy', () => {
    expect(previewSlugFromBase(base)).toBe('meridian-dental-ops-8r45')
  })
  it('workspace passes frameQuery and onStatus into PreviewPane, and PreviewPane reads status from the registry without preview-status requests', () => {
    const page = readFileSync('components/agent-lab/builder/builder-page.tsx', 'utf8')
    expect(page).toContain('query={visual.frameQuery}')
    expect(page).toContain('onStatus={setPStatus}')
    const pane = readFileSync('components/agent-lab/builder/preview-pane.tsx', 'utf8')
    expect(pane).not.toContain('/api/agent-lab/preview-status')
    expect(pane).not.toContain('fetch(')
    expect(page).toContain('previewStatus={paneStatus}')
    expect(page).toContain('<BuilderPreviewStatusContext.Provider value={cardStatuses}>')
    expect(pane).not.toContain('`${base}/__preview/status`')
  })
})
