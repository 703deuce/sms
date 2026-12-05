import { describe, expect, it } from 'vitest'
import { settleQueued } from '@/components/agent-lab/builder/queued-strip'

describe('queued messages', () => {
  it('a queued message leaves the strip once history shows it sent after it was queued', () => {
    const q = [{ id: 'local-a', text: 'add a footer', at: Date.parse('2026-12-05T17:00:00Z') }, { id: 'local-b', text: 'make it blue', at: Date.parse('2026-12-05T17:00:05Z') }]
    expect(settleQueued(q, [{ text: 'add a footer', ts: '2026-12-05T17:02:00Z' }]).map((x) => x.id)).toEqual(['local-b'])
  })
  it('an older identical message does not settle it', () => {
    const q = [{ id: 'local-a', text: 'again', at: Date.parse('2026-12-05T17:00:00Z') }]
    expect(settleQueued(q, [{ text: 'again', ts: '2026-12-05T16:00:00Z' }])).toHaveLength(1)
  })
})
