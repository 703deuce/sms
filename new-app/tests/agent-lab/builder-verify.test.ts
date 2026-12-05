import { describe, expect, it } from 'vitest'
import { applyVerify, rejectedIds, verifyLine, visibleBuilderItems, type BuilderItem } from '@/lib/agent-lab/builder'
import { harnessItems, rejectedReplySeqs } from '@/lib/server/agent-lab-harness'

const msg = (id: string, role: 'user' | 'agent', final?: boolean) => ({ id, type: 'message', role, text: id, ts: '2026-12-05T20:00:00Z', ...(final ? { final: true } : {}) }) as unknown as BuilderItem

describe('applyVerify', () => {
  it('tracks the phase and accumulates sent-back replies within a turn', () => {
    let v = applyVerify(null, { kind: 'verify', turn: 4, phase: 'checking', label: 'Checking your website' } as never)
    v = applyVerify(v, { kind: 'verify', turn: 4, phase: 'fixing', label: 'Fixing what the check found', rejected: [12] } as never)
    v = applyVerify(v, { kind: 'verify', turn: 4, phase: 'complete', rejected: [20] } as never)
    expect(v?.phase).toBe('complete')
    expect(v?.rejected).toEqual([12, 20])
  })
  it('ignores other kinds and unknown phases', () => {
    expect(applyVerify(null, { kind: 'preview' } as never)).toBeNull()
    expect(applyVerify(null, { kind: 'verify', phase: 'bogus' } as never)).toBeNull()
  })
})

describe('visibleBuilderItems', () => {
  const items = [msg('h-1', 'user'), msg('h-5', 'agent', true), msg('h-9', 'agent', true)]
  it('drops sent-back replies', () => {
    expect(visibleBuilderItems(items, { running: false, hidden: rejectedIds([5]) }).items.map((i) => i.id)).toEqual(['h-1', 'h-9'])
  })
  it('holds the trailing final reply while the platform has not completed', () => {
    const r = visibleBuilderItems(items, { running: true, hidden: rejectedIds([5]) })
    expect(r.items.map((i) => i.id)).toEqual(['h-1'])
    expect(r.held).toBe(true)
  })
  it('does not hold a non-final (narration) message', () => {
    const r = visibleBuilderItems([msg('h-1', 'user'), msg('h-3', 'agent')], { running: true, hidden: new Set() })
    expect(r.held).toBe(false)
  })
})

describe('verifyLine', () => {
  it('shows the platform label, or a generic one while a reply is held', () => {
    expect(verifyLine({ turn: 1, phase: 'checking', label: 'Checking your website', scope: 'build', rejected: [] }, true, true)).toBe('Checking your website')
    expect(verifyLine(null, true, true)).toBe('Verifying your changes')
    expect(verifyLine(null, true, false)).toBeNull()
    expect(verifyLine(null, false, true)).toBeNull()
  })
})

describe('server history', () => {
  it('collects sent-back reply seqs from verify records', () => {
    const ev = [
      { type: 'plugin:agentlab/builder', seq: 30, time: 1, data: { kind: 'verify', phase: 'fixing', rejected: [22] } },
      { type: 'plugin:agentlab/builder', seq: 31, time: 1, data: { kind: 'preview' } },
    ]
    expect([...rejectedReplySeqs(ev as never)]).toEqual([22])
  })
  it('harnessItems is callable with a rejected set', () => {
    expect(Array.isArray(harnessItems([] as never, undefined, new Set([1])))).toBe(true)
  })
})
