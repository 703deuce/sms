import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { normalizeShareInput } from '@/lib/server/images/share-store'

describe('images share first-share payload', () => {
  it('lightbox POST includes width and height from LightboxItem', () => {
    const src = readFileSync('components/images-studio/images-lightbox.tsx', 'utf8')
    expect(src).toContain('shrinkDataUrlForShare')
    expect(src).toContain('width: item.width')
    expect(src).toContain('height: item.height')
    const types = readFileSync('components/images-studio/images-studio-types.ts', 'utf8')
    expect(types).toMatch(/width: number/)
    expect(types).toMatch(/height: number/)
  })

  it('normalizeShareInput reads client dimensions for sharp skip path', () => {
    const input = normalizeShareInput({
      imageUrl: 'data:image/png;base64,aaa',
      width: 1024,
      height: 768,
      prompt: 'test',
    })
    expect(input.width).toBe(1024)
    expect(input.height).toBe(768)
  })
})