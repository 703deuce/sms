import { describe, expect, it } from 'vitest'
import {
  buildImageGeneratePayload,
  mergeStreamedImageBatch,
  resolveStudioUrlParams,
} from '@/lib/images-studio-protocol'
import { ASPECT_RATIOS, getStyleById } from '@/lib/image-styles'
import type { StoredCreation } from '@/components/images-studio/images-studio-types'
import robots from '@/app/robots'
import sitemap from '@/app/sitemap'

function makeCreation(id: string): StoredCreation {
  return {
    id,
    imageUrl: `data:image/png;base64,${id}`,
    prompt: 'test',
    styleId: null,
    styleLabel: 'Studio Creation',
    lora: null,
    aspectRatio: '1:1',
    width: 1024,
    height: 1024,
    transparent: false,
    seed: 1,
    createdAt: '2026-12-20T00:00:00.000Z',
  }
}

describe('Pre-Launch Audit FE Regression Tests', () => {
  it('DEF-IMG-01: sends referenceImageBase64 (never legacy referenceImage) for image edits', () => {
    const payload = buildImageGeneratePayload({
      prompt: 'make it a pencil sketch',
      style: null,
      aspectRatio: '1:1',
      count: 1,
      transparent: false,
      referenceImage: 'data:image/png;base64,ABC123',
    })
    expect(payload.referenceImageBase64).toBe('data:image/png;base64,ABC123')
    expect('referenceImage' in payload).toBe(false)
  })

  it('DEF-IMG-02: merges partialImages (Batch 1) + incremental done (Batch 2) into 8 unique images', () => {
    const batch1 = [makeCreation('img-1'), makeCreation('img-2'), makeCreation('img-3'), makeCreation('img-4')]
    const batch2 = [makeCreation('img-5'), makeCreation('img-6'), makeCreation('img-7'), makeCreation('img-8')]

    const step1 = mergeStreamedImageBatch([], batch1, true)
    expect(step1.all).toHaveLength(4)
    expect(step1.added).toHaveLength(4)

    const step2 = mergeStreamedImageBatch(step1.all, batch2, true)
    expect(step2.all).toHaveLength(8)
    expect(step2.added).toHaveLength(4)
    expect(step2.all.map((i) => i.id)).toEqual([
      'img-1', 'img-2', 'img-3', 'img-4', 'img-5', 'img-6', 'img-7', 'img-8',
    ])

    // Deduplicates if a frame repeats an ID
    const step3 = mergeStreamedImageBatch(step2.all, [makeCreation('img-4'), makeCreation('img-9')], true)
    expect(step3.all).toHaveLength(9)
    expect(step3.added.map((i) => i.id)).toEqual(['img-9'])
  })

  it('DEF-IMG-06: auto-enables transparent PNG for die-cut-stickers / die-cut-sticker URL handoff', () => {
    const plural = resolveStudioUrlParams('?style=die-cut-stickers', getStyleById, ASPECT_RATIOS)
    expect(plural.styleId).toBe('die-cut-stickers')
    expect(plural.transparent).toBe(true)

    const legacy = resolveStudioUrlParams('?style=die-cut-sticker', getStyleById, ASPECT_RATIOS)
    expect(legacy.styleId).toBe('die-cut-stickers')
    expect(legacy.transparent).toBe(true)

    const explicitOff = resolveStudioUrlParams('?style=die-cut-stickers&transparent=0', getStyleById, ASPECT_RATIOS)
    expect(explicitOff.styleId).toBe('die-cut-stickers')
    expect(explicitOff.transparent).toBeUndefined()
  })

  it('DEF-PUB-FE-06: robots.ts and sitemap.ts expose valid SEO routes including /pricing, /terms, /privacy', () => {
    const r = robots()
    expect(r.sitemap).toBe('https://transovo.ai/sitemap.xml')
    const s = sitemap()
    const urls = s.map((e) => e.url)
    expect(urls).toContain('https://transovo.ai/')
    expect(urls).toContain('https://transovo.ai/free-chat')
    expect(urls).toContain('https://transovo.ai/ai-images')
    expect(urls).toContain('https://transovo.ai/builder')
    expect(urls).toContain('https://transovo.ai/pricing')
    expect(urls).toContain('https://transovo.ai/terms')
    expect(urls).toContain('https://transovo.ai/privacy')
  })
})
