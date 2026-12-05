import { describe, expect, it } from 'vitest'
import { harnessItems, isCustomerMessage } from '@/lib/server/agent-lab-harness'

const sid = 'session-a7b5d973-c28c-48f4-b3aa-76e5b54a5b4d'
const msg = (seq: number, source: any, text: string) => ({ type: 'user/message', seq, time: 0, data: { source, content: [{ type: 'text', text }] } })

describe('platform notes never show as the customer\'s bubble (test d, Dec 5 2026)', () => {
  it('shows the customer\'s own messages', () => {
    const items = harnessItems([msg(1, { kind: 'user', rpcId: '171bc341-cc90-468e-b5ee-8003e1606591' }, 'Make me a video')] as any)
    expect(items).toMatchObject([{ type: 'message', role: 'user', text: 'Make me a video' }])
  })
  it('hides the finish check, the new restart note and other platform sources', () => {
    const items = harnessItems([
      msg(2, { kind: 'agentlab-donecheck' }, '<system-reminder>finish check</system-reminder>'),
      msg(3, { kind: 'agentlab-resume', rpcId: `resume-${sid}-1796467367000` }, '<system-reminder>restart</system-reminder>'),
      msg(4, { kind: 'time-context' }, 'time'),
    ] as any)
    expect(items).toHaveLength(0)
  })
  it('hides the restart note sent before Dec 5 as an ordinary prompt, by its request id', () => {
    expect(isCustomerMessage({ kind: 'user', rpcId: `resume-${sid}-1796467367841` })).toBe(false)
    expect(harnessItems([msg(5, { kind: 'user', rpcId: `resume-${sid}-1796467367841` }, 'AgentLab note: the server restarted')] as any)).toHaveLength(0)
  })
  it('still shows a customer message the launcher re-delivered after a restart', () => {
    expect(isCustomerMessage({ kind: 'user', rpcId: `resume-${sid}-1796467367841-m0` })).toBe(true)
  })
})
