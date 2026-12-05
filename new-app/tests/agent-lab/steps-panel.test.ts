import { describe, expect, it } from 'vitest'
import { groupRuns, type StepRow } from '@/components/agent-lab/builder/code-mode/steps-panel'

const s = (app: string, turn: number, step: number, at: number): StepRow => ({ app, turn, step, at, commit: `${app}${turn}${step}`.padEnd(40, '0'), files: [] })

describe('steps grouped into runs', () => {
  it('groups per app + turn, newest run first, steps in order', () => {
    const runs = groupRuns([s('web', 3, 2, 300), s('web', 3, 1, 290), s('web', 2, 1, 100), s('api', 3, 1, 295)])
    expect(runs.map((r) => r.key)).toEqual(['web:3', 'api:3', 'web:2'])
    expect(runs[0].steps.map((x) => x.step)).toEqual([1, 2])
  })
})
