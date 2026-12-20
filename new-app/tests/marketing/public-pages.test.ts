import fs from 'node:fs'
import path from 'node:path'
// @ts-expect-error vitest is resolved when vitest runs in new-app
import { describe, expect, it } from 'vitest'
import { hrefs } from '../../components/marketing/links'

const ROOT = process.cwd()

const PUBLIC_FILES = [
  'app/(marketing)/page.tsx',
  'app/(marketing)/free-chat/page.tsx',
  'app/(marketing)/ai-images/page.tsx',
  'app/(marketing)/builder/page.tsx',
  'components/marketing/nav.tsx',
  'components/marketing/footer.tsx',
  'components/marketing/shared/harbor-primitives.tsx',
  'components/marketing/shared/citation-proof-demo.tsx',
  'components/marketing/chat-landing/hero-composer.tsx',
  'components/marketing/chat-landing/feature-bento-and-compare.tsx',
  'components/marketing/images-landing/images-hero.tsx',
  'components/marketing/images-landing/images-masonry-gallery.tsx',
  'components/marketing/images-landing/images-differentiators.tsx',
  'components/marketing/images-landing/images-pricing-and-trust.tsx',
  'components/marketing/builder-landing/builder-hero.tsx',
  'components/marketing/builder-landing/builder-proof-and-playground.tsx',
  'components/marketing/builder-landing/builder-bento-and-pricing.tsx',
  'components/marketing/home/home-hero-composer.tsx',
  'components/marketing/home/why-transovo.tsx',
  'components/marketing/home/images-showcase.tsx',
  'components/marketing/home/builder-showcase.tsx',
]

describe('4 Public Pages 11/10 (/, /free-chat, /ai-images, /builder)', () => {
  it('ships all 4 marketing page routes and removes the legacy /builder redirect stub', () => {
    expect(fs.existsSync(path.join(ROOT, 'app/(marketing)/page.tsx'))).toBe(true)
    expect(fs.existsSync(path.join(ROOT, 'app/(marketing)/free-chat/page.tsx'))).toBe(true)
    expect(fs.existsSync(path.join(ROOT, 'app/(marketing)/ai-images/page.tsx'))).toBe(true)
    expect(fs.existsSync(path.join(ROOT, 'app/(marketing)/builder/page.tsx'))).toBe(true)
    expect(fs.existsSync(path.join(ROOT, 'app/builder/page.tsx'))).toBe(false)
  })

  it('wires unified marketing nav hrefs cleanly with zero dead routes', () => {
    expect(hrefs.home).toBe('/')
    expect(hrefs.freeChat).toBe('/free-chat')
    expect(hrefs.aiImages).toBe('/ai-images')
    expect(hrefs.builder).toBe('/builder')
    expect(hrefs.chat).toBe('/chat')
    expect(hrefs.images).toBe('/images')
    expect(hrefs.builderApp).toBe('/app/agent-lab/builder')
  })

  it('contains zero forbidden customer-facing copy leaks, zero polling, and zero bare spinners', () => {
    const forbidden = [
      /\bMuse Ember\b/i,
      /\bTest mode\b/i,
      /\bAgentLab\b/i,
      /\bArtex\b/i,
      /\bThree pillars\b/i,
      /\bTransovo Agents\b/,
      /\bBuilder Pro\b/i,
      /\bPro search\b/i,
      /\bsetInterval\b/,
      /\banimate-spin\b/,
    ]

    for (const rel of PUBLIC_FILES) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8')
      for (const re of forbidden) {
        expect(content, `Forbidden pattern ${re} found in ${rel}`).not.toMatch(re)
      }
      // Never leak "LoRA" in visible copy (allow local asset filenames under /images/showcase/lora-*)
      const withoutAssetPaths = content.replace(/\/images\/showcase\/lora-[a-z0-9-]+\.(?:png|webp)/g, '')
      expect(withoutAssetPaths, `Forbidden LoRA copy found in ${rel}`).not.toMatch(/\bLoRA\b/i)
    }
  })

  it('removes Security from nav, footer, and homepage', () => {
    for (const rel of ['components/marketing/nav.tsx', 'components/marketing/footer.tsx', 'app/(marketing)/page.tsx']) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8')
      expect(content).not.toMatch(/\bSecurity\b/)
    }
  })
})
