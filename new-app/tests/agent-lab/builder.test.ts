import { describe, expect, it } from 'vitest'
import { mergeBuilderItems, previewsIn, restoreMessage, versionsIn, type BuilderItem } from '@/lib/agent-lab/builder'
import { isAgentChatRoute, isBuilderRoute } from '@/lib/sidebar-nav'

const msg = (id: string, role: 'user' | 'agent', text: string, extra: Partial<BuilderItem> = {}): BuilderItem => ({ id, ts: `2026-12-05T13:0${id.length}:00Z`, type: 'message', role, text, ...extra })

describe('Builder helpers', () => {
  it('finds the newest live link in agent replies only', () => {
    const items = [
      msg('u1', 'user', 'see https://fake-one.sites.transovo.ai/ please'),
      msg('a1', 'agent', 'Try it: https://plumb-ab2c.sites.transovo.ai/'),
      { id: 't1', ts: 'x', type: 'action', text: 'preview out/app --name gym' } as BuilderItem,
      msg('a2', 'agent', 'Updated: https://gym-qq7r.sites.transovo.ai/ and the old https://plumb-ab2c.sites.transovo.ai/'),
    ]
    expect(previewsIn(items)).toEqual(['gym-qq7r', 'plumb-ab2c'])
    expect(previewsIn([msg('a1', 'agent', 'no link yet')])).toEqual([])
  })

  it('counts one version per finished request and words a restore', () => {
    const items = [msg('u1', 'user', 'Build a gym site'), msg('a1', 'agent', 'Done v1'), msg('u22', 'user', 'Make it blue'), msg('a22', 'agent', 'Blue now'), msg('u333', 'user', 'pending one')]
    const v = versionsIn(items)
    expect(v.map((x) => [x.n, x.request])).toEqual([[1, 'Build a gym site'], [2, 'Make it blue']])
    expect(restoreMessage(v[0])).toContain('version 1')
    expect(restoreMessage(v[0])).toContain('Build a gym site')
  })

  it('merges by id and drops the local copy when the saved message arrives', () => {
    const local = msg('local-1', 'user', 'Make it blue', { pending: true })
    const out = mergeBuilderItems([msg('a1', 'agent', 'hi'), local], [msg('u9', 'user', 'Make it blue'), msg('a1', 'agent', 'hi (edited)')])
    expect(out.map((i) => i.id)).toEqual(['a1', 'u9'])
    expect(out[0].text).toBe('hi (edited)')
  })

  it('treats only the Builder page as the full-height builder route', () => {
    expect(isBuilderRoute('/app/agent-lab/builder')).toBe(true)
    expect(isBuilderRoute('/app/agent-lab/builder/')).toBe(true)
    expect(isBuilderRoute('/app/agent-lab')).toBe(false)
    expect(isAgentChatRoute('/app/agent-lab/builder')).toBe(false)
  })
})
