import { describe, expect, it } from 'vitest'
import { planFromMarkdown, stepFromAcp } from '@/lib/agent-lab/progress'

const plain = (t: string, f: string) => t || f

describe('planFromMarkdown (LC9 item 5)', () => {
  it('uses top-level numbered items', () => {
    const p = planFromMarkdown('# Hero fix\n\n1. Change the **heading**\n2. Update `site.css`\n   - sub\n', plain)
    expect(p?.map((s) => s.text)).toEqual(['Change the heading', 'Update site.css'])
    expect(p?.every((s) => s.status === 'pending')).toBe(true)
  })
  it('a one-step plan (title only) still gives one step', () => {
    expect(planFromMarkdown('# Friendlier services heading\n\nJust reword it.', plain)?.length).toBe(1)
  })
  it('nothing for empty input', () => {
    expect(planFromMarkdown('', plain)).toBeUndefined()
    expect(planFromMarkdown(undefined, plain)).toBeUndefined()
  })
})

describe('stepFromAcp exit_plan_mode', () => {
  it('carries the plan', () => {
    const s = stepFromAcp({ tool_call_id: 'x', title: 'exit_plan_mode', tool_kind: 'other', status: 'completed', raw_input: { plan: '1. A\n2. B' } } as never, plain)!
    expect(s.kind).toBe('plan')
    expect(s.plan?.length).toBe(2)
  })
})
