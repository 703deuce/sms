import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  conversationsListUrl,
  fetchAgentLabConversations,
  invalidateAgentLabConversations,
  resetAgentLabConversationsCache,
} from '@/lib/agent-lab-conversations-cache'
import { AGENTS_EVENTS_URL, agentsEventsConnectionCount, subscribeAgentsEvents } from '@/lib/agent-lab-agents-events'

describe('chat list request dedupe', () => {
  beforeEach(() => resetAgentLabConversationsCache())
  afterEach(() => vi.unstubAllGlobals())

  it('collapses 10 concurrent ?limit=5 reads into 1 network fetch', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ conversations: [{ id: 'a' }], hasMore: true, nextOffset: 5 }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const url = conversationsListUrl()
    expect(url).toBe('/api/agent-lab/conversations?limit=5')
    const results = await Promise.all(Array.from({ length: 10 }, () => fetchAgentLabConversations(url)))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(results.every((r) => r.conversations?.length === 1)).toBe(true)
    // A later mount-burst repeat within the short TTL still does not hit the network.
    await fetchAgentLabConversations(url)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reads fresh after invalidation', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ conversations: [] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const url = conversationsListUrl()
    await fetchAgentLabConversations(url)
    invalidateAgentLabConversations()
    await fetchAgentLabConversations(url)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await fetchAgentLabConversations(url, { fresh: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('builds the debounced title-search URL with q, limit and offset, and never caches searches', async () => {
    expect(conversationsListUrl({ q: 'calendar' })).toBe('/api/agent-lab/conversations?limit=5&q=calendar')
    expect(conversationsListUrl({ q: '  calendar ', offset: 5 })).toBe('/api/agent-lab/conversations?limit=5&offset=5&q=calendar')
    expect(conversationsListUrl({ q: 'a b&c' })).toBe('/api/agent-lab/conversations?limit=5&q=a+b%26c')
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ conversations: [] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const url = conversationsListUrl({ q: 'calendar' })
    await fetchAgentLabConversations(url)
    await fetchAgentLabConversations(url)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('aborts a stale search when the caller cancels it', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    }))
    vi.stubGlobal('fetch', fetchMock)
    const ac = new AbortController()
    const pending = fetchAgentLabConversations(conversationsListUrl({ q: 'cal' }), { signal: ac.signal })
    ac.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('agent list SSE singleton', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shares one EventSource across subscribers and refreshes on agents_changed', () => {
    const instances: FakeES[] = []
    class FakeES {
      url: string
      listeners = new Map<string, Set<() => void>>()
      closed = false
      constructor(url: string) {
        this.url = url
        instances.push(this)
      }
      addEventListener(type: string, fn: () => void) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set())
        this.listeners.get(type)!.add(fn)
      }
      close() {
        this.closed = true
      }
      emit(type: string) {
        for (const fn of this.listeners.get(type) ?? []) fn()
      }
    }
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('EventSource', FakeES)
    const a = vi.fn()
    const b = vi.fn()
    const offA = subscribeAgentsEvents(a)
    const offB = subscribeAgentsEvents(b)
    expect(instances).toHaveLength(1)
    expect(instances[0].url).toBe(AGENTS_EVENTS_URL)
    expect(agentsEventsConnectionCount()).toBe(1)
    instances[0].emit('ready')
    expect(a).not.toHaveBeenCalled()
    instances[0].emit('agents_changed')
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
    instances[0].emit('ready')
    expect(a).toHaveBeenCalledTimes(2)
    offA()
    expect(instances[0].closed).toBe(false)
    offB()
    expect(instances[0].closed).toBe(true)
    expect(agentsEventsConnectionCount()).toBe(0)
  })
})
