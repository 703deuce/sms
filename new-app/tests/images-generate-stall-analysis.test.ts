import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildBatchProgressSteps } from '@/lib/server/images/stream-helpers'

/**
 * Documents why SSE progress can sit at ~92% while the tab stays open (no code change required for narration).
 */
describe('images generate stall at ~92%', () => {
  it('scripted steps top out at 92% for single 1x batch before RunPod returns', () => {
    const steps = buildBatchProgressSteps({
      isEdit: false,
      requestedCount: 1,
      batchIndex: 0,
      totalBatches: 1,
      transparent: false,
      styleName: null,
      activeLora: null,
    })
    expect(steps.at(-1)?.progress).toBe(92)
  })

  it('keeps SSE comment frames and wait narration during blocking RunPod fetch', () => {
    const src = readFileSync('app/api/images/generate/route.ts', 'utf8')
    expect(src).toContain('batchInFlight')
    expect(src).not.toContain('pingRunpodStudio')
    expect(src).toContain(': ping')
    expect(src).toContain('ImageGenerationCancelledError')
    expect(src).not.toMatch(/clearInterval\(ticker\)[\s\S]{0,120}await callMingBatch/s)
    expect(src).toContain('await callMingBatch')
  })

  it('logs wallMs vs elapsedMs so slow runs show queue vs GPU time', () => {
    const src = readFileSync('app/api/images/generate/route.ts', 'utf8')
    expect(src).toContain('wallMs')
    expect(src).toContain('queueMs')
    expect(src).toContain('REQUEST_TIMEOUT_MS')
  })
})
