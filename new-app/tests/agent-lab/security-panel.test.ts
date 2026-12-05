import { describe, expect, it } from 'vitest'
import { securitySummary } from '@/components/agent-lab/builder/code-mode/security-panel'

const base = { app: 'web', commit: 'a'.repeat(40), state: 'done' as const }

describe('security check summary', () => {
  it('clean version', () => {
    expect(securitySummary({ ...base, deps: { counts: {}, items: [] }, secrets: { items: [] } })).toEqual({ ok: true, line: 'No known problems in this version.', ask: null })
  })
  it('findings give a line and a fix request for the agent', () => {
    const s = securitySummary({ ...base, deps: { items: [{ name: 'lodash', severity: 'high', range: '<4.17.21', title: 'Prototype pollution', fix: true }] }, secrets: { items: [{ rule: 'stripe-access-token', file: 'src/pay.js', lines: [3] }] } })
    expect(s.ok).toBe(false)
    expect(s.line).toBe('1 vulnerable package (1 high or critical), 1 possible secret in the code')
    expect(s.ask).toContain('lodash <4.17.21: Prototype pollution (a fix is available)')
    expect(s.ask).toContain('possible secret (stripe-access-token) in src/pay.js line 3')
  })
  it('a scanner error is never shown as clean', () => {
    expect(securitySummary({ ...base, deps: { error: 'npm audit timed out' }, secrets: { items: [] } }).ok).toBe(false)
    expect(securitySummary({ ...base, error: 'RuntimeError: x' }).ok).toBe(false)
  })
})
