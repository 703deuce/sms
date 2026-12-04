import { describe, expect, it } from 'vitest'
import { harnessItems, reasonStatus, turnEndNote } from '@/lib/server/agent-lab-harness'

describe('L2 end notes: provider faults never reach the customer; only our own limits surface', () => {
  it('says nothing for a finished or stopped turn', () => {
    expect(turnEndNote({ kind: 'completed' })).toBeNull()
    expect(turnEndNote({ kind: 'aborted', reason: { kind: 'user' } })).toBeNull()
    expect(turnEndNote({ kind: 'max-tokens' })).toBeNull()
  })
  it('never shows provider or model error wording', () => {
    for (const code of ['RATE_LIMIT', 'HTTP_503', 'TIMEOUT', 'QUOTA', 'SERVER', 'CONTEXT_WINDOW_EXCEEDED']) {
      const t = turnEndNote({ kind: 'error', error: { code, message: 'upstream said 503 rate limit' } })!
      expect(t).not.toMatch(/error|503|rate|limit|quota|timeout|server|provider|model/i)
    }
  })
  it('names only the limits we impose, in plain words', () => {
    expect(turnEndNote({ kind: 'error', error: { code: 'HTTP_400', message: 'x' } }, 'budget')).toMatch(/budget/)
    expect(turnEndNote({ kind: 'error', error: { code: 'TRANSPORT', message: 'x' } }, 'paused')).toMatch(/paused for maintenance/)
  })
  it('shows unfinished turns as paused, never as error', () => {
    expect(reasonStatus('working')).toBe('running')
    expect(reasonStatus('completed')).toBe('finished')
    expect(reasonStatus('aborted')).toBe('stopped')
    expect(reasonStatus('error')).toBe('paused')
    expect(reasonStatus(null)).toBe('idle')
  })
  it('renders the note as a plain system line, not an error row', () => {
    const items = harnessItems([{ type: 'turn/end', seq: 7, time: 0, data: { reason: { kind: 'error', error: { code: 'TIMEOUT', message: 'x' } } } }])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ type: 'message', systemNote: true })
    expect(items[0].isError).toBeUndefined()
  })
})
