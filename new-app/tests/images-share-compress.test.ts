import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { compressShareImageForPersist } from '@/lib/server/images/share-store'

describe('share image persist compression', () => {
  it('shrinks large PNG payloads before Postgres insert', async () => {
    const png = await sharp({
      create: {
        width: 1536,
        height: 1536,
        channels: 3,
        noise: { type: 'gaussian', mean: 128, sigma: 30 },
      },
    })
      .png({ compressionLevel: 0 })
      .toBuffer()
    expect(png.length).toBeGreaterThan(300_000)
    const out = await compressShareImageForPersist({
      bytes: png,
      mime: 'image/png',
      width: 1024,
      height: 1024,
    })
    expect(out.mime).toBe('image/webp')
    expect(out.bytes.length).toBeLessThan(png.length * 0.5)
  })
})