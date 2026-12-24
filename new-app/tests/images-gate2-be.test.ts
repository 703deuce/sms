import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { postprocessTransparentPng } from '@/lib/server/images/alpha-postprocess'
import {
  buildBatchProgressSteps,
  createMonotonicProgressController,
  sanitizeImageError,
  type ProgressEventPayload,
} from '@/lib/server/images/stream-helpers'

async function makeRawRgbaPng(
  width: number,
  height: number,
  fillPixel: (x: number, y: number) => [number, number, number, number],
): Promise<Buffer> {
  const buf = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = fillPixel(x, y)
      const off = (y * width + x) * 4
      buf[off] = r
      buf[off + 1] = g
      buf[off + 2] = b
      buf[off + 3] = a
    }
  }
  return sharp(buf, { raw: { width, height, channels: 4 } }).png().toBuffer()
}

describe('DEF-01: postprocessTransparentPng', () => {
  it('snaps near-zero corner alpha haze (2..3) to 0 while preserving native transparent PNGs', async () => {
    const w = 128
    const h = 128
    const input = await makeRawRgbaPng(w, h, (x, y) => {
      const dx = x - 64
      const dy = y - 64
      const dist = Math.hypot(dx, dy)
      if (dist <= 30) return [230, 80, 40, 255]
      if (dist <= 34) return [230, 80, 40, 128]
      // Simulate Ming non-LoRA corner haze (alpha = 2 or 3)
      return [20, 20, 20, (x + y) % 2 === 0 ? 2 : 3]
    })

    const res = await postprocessTransparentPng(input)
    expect(res.mode).toBe('native-snapped')
    expect(res.cornerAlphas).toEqual([0, 0, 0, 0])
    expect(res.transparentRatio).toBeGreaterThan(0.65)

    const { data } = await sharp(res.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    // Center subject pixel remains fully opaque
    const centerOff = (64 * w + 64) * 4
    expect(data[centerOff + 3]).toBe(255)
    // Corners are exact 0
    expect(data[3]).toBe(0)
    expect(data[(w - 1) * 4 + 3]).toBe(0)
    expect(data[((h - 1) * w) * 4 + 3]).toBe(0)
    expect(data[(h * w - 1) * 4 + 3]).toBe(0)
  })

  it('removes opaque dark-gray LoRA backdrop (#595a5c) while preserving white die-cut sticker border & interior gray', async () => {
    const w = 256
    const h = 256
    const input = await makeRawRgbaPng(w, h, (x, y) => {
      const dx = x - 128
      const dy = y - 128
      const dist = Math.hypot(dx, dy)
      // Interior dark-gray detail (same color as backdrop!) inside the subject must NOT be punched out
      if (dist <= 18) return [89, 90, 92, 255]
      // Fox orange body
      if (dist <= 58) return [235, 95, 45, 255]
      // Crisp white die-cut sticker border
      if (dist <= 72) return [252, 252, 252, 255]
      // Opaque dark-gray studio backdrop with slight diffusion noise & corner alpha 254..255
      const noise = ((x * 7 + y * 13) % 7) - 3
      return [89 + noise, 90 + noise, 92 + noise, x === 0 ? 254 : 255]
    })

    const res = await postprocessTransparentPng(input)
    expect(res.mode).toBe('backdrop-cutout')
    expect(res.cornerAlphas).toEqual([0, 0, 0, 0])
    expect(res.transparentRatio).toBeGreaterThan(0.65)

    const { data } = await sharp(res.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    // Interior gray detail inside the sticker stays fully opaque (border-connected BFS never leaks inward)
    expect(data[(128 * w + 128) * 4 + 3]).toBe(255)
    // Fox orange body stays fully opaque
    expect(data[(128 * w + 165) * 4 + 3]).toBe(255)
    // White die-cut border stays fully opaque
    expect(data[(128 * w + 193) * 4 + 3]).toBe(255)
    // All 4 corners are exact alpha === 0
    expect(data[3]).toBe(0)
    expect(data[(w - 1) * 4 + 3]).toBe(0)
    expect(data[((h - 1) * w) * 4 + 3]).toBe(0)
    expect(data[(h * w - 1) * 4 + 3]).toBe(0)
  })
})

describe('DEF-08: sanitizeImageError', () => {
  it('maps raw network/fetch errors to customer-safe strings', () => {
    expect(sanitizeImageError(new Error('network error'))).toBe(
      'The connection to our image studio was interrupted. Please try again.',
    )
    expect(sanitizeImageError(new Error('fetch failed: ECONNRESET'))).toBe(
      'The connection to our image studio was interrupted. Please try again.',
    )
    expect(sanitizeImageError(new Error('terminated'))).toBe(
      'The connection to our image studio was interrupted. Please try again.',
    )
    expect(sanitizeImageError(new Error('Unexpected token < in JSON at position 0'))).toBe(
      'Unable to create your image right now. Please try again.',
    )
  })

  it('preserves explicit customer-safe studio messages', () => {
    const msg = 'Our creative studio is warming up — please try again in a moment.'
    expect(sanitizeImageError(new Error(msg))).toBe(msg)
  })
})

describe('DEF-09: createMonotonicProgressController (8x & 1x)', () => {
  it('remains strictly monotonic across 8x [4, 4] batches with zero backwards jump and zero duplicates', () => {
    const events: ProgressEventPayload[] = []
    const ctrl = createMonotonicProgressController((p) => events.push(p))

    // Batch 1
    ctrl.setSteps(
      buildBatchProgressSteps({
        isEdit: false,
        requestedCount: 8,
        batchIndex: 0,
        totalBatches: 2,
        transparent: false,
      }),
    )
    // Simulate a long batch 1 (10 ticks — exceeds batch 1 step count; should creep past 46%)
    const tickResults1: string[] = []
    for (let i = 0; i < 10; i++) tickResults1.push(ctrl.tick())
    expect(tickResults1.every((r) => r === 'progress' || r === 'idle')).toBe(true)
    expect(ctrl.currentProgress()).toBeGreaterThan(46)
    let tail: 'progress' | 'idle' = 'progress'
    for (let i = 0; i < 60 && tail === 'progress'; i++) tail = ctrl.tick()
    expect(tail).toBe('idle')

    // Batch 1 complete
    ctrl.emit('batch1-done', 50, 'First 4 ready — composing 4 more concepts…')

    // Batch 2
    ctrl.setSteps(
      buildBatchProgressSteps({
        isEdit: false,
        requestedCount: 8,
        batchIndex: 1,
        totalBatches: 2,
        transparent: false,
      }),
    )
    for (let i = 0; i < 8; i++) ctrl.tick()
    expect(ctrl.currentProgress()).toBeGreaterThanOrEqual(92)
    expect(ctrl.currentProgress()).toBeLessThanOrEqual(98)

    ctrl.emit('saving', 98, 'Saving to your gallery…')

    // Verify strictly non-decreasing and zero duplicate (progress, message) frames
    for (let i = 1; i < events.length; i++) {
      expect(events[i].progress).toBeGreaterThanOrEqual(events[i - 1].progress)
      expect(
        events[i].progress === events[i - 1].progress && events[i].message === events[i - 1].message,
      ).toBe(false)
    }
    expect(events[0].progress).toBe(10)
    expect(events[events.length - 1].progress).toBe(98)
  })
})
