/**
 * The live route's own end of the stream (harness chats): it must say it is alive at once and keep saying so, and it
 * must end the stream (so the browser reconnects) when the browser leaves or when the chat host never answers, even
 * while the upstream follow is still stuck opening.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const follow = vi.fn()
vi.mock('@/lib/server/agent-lab-harness', () => ({
  isHarnessChat: async () => true,
  harnessChat: async () => undefined,
  harnessFollow: (...args: unknown[]) => follow(...args),
  harnessItems: () => [],
  turnEndStatus: () => 'finished',
}))
vi.mock('@/lib/server/agent-lab', () => ({
  isConversationId: () => true,
  redactSecrets: (s: string) => s,
  runnerJson: async () => ({ items: [] }),
  toAgentLabItems: () => [],
}))
vi.mock('@/lib/server/agent-lab-files', () => ({ linkifyAgentFiles: (s: string) => s }))
vi.mock('@/lib/server/agent-lab-live', () => ({ openConversationEvents: () => () => {}, statusFromEvent: () => null }))
vi.mock('@/lib/server/agent-lab-reminders', () => ({ earlier: (s: string) => s, reminderItems: async () => [] }))

const ID = 'fbef6929-a721-4b8f-b00b-32add63c15a3'
const dec = new TextDecoder()

beforeEach(() => {
  vi.useFakeTimers()
  follow.mockReset()
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function open(abort = new AbortController()) {
  const { GET } = await import('@/app/api/agent-lab/conversations/[id]/live/route')
  const res = await GET(new Request(`http://x/api/agent-lab/conversations/${ID}/live`, { signal: abort.signal }), { params: Promise.resolve({ id: ID }) })
  const reader = res.body!.getReader()
  let text = ''
  let done = false
  const pump = (async () => {
    for (;;) {
      const r = await reader.read()
      if (r.done) break
      text += dec.decode(r.value)
    }
    done = true
  })()
  return { abort, read: () => text, isDone: () => done, pump }
}

describe('live route (harness chats)', () => {
  it('sends a ping at once and every 15 s while the upstream is quiet', async () => {
    follow.mockImplementation(() => new Promise(() => {}))
    const s = await open()
    await vi.advanceTimersByTimeAsync(0)
    expect(s.read()).toContain('retry: 3000')
    expect(s.read().match(/event: ping/g)).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(45_000)
    expect(s.read().match(/event: ping/g)).toHaveLength(4)
    s.abort.abort()
  })

  it('ends the stream when the browser leaves, even while the follow is still stuck opening', async () => {
    follow.mockImplementation(() => new Promise(() => {}))
    const s = await open()
    await vi.advanceTimersByTimeAsync(0)
    s.abort.abort()
    await vi.advanceTimersByTimeAsync(0)
    expect(s.isDone()).toBe(true)
    // ...and the abort reaches the follow, so the upstream stream is cancelled too.
    expect((follow.mock.calls[0][1] as AbortSignal).aborted).toBe(true)
  })

  it('ends the stream (browser reconnects) when the chat host never sends its first frame', async () => {
    follow.mockImplementation(() => new Promise(() => {}))
    const s = await open()
    await vi.advanceTimersByTimeAsync(239_000)
    expect(s.isDone()).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(s.isDone()).toBe(true)
  })

  it('keeps a stream whose follow delivered its snapshot, however quiet the turn is afterwards', async () => {
    follow.mockImplementation((_id: string, _signal: AbortSignal, on: { snapshot: () => void }) => {
      on.snapshot()
      return new Promise(() => {})
    })
    const s = await open()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(s.isDone()).toBe(false)
    s.abort.abort()
  })

  it('ends the stream when the follow ends or fails, so the browser reconnects and follows again', async () => {
    follow.mockImplementation(async () => {
      throw new Error('api gateway: Remote stream WebSocket closed')
    })
    const s = await open()
    await vi.advanceTimersByTimeAsync(0)
    expect(s.isDone()).toBe(true)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('Remote stream WebSocket closed'))
  })
})
