import { describe, expect, it } from 'vitest'
import { availableVars, flatten } from '@/components/agent-lab/automations/vars'
import { humanTool } from '@/components/agent-lab/automations/ui'
import type { Step } from '@/components/agent-lab/automations/types'

const step = (id: string, type: string, config: Record<string, unknown> = {}, fallback?: { steps: Step[] }) => ({ id, type, config, ...(fallback ? { fallback } : {}) }) as unknown as Step

describe('automations ui helpers', () => {
  it('flattens branch paths, else and fallback in reading order', () => {
    const tree = [
      step('a', 'sms'),
      step('b', 'branch', { paths: [{ steps: [step('c', 'tag')] }], else: { steps: [step('d', 'end')] } }, { steps: [step('e', 'notify')] }),
    ]
    expect(flatten(tree).map((s) => s.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('offers earlier step results only to later steps', () => {
    const tree = [step('a', 'app_action'), step('b', 'sms'), step('c', 'app_action')]
    const tags = availableVars(null, { type: 'manual' }, tree, 'b').map((v) => v.tag)
    expect(tags).toContain('steps.a.output')
    expect(tags).not.toContain('steps.c.output')
  })

  it('turns a slug-as-name tool title into plain words', () => {
    expect(humanTool('SLACK_SEND_MESSAGE', 'SLACK_SEND_MESSAGE', 'slack')).toBe('Send message')
    expect(humanTool('Send message', 'SLACK_SEND_MESSAGE', 'slack')).toBe('Send message')
  })
})
