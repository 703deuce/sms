import { describe, expect, it } from 'vitest'
import { quickOutcome } from '@/components/agent-lab/builder/code-mode/quick-edit'

describe('quick edit outcome', () => {
  it('applied only with ok + id', () => {
    expect(quickOutcome(200, { ok: true, id: 'abc', summary: 'x' })).toEqual({ kind: 'applied' })
    expect(quickOutcome(200, { ok: true })).toEqual({ kind: 'error', message: 'Quick edit failed (200)' })
  })
  it('the model choosing the agent sends it as a message, with its reason', () => {
    expect(quickOutcome(200, { ok: false, fallback: 'needs new logic' })).toEqual({ kind: 'agent', reason: 'needs new logic' })
  })
  it('a working agent (423 / busy) sends it as a message', () => {
    expect(quickOutcome(423, { error: 'the agent is working' })).toEqual({ kind: 'agent', reason: 'the agent is working' })
  })
  it('conflicts and failures are shown, never silent', () => {
    expect(quickOutcome(409, { error: 'the file changed while the quick edit ran; nothing was changed' })).toEqual({ kind: 'error', message: 'the file changed while the quick edit ran; nothing was changed' })
    expect(quickOutcome(502, {})).toEqual({ kind: 'error', message: 'Quick edit failed (502)' })
  })
})
