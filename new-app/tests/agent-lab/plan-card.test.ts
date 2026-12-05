import { describe, expect, it } from 'vitest'
import { editedPlanMessage } from '@/components/agent-lab/builder/plan-card'

describe('editedPlanMessage', () => {
  it('is null when the plan was not changed (whitespace only)', () => {
    expect(editedPlanMessage('# Plan\n- a\n- b', '# Plan  \n- a\n- b\n')).toBeNull()
  })
  it('is null for an emptied plan (Build then means the proposed plan)', () => {
    expect(editedPlanMessage('# Plan\n- a', '   ')).toBeNull()
  })
  it('carries the edited plan', () => {
    const m = editedPlanMessage('# Plan\n- a', '# Plan\n- a\n- add a contact page')
    expect(m).toContain('Build this version')
    expect(m).toContain('- add a contact page')
  })
})
