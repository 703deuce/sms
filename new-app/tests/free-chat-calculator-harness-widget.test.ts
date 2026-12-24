import { describe, expect, it } from 'vitest'
import { calculatorWidgetFromHarnessRecord } from '@/lib/server/free-chat-calc'

describe('harness calculator widget', () => {
  it('builds a calculator card from a successful calculate tool record', () => {
    const w = calculatorWidgetFromHarnessRecord({
      code: '4321 * 789',
      ok: true,
      result: '3409269',
    })
    expect(w?.kind).toBe('calculator')
    expect(w?.expression).toBe('4321 * 789')
    expect(w?.result).toBe('3,409,269')
  })

  it('returns null when the harness calculation failed', () => {
    expect(
      calculatorWidgetFromHarnessRecord({ code: '1/0', ok: false, result: 'Calculation error: …' }),
    ).toBeNull()
  })
})