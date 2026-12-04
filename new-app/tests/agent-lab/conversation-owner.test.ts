import { describe, expect, it } from 'vitest'
import { conversationBelongsTo, conversationOwner, resolveChatAddress, type AddressInput } from '@/lib/agent-lab/conversation-owner'

const cos = 'cos-main-conv-0001'
const old = 'old-default-conv-0002'
const spark = 'spark-main-conv-0003'
const agents = [
  { id: 'chief', conversation_id: cos },
  { id: 'spark', conversation_id: spark },
  { id: 'brandnew', conversation_id: null },
]
const base: AddressInput = {
  convMap: { [spark]: 'spark' },
  agents,
  defaultAgentId: 'chief',
  agentParam: null,
  cParam: null,
  agentsLoaded: true,
  convMapLoaded: true,
  agentMissingForGood: false,
}

describe('BT-33 conversation ownership', () => {
  it('owner: local > map > agent main chat > main agent', () => {
    const ctx = { ...base, local: new Map([['fresh-conv-00000009', 'brandnew']]) }
    expect(conversationOwner('fresh-conv-00000009', ctx)).toBe('brandnew')
    expect(conversationOwner(spark, ctx)).toBe('spark')
    expect(conversationOwner(cos, ctx)).toBe('chief')
    expect(conversationOwner(old, ctx)).toBe('chief')
  })
  it('a conversation never belongs to a second agent', () => {
    expect(conversationBelongsTo(cos, 'brandnew', base)).toBe(false)
    expect(conversationBelongsTo(old, 'spark', base)).toBe(false)
    expect(conversationBelongsTo(spark, 'spark', base)).toBe(true)
  })
})

describe('BT-33 what the address opens', () => {
  it('a brand-new agent opens an empty chat, not the main agent chat', () => {
    expect(resolveChatAddress({ ...base, agentParam: 'brandnew' })).toEqual({ kind: 'agent', agentId: 'brandnew', conversationId: null, fallback: false })
  })
  it('an agent that is not in the list yet waits instead of falling back to the main agent', () => {
    const before = { ...base, agents: agents.slice(0, 2), agentParam: 'brandnew' }
    expect(resolveChatAddress(before)).toEqual({ kind: 'wait' })
    expect(resolveChatAddress({ ...before, agentsLoaded: false, agents: [] })).toEqual({ kind: 'wait' })
    expect(resolveChatAddress({ ...before, agents })).toMatchObject({ kind: 'agent', agentId: 'brandnew' })
  })
  it('an agent that does not exist after a refresh falls back to the main agent', () => {
    expect(resolveChatAddress({ ...base, agentParam: 'ghost', agentMissingForGood: true })).toEqual({ kind: 'agent', agentId: 'chief', conversationId: cos, fallback: true })
  })
  it('a stale ?c= of another agent is dropped', () => {
    expect(resolveChatAddress({ ...base, agentParam: 'brandnew', cParam: cos })).toEqual({ kind: 'drop-c' })
    expect(resolveChatAddress({ ...base, agentParam: 'spark', cParam: old })).toEqual({ kind: 'drop-c' })
  })
  it('?c= with its own agent opens that conversation', () => {
    expect(resolveChatAddress({ ...base, agentParam: 'spark', cParam: spark })).toEqual({ kind: 'conversation', id: spark, agentId: 'spark' })
  })
  it('?c= alone opens under the agent that owns it (dashboard links)', () => {
    expect(resolveChatAddress({ ...base, cParam: spark })).toEqual({ kind: 'conversation', id: spark, agentId: 'spark' })
    expect(resolveChatAddress({ ...base, cParam: old })).toEqual({ kind: 'conversation', id: old, agentId: 'chief' })
  })
  it('?agent= with ?c= waits until the conversation map says who owns it', () => {
    expect(resolveChatAddress({ ...base, convMap: {}, convMapLoaded: false, agentParam: 'brandnew', cParam: old })).toEqual({ kind: 'wait' })
  })
  it('a conversation this page just created for the agent is accepted before the map has it', () => {
    const local = new Map([['fresh-conv-00000009', 'brandnew']])
    expect(resolveChatAddress({ ...base, local, convMapLoaded: false, agentParam: 'brandnew', cParam: 'fresh-conv-00000009' })).toEqual({ kind: 'conversation', id: 'fresh-conv-00000009', agentId: 'brandnew' })
  })
})
