import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('sharp', () => ({
  default: () => ({
    metadata: () => {
      throw new Error('sharp should not run when client width/height hints are present')
    },
  }),
}))

describe('resolveShareImage', () => {
  it('skips sharp when data URL includes client dimensions', async () => {
    const { resolveShareImage } = await import('@/lib/server/images/share-store')
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const image = await resolveShareImage(tinyPng, { width: 1, height: 1 })
    expect(image.width).toBe(1)
    expect(image.mime).toBe('image/png')
    expect(image.bytes.length).toBeGreaterThan(0)
  })
})