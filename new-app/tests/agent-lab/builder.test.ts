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

import { restoreCommitMessage, NEXT_STEPS } from '@/lib/agent-lab/builder'
import { builderPartners } from '@/lib/agent-lab/builder-partners'
import { answerQuestion, holdQuestion, pendingQuestions } from '@/lib/server/agent-lab-questions'

describe('builder milestone 3', () => {
  it('restore names the exact app folder and commit', () => {
    const m = restoreCommitMessage({ app: 'gym-app', commit: 'a'.repeat(40), at: 1, message: 'Make the "button" blue `now`' })
    expect(m).toContain(`git -C out/gym-app checkout ${'a'.repeat(40)} -- .`)
    const inner = m.slice(m.indexOf('Restore: ') + 9, m.lastIndexOf('"`'))
    expect(inner).toBe('Make the button blue now')
  })
  it('next steps are plain requests (hand-offs), no links', () => {
    expect(NEXT_STEPS.every((s) => s.ask.length > 10)).toBe(true)
  })
  it('partner links come from the environment at request time, http(s) only', () => {
    process.env.BUILDER_AFF_HOSTINGER = 'https://hostinger.example/ref=1'
    process.env.BUILDER_AFF_SHOPIFY = 'javascript:alert(1)'
    const p = builderPartners()
    expect(p.hosting.find((h) => h.id === 'hostinger')?.url).toBe('https://hostinger.example/ref=1')
    expect(p.shopify).toBe('https://www.shopify.com/')
    delete process.env.BUILDER_AFF_HOSTINGER
    delete process.env.BUILDER_AFF_SHOPIFY
  })
  it('a held question resolves only with a complete, valid answer', async () => {
    const ctl = new AbortController()
    const p = holdQuestion('chat-1', { questions: [{ id: 'c', question: 'Color?', options: [{ label: 'Red' }, { label: 'Blue' }] }], signal: ctl.signal })
    const [q] = pendingQuestions('chat-1')
    expect(q.questions[0].question).toBe('Color?')
    expect(answerQuestion('chat-1', q.key, { answers: [] })).toBe('bad')
    expect(answerQuestion('chat-1', q.key, { answers: [{ id: 'c', selected: ['Red', 'Blue'] }] })).toBe('bad')
    expect(answerQuestion('chat-1', q.key, { answers: [{ id: 'c', selected: ['Green'] }] })).toBe('ok')
    await expect(p).resolves.toEqual({ answers: [{ id: 'c', selected: [] }] })
    expect(pendingQuestions('chat-1')).toEqual([])
    expect(answerQuestion('chat-1', q.key, { answers: [{ id: 'c', selected: ['Red'] }] })).toBe('gone')
  })
  it('a cancelled turn withdraws the card', async () => {
    const ctl = new AbortController()
    const p = holdQuestion('chat-2', { questions: [{ id: 'x', question: 'Go?' }], signal: ctl.signal })
    ctl.abort()
    await expect(p).rejects.toThrow()
    expect(pendingQuestions('chat-2')).toEqual([])
  })
})
