import { describe, expect, it } from 'vitest'
import { editedPlan, normalizePlan, revisionFeedback } from '@/components/agent-lab/builder/plan-card'

describe('editedPlan', () => {
  it('is null when the plan was not changed (whitespace only)', () => {
    expect(editedPlan('# Plan\n- a\n- b', '# Plan  \n- a\n- b\n')).toBeNull()
  })
  it('is null for an emptied plan (Build then approves the proposed revision)', () => {
    expect(editedPlan('# Plan\n- a', '   ')).toBeNull()
  })
  it('returns the normalized edit', () => {
    expect(editedPlan('# Plan\n- a', '# Plan\n- a\n- add a contact page  \n')).toBe('# Plan\n- a\n- add a contact page')
  })
})

describe('plan revisions', () => {
  it('the re-presented plan matches the submitted edit exactly after normalization', () => {
    const sub = editedPlan('# Plan\n- a', '# Plan\n- a\n- b')!
    expect(normalizePlan('\n# Plan\r\n- a   \n- b\n\n')).toBe(sub)
    expect(normalizePlan('# Plan\n- a\n- b (changed)')).not.toBe(sub)
  })
  it('feedback names the next revision and carries the plan verbatim', () => {
    const f = revisionFeedback('# Plan\n- a\n- b', 3)
    expect(f).toContain('revision 3')
    expect(f).toContain('exit_plan_mode')
    expect(f.endsWith('# Plan\n- a\n- b')).toBe(true)
  })
})
