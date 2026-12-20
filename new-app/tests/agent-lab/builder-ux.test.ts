import { describe, expect, it } from 'vitest'
import {
  buildResponsiveLayoutClasses,
  buildVisualEditPatch,
  clampNudgeOffset,
  reorderSiblings,
} from '@/lib/agent-lab/preview-bridge'
import {
  BUILD_STAGES,
  MORE_MENU_GROUPS,
  PROMPT_CHIP_SETS,
  THREE_D_SHOWCASE_CARDS,
  WORKSPACE_QUICK_CHIPS,
  STARTER_CATEGORIES,
  buildFallbackQrSvg,
  cleanDomainInput,
  isValidCustomDomain,
  normalizeBuildStage,
  parsePanelParam,
  starterCategoryFor,
} from '@/lib/agent-lab/builder-ux'

describe('builder-ux V1 helpers', () => {
  it('normalizes 3-stage workflow values safely', () => {
    expect(normalizeBuildStage(1)).toBe(1)
    expect(normalizeBuildStage(2)).toBe(2)
    expect(normalizeBuildStage('3')).toBe(3)
    expect(normalizeBuildStage('invalid')).toBe(1)
    expect(BUILD_STAGES[1].nextStage).toBe(2)
    expect(BUILD_STAGES[2].nextStage).toBe(3)
    expect(BUILD_STAGES[3].nextStage).toBeNull()
  })

  it('parses ?panel= deep-links and maps legacy aliases', () => {
    expect(parsePanelParam('vault')).toBe('vault')
    expect(parsePanelParam('secrets')).toBe('vault')
    expect(parsePanelParam('appdb')).toBe('database')
    expect(parsePanelParam('domains')).toBe('domains')
    expect(parsePanelParam('github')).toBe('github')
    expect(parsePanelParam('unknown-panel')).toBe('preview')
  })

  it('keeps V1 More menu strictly scoped without deferred V2 Supabase/Stripe/SSH panels', () => {
    const ids = MORE_MENU_GROUPS.flatMap((g) => g.items.map((i) => i.id))
    expect(ids).toEqual(['database', 'auth', 'vault', 'forms', 'domains', 'github', 'seo', 'history', 'security'])
    const labels = MORE_MENU_GROUPS.flatMap((g) => g.items.map((i) => i.label.toLowerCase()))
    expect(labels.some((l) => l.includes('supabase') || l.includes('stripe') || l.includes('ssh'))).toBe(false)
  })

  it('provides 3 sets of 4 clickable prompt chips and starter categories', () => {
    expect(PROMPT_CHIP_SETS.length).toBeGreaterThanOrEqual(3)
    for (const set of PROMPT_CHIP_SETS) expect(set.length).toBe(4)
    expect(STARTER_CATEGORIES.map((c) => c.id)).toEqual(['all', 'websites', 'saas', 'local', 'stores-3d'])
    expect(starterCategoryFor('saas-app')).toBe('saas')
    expect(starterCategoryFor('booking')).toBe('local')
    expect(starterCategoryFor('3d-product')).toBe('stores-3d')
  })

  it('validates custom domains and blocks transovo.ai system domains', () => {
    expect(cleanDomainInput('https://MyBusiness.com/pricing')).toBe('mybusiness.com')
    expect(isValidCustomDomain('mybusiness.com').ok).toBe(true)
    expect(isValidCustomDomain('sub.mybusiness.co').ok).toBe(true)
    expect(isValidCustomDomain('foo.transovo.ai').ok).toBe(false)
    expect(isValidCustomDomain('not-a-domain').ok).toBe(false)
  })

  it('generates a deterministic inline SVG QR fallback', () => {
    const svg = buildFallbackQrSvg('https://demo.sites.transovo.ai/')
    expect(svg.startsWith('<svg ')).toBe(true)
    expect(svg).toContain('viewBox="0 0 25 25"')
    expect(svg).toContain('<rect ')
  })

  it('exposes Interactive 3D Site starter chip, 3D & WebGL showcase cards, and Add 3D Hero workspace chip', () => {
    const firstSet = PROMPT_CHIP_SETS[0]
    expect(firstSet.some((c) => c.label === 'Interactive 3D Site' && c.is3d)).toBe(true)
    expect(THREE_D_SHOWCASE_CARDS.length).toBeGreaterThanOrEqual(2)
    for (const c of THREE_D_SHOWCASE_CARDS) {
      expect(c.finishes.length).toBeGreaterThanOrEqual(2)
      expect(c.prompt.toLowerCase()).not.toContain('ios app')
      expect(c.prompt.toLowerCase()).not.toContain('android app')
    }
    expect(WORKSPACE_QUICK_CHIPS.some((c) => c.label === 'Add 3D Hero' && c.is3d)).toBe(true)
  })

  it('BLD-FEAT-019: generates mobile-safe md:-scoped nudge classes and never uses position:absolute', () => {
    expect(clampNudgeOffset(14, 'x', 'desktop')).toBe(16)
    expect(clampNudgeOffset(120, 'x', 'desktop')).toBe(64)
    expect(clampNudgeOffset(24, 'x', 'mobile')).toBe(0)
    expect(clampNudgeOffset(24, 'y', 'mobile')).toBe(16)

    const classes = buildResponsiveLayoutClasses({
      align: 'center',
      marginTop: 6,
      paddingX: 4,
      gap: 8,
      nudgeX: 12,
      nudgeY: -8,
    })
    expect(classes).toContain('text-center')
    expect(classes).toContain('mx-auto')
    expect(classes).toContain('mt-6')
    expect(classes).toContain('px-4')
    expect(classes).toContain('gap-8')
    expect(classes).toContain('md:translate-x-[12px]')
    expect(classes).toContain('md:translate-y-[-8px]')
    expect(classes.join(' ')).not.toContain('absolute')

    expect(reorderSiblings(['Hero', 'Features', 'CTA'], 2, 0)).toEqual(['CTA', 'Hero', 'Features'])

    const patch = buildVisualEditPatch(
      { tag: 'section', selector: 'section#hero', attrs: { 'data-transovo-loc': 'src/App.tsx:12:4' }, source: { src: 'src/App.tsx', id: 'hero', exact: true } },
      'nudge',
      { nudgeX: 8, nudgeY: 4 },
    )
    expect(patch.action).toBe('nudge')
    expect(patch.file).toBe('src/App.tsx')
    expect(patch.dataTransovoLoc).toBe('src/App.tsx:12:4')
    expect(patch.value.classes).toEqual(['md:translate-x-[8px]', 'md:translate-y-[4px]'])
  })
})
