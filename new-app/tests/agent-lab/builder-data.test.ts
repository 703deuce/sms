import { describe, expect, it } from 'vitest'
import { cellText, changedValues, insertValues, rowKey } from '@/lib/agent-lab/builder-data'
import { PUBLISH_ASKS } from '@/lib/agent-lab/builder'

describe('Builder data editor helpers', () => {
  it('builds the primary-key match, or refuses without one', () => {
    expect(rowKey({ id: 3, name: 'Tea' }, ['id'])).toEqual({ id: 3 })
    expect(rowKey({ a: 1, b: 'x', c: 2 }, ['a', 'b'])).toEqual({ a: 1, b: 'x' })
    expect(rowKey({ id: 3 }, [])).toBeNull()
    expect(rowKey({ id: 3 }, undefined)).toBeNull()
    expect(rowKey({ id: null }, ['id'])).toBeNull()
  })
  it('sends only changed cells; an emptied box becomes NULL', () => {
    const row = { id: 1, name: 'Tea', price: 4.5, meta: { a: 1 }, note: null }
    const draft = { id: '1', name: 'Green tea', price: '4.5', meta: '{"a":1}', note: '' }
    expect(changedValues(row, draft)).toEqual({ name: 'Green tea' })
    expect(changedValues(row, { ...draft, price: '' })).toEqual({ name: 'Green tea', price: null })
    expect(cellText({ a: 1 })).toBe('{"a":1}')
    expect(cellText(null)).toBe('')
  })
  it('a new row sends only filled boxes so defaults apply', () => {
    expect(insertValues({ id: '', name: 'Scone', price: '3' })).toEqual({ name: 'Scone', price: '3' })
  })
  it('has a GitHub ask that never asks for secrets and asks before creating', () => {
    expect(PUBLISH_ASKS.github).toMatch(/private repository/)
    expect(PUBLISH_ASKS.github).toMatch(/without any secrets/)
    expect(PUBLISH_ASKS.github).toMatch(/Ask me before/)
  })
})

import { mergePreviews, previewPollMs } from '@/lib/agent-lab/builder'
describe('Builder preview pane source', () => {
  it('registry previews come first and chat links are only a fallback, without duplicates', () => {
    expect(mergePreviews(['site-ab12'], [])).toEqual(['site-ab12'])
    expect(mergePreviews(['a-1111', 'b-2222'], ['b-2222', 'c-3333'])).toEqual(['a-1111', 'b-2222', 'c-3333'])
    expect(mergePreviews([], ['old-link'])).toEqual(['old-link'])
  })
  it('polls fast until the first preview exists, then slowly while the agent works, then stops', () => {
    expect(previewPollMs(0, true)).toBe(3000)
    expect(previewPollMs(0, false)).toBe(8000)
    expect(previewPollMs(1, true)).toBe(15000)
    expect(previewPollMs(1, false)).toBeNull()
  })
})
