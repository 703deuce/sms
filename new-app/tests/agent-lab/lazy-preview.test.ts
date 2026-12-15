import { describe, it, expect, vi } from 'vitest'

describe('previewFetch', () => {
  it('runs at most 4 requests at once and still completes all of them', async () => {
    let cur = 0
    let max = 0
    let started = 0
    vi.stubGlobal('fetch', async () => {
      started++
      cur++
      max = Math.max(max, cur)
      await new Promise((r) => setTimeout(r, 20))
      cur--
      return new Response('x')
    })
    const { previewFetch } = await import('@/components/agent-lab/lazy-preview')
    await Promise.all(Array.from({ length: 70 }, (_, i) => previewFetch('/f' + i).then((r) => r.text())))
    console.log('RESULT started', started, 'max concurrent', max)
    expect(started).toBe(70)
    expect(max).toBeLessThanOrEqual(4)
  })
})
