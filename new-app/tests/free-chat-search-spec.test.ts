import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  chunkEvidenceText,
  createRankCircuitBreaker,
  createWarmSessionPool,
  EVIDENCE_CAPS,
  finalizePartialText,
  PARTIAL_PRESERVE_MIN_CHARS,
  resolveLayeredTimeouts,
  resolveTurnTimeoutMs,
  SSE_KEEPALIVE_INTERVAL_MS,
} from '@/lib/server/free-chat'

describe('Transovo /chat Search Architecture Spec — Pillar C & Section 7', () => {
  it('enforces layered timeouts for speed, balanced, and deep modes', () => {
    expect(resolveLayeredTimeouts('web', 'speed')).toEqual({
      researchSoftCapMs: 12_000,
      streamIdleTimeoutMs: 25_000,
      turnCeilingMs: 65_000,
    })
    expect(resolveLayeredTimeouts('web', 'balanced')).toEqual({
      researchSoftCapMs: 25_000,
      streamIdleTimeoutMs: 25_000,
      turnCeilingMs: 110_000,
    })
    expect(resolveLayeredTimeouts('web', 'deep')).toEqual({
      researchSoftCapMs: 50_000,
      streamIdleTimeoutMs: 25_000,
      turnCeilingMs: 155_000,
    })
    expect(resolveTurnTimeoutMs('web', 'speed')).toBe(65_000)
    expect(resolveTurnTimeoutMs('web', 'balanced')).toBe(110_000)
    expect(resolveTurnTimeoutMs('web', 'deep')).toBe(155_000)
    expect(resolveTurnTimeoutMs('discussions', 'balanced')).toBe(155_000)
  })

  it('preserves >= 80 chars of streamed synthesis on timeout and trims cleanly to sentence boundary', () => {
    expect(PARTIAL_PRESERVE_MIN_CHARS).toBe(80)
    expect(finalizePartialText('Too short to preserve.')).toBe('')

    const partial =
      'Stripe charges 2.9% + 30 cents per domestic US card transaction in USD. Adyen uses interchange++ pricing plus a processing fee per transaction. Payout speeds also dif'
    const finalized = finalizePartialText(partial)
    expect(finalized.length).toBeGreaterThanOrEqual(80)
    expect(finalized.endsWith('per transaction.')).toBe(true)
  })

  it('configures route.ts with maxDuration=180 and 10s SSE keepalive', () => {
    expect(SSE_KEEPALIVE_INTERVAL_MS).toBe(10_000)
    const routeSrc = readFileSync(join(process.cwd(), 'app/api/free-chat/message/route.ts'), 'utf8')
    expect(routeSrc).toContain('export const maxDuration = 180')
    expect(routeSrc).toContain("setInterval(() => send('ping', {}), 10_000)")
  })

  it('manages pre-warmed :6203 session pool with strict per-user isolation and TTL expiry', async () => {
    let now = 1_000_000
    const created: string[] = []
    const pool = createWarmSessionPool({
      targetSize: 3,
      maxSize: 5,
      ttlMs: 60_000,
      nowFn: () => now,
      createSession: async (sid) => {
        created.push(sid)
        return true
      },
    })

    pool.replenish()
    await new Promise((r) => setTimeout(r, 20))
    expect(pool.size()).toBe(3)

    const s1 = pool.acquire()
    const s2 = pool.acquire()
    expect(s1).toBeTruthy()
    expect(s2).toBeTruthy()
    expect(s1).not.toBe(s2)

    await new Promise((r) => setTimeout(r, 20))
    // Replenished back up to targetSize
    expect(pool.size()).toBe(3)

    // Advance past TTL -> expired sessions are purged
    now += 120_000
    expect(pool.size()).toBe(0)
  })

  it('enforces Deuce Section 7 evidence caps (24k/48k/80k), 1200/150 sentence chunking, and 3-strike 60s circuit breaker', () => {
    expect(EVIDENCE_CAPS).toEqual({
      speed: 24_000,
      balanced: 48_000,
      deep: 80_000,
    })

    const sentence = 'Stripe standard card pricing is 2.9% plus 30 cents in the United States. '
    const longText = sentence.repeat(50) // ~3650 chars
    const chunks = chunkEvidenceText(longText, 1200, 150)
    expect(chunks.length).toBeGreaterThanOrEqual(3)
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(1200)
    }

    let clock = 10_000
    const cb = createRankCircuitBreaker(3, 60_000, () => clock)
    expect(cb.isOpen()).toBe(false)
    cb.recordFailure()
    cb.recordFailure()
    expect(cb.isOpen()).toBe(false)
    cb.recordFailure()
    expect(cb.isOpen()).toBe(true)

    clock += 59_999
    expect(cb.isOpen()).toBe(true)
    clock += 2
    expect(cb.isOpen()).toBe(false)

    cb.recordFailure()
    cb.recordSuccess()
    expect(cb.getState().failures).toBe(0)
  })
})
