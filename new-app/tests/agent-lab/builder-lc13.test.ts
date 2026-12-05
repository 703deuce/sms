import { describe, expect, it } from 'vitest'
import { buildAction } from '@/components/agent-lab/builder/plan-card'
import { formsTotal } from '@/components/agent-lab/builder/forms-pane'
import { latestTurn, pendingFiles, reviewStats, type ChangesState } from '@/lib/agent-lab/builder-code'
import { headerStatus } from '@/lib/agent-lab/builder'

describe('LC13 plan card: a typed change is never dropped by Build', () => {
  const plan = '# Reviews\n- five reviews'
  it('holds Build while a change is typed but not sent', () => {
    expect(buildAction(plan, plan, 'include star ratings')).toBe('hold')
  })
  it('approves the unchanged plan and revises an edited one', () => {
    expect(buildAction(plan, plan, '')).toBe('approve')
    expect(buildAction(plan, plan + '\n- star ratings', '  ')).toBe('revise')
  })
})

describe('LC13 header status', () => {
  it('says the turn waits on the customer, not Building', () => {
    expect(headerStatus(true, true, true, 5)).toBe('Waiting for you to approve the plan')
    expect(headerStatus(true, false, true, 5)).toBe('Waiting for your answer')
    expect(headerStatus(true, false, false, 5)).toBe('Building…')
    expect(headerStatus(false, false, false, 6)).toBe('Version 6')
  })
})

describe('LC13 review bar: hand edits are review records ordered by time', () => {
  const f = (path: string) => ({ path, display: path, added: 1, deleted: 1 })
  const state: ChangesState = {
    turns: [
      { seq: 1_000_000_006, turn: 6, at: 1796504900, files: [f('out/site/index.html')] },
      { seq: 2_000_000_000 + 1796505000, turn: null, at: 1796505000, hand: 'design', label: 'Your Design panel change', files: [f('out/site/styles.css')] },
    ],
    kept: [], undone: [], notes: 0,
  }
  it('shows the newest change, a Design panel save after the agent turn', () => {
    expect(latestTurn(state.turns)?.hand).toBe('design')
    const p = pendingFiles(state)
    expect(p.map((x) => x.path)).toEqual(['out/site/styles.css'])
    expect(p[0].label).toBe('Your Design panel change')
    expect(reviewStats(state).total).toBe(1)
  })
  it('an agent turn after the hand edit is the newest again', () => {
    const later = { ...state, turns: [...state.turns, { seq: 1_000_000_007, turn: 7, at: 1796505100, files: [f('out/site/app.js')] }] }
    expect(latestTurn(later.turns)?.turn).toBe(7)
  })
  it('falls back to seq when the server sends no times', () => {
    expect(latestTurn([{ seq: 5, files: [f('a')] }, { seq: 9, files: [f('b')] }, { seq: 12, files: [] }])?.seq).toBe(9)
  })
})

describe('LC13 forms', () => {
  it('counts submissions across apps', () => {
    expect(formsTotal(null)).toBe(0)
    expect(formsTotal([{ app: 'a', count: 2, entries: [] }, { app: 'b', count: 3, entries: [] }])).toBe(5)
  })
})
