// @vitest-environment happy-dom
/**
 * Live updates must recover from every way the chat's stream can die or stall (Dec 5 2026: a test chat sat on
 * "Thinking about your request…" for an hour after its live stream dropped, with no banner, until a full reload).
 * Renders the real chat page with a fake EventSource and fake timers:
 *  - an open stream that goes silent (no ping) is dropped and reopened after the stall window, and the history is
 *    reloaded so the missed reply and the finished status show;
 *  - a reconnect attempt that never gets an answer (EventSource stuck in CONNECTING) is retried the same way;
 *  - a stream the server closed for good (CLOSED) is retried with backoff, without waiting for the tab to be used;
 *  - pings keep a quiet but healthy stream open (no reconnect while the agent is busy for minutes).
 */
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const CHAT = 'fbef6929-a721-4b8f-b00b-32add63c15a3'

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(`c=${CHAT}`),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/app/agent-lab',
}))

class FakeEventSource {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSED = 2
  static all: FakeEventSource[] = []
  readyState = FakeEventSource.CONNECTING
  listeners = new Map<string, Array<(e: MessageEvent) => void>>()
  constructor(public url: string) {
    FakeEventSource.all.push(this)
  }
  addEventListener(type: string, fn: (e: MessageEvent) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn])
  }
  removeEventListener() {}
  close() {
    this.readyState = FakeEventSource.CLOSED
  }
  emit(type: string, data: unknown = {}) {
    if (type === 'open') this.readyState = FakeEventSource.OPEN
    for (const fn of this.listeners.get(type) ?? []) fn(new MessageEvent(type, { data: JSON.stringify(data) }))
  }
  fail(closed: boolean) {
    this.readyState = closed ? FakeEventSource.CLOSED : FakeEventSource.CONNECTING
    for (const fn of this.listeners.get('error') ?? []) fn(new MessageEvent('error'))
  }
  static live() {
    return FakeEventSource.all.filter((e) => e.url.includes(`/conversations/${CHAT}/live`))
  }
  static current() {
    return FakeEventSource.live().at(-1)!
  }
}

const first = { id: 'h-1', ts: '2026-12-05T07:59:32.000Z', type: 'message', role: 'user', text: 'Build me a boiler repair site' }
const ack = { id: 'h-5', ts: '2026-12-05T07:59:49.000Z', type: 'message', role: 'agent', text: 'On it, starting with research.' }
const final = { id: 'h-559', ts: '2026-12-05T08:16:58.000Z', type: 'message', role: 'agent', text: 'Your site is live: Providence Heat.' }
let history: { items: unknown[]; status: string; lastTs: string | null }
let historyLoads = 0

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date('2026-12-05T07:59:50Z'))
  FakeEventSource.all = []
  historyLoads = 0
  history = { items: [first, ack], status: 'running', lastTs: ack.ts }
  ;(globalThis as any).EventSource = FakeEventSource
  ;(window as any).EventSource = FakeEventSource
  Element.prototype.scrollIntoView = () => {}
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/jobs')) return json({ jobs: [], active: 0 })
    if (url.includes('/tasks')) return json({ task: null })
    if (url.includes('conversation-map')) return json({ map: { [CHAT]: 'agent-lab' } })
    if (url.endsWith(`/api/agent-lab/conversations/${CHAT}`)) {
      historyLoads++
      return json(history)
    }
    if (url.endsWith('/api/agent-lab/conversations')) return json({ conversations: [{ id: CHAT, status: history.status, title: 'Boiler site' }] })
    if (url.includes('/agents')) return json({ items: [{ id: 'agent-lab', name: 'AgentLab', is_default: true, conversation_id: CHAT }], default_id: 'agent-lab' })
    return json({ items: [], files: [], handoffs: [], map: {} })
  }) as any
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

async function flush(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

async function openChat() {
  const { AgentLabChat } = await import('@/components/agent-lab/agent-lab-chat')
  render(<AgentLabChat />)
  for (let i = 0; i < 20 && FakeEventSource.live().length === 0; i++) await flush(50)
  expect(FakeEventSource.live()).toHaveLength(1)
  await act(async () => FakeEventSource.current().emit('open'))
  await act(async () => FakeEventSource.current().emit('status', { status: 'running' }))
  expect(screen.getByText('On it, starting with research.')).toBeTruthy()
}

describe('agent-lab live stream watchdog', () => {
  it('silently stalled open stream: reconnects after the stall window and catches up from history', async () => {
    await openChat()
    const loadsBefore = historyLoads
    const stalled = FakeEventSource.current()
    // The job finishes on the server while the stream delivers nothing at all (no items, no pings).
    history = { items: [first, ack, final], status: 'finished', lastTs: final.ts }
    await flush(40_000)
    expect(FakeEventSource.live()).toHaveLength(1)
    expect(screen.queryByText('Your site is live: Providence Heat.')).toBeNull()
    await flush(15_000)
    expect(stalled.readyState).toBe(FakeEventSource.CLOSED)
    expect(historyLoads).toBeGreaterThan(loadsBefore)
    expect(screen.getByText('Your site is live: Providence Heat.')).toBeTruthy()
    // ...and it follows live again, from the newest event it now has.
    expect(FakeEventSource.live()).toHaveLength(2)
    expect(FakeEventSource.current().url).toContain(`after=${encodeURIComponent(final.ts)}`)
  })

  it('reconnect attempt that never gets an answer (stuck CONNECTING, no error event) is retried', async () => {
    await openChat()
    const es = FakeEventSource.current()
    // The connection drops; the browser starts its own reconnect, which then hangs with no answer and no further error.
    await act(async () => es.fail(false))
    await flush(60_000)
    expect(es.readyState).toBe(FakeEventSource.CLOSED)
    expect(FakeEventSource.live().length).toBeGreaterThanOrEqual(2)
  })

  it('pings keep a quiet, healthy stream open (no reconnect while the agent works for minutes)', async () => {
    await openChat()
    const es = FakeEventSource.current()
    for (let i = 0; i < 20; i++) {
      await flush(15_000)
      await act(async () => es.emit('ping'))
    }
    expect(FakeEventSource.live()).toHaveLength(1)
    expect(es.readyState).toBe(FakeEventSource.OPEN)
  })

  it('stream closed for good by the server (CLOSED) is retried with backoff, not only when the tab is used again', async () => {
    await openChat()
    await act(async () => FakeEventSource.current().fail(true))
    await flush(1_500)
    expect(FakeEventSource.live()).toHaveLength(2)
    // The retry is refused too: the next wait is longer (2 s), and it still retries on its own.
    await act(async () => FakeEventSource.current().fail(true))
    await flush(1_500)
    expect(FakeEventSource.live()).toHaveLength(2)
    await flush(1_000)
    expect(FakeEventSource.live()).toHaveLength(3)
    // Once a stream opens the banner clears and the backoff resets.
    await act(async () => FakeEventSource.current().emit('open'))
    expect(screen.queryByText(/Live updates/)).toBeNull()
  })

  it('a dropped stream that the browser reconnects by itself is left to the browser (no extra reconnect)', async () => {
    await openChat()
    const es = FakeEventSource.current()
    await act(async () => es.fail(false))
    await flush(3_000)
    await act(async () => es.emit('open'))
    for (let i = 0; i < 6; i++) {
      await flush(15_000)
      await act(async () => es.emit('ping'))
    }
    expect(FakeEventSource.live()).toHaveLength(1)
  })
})
