// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SidebarProvider } from '@/components/ui/sidebar'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const CHAT = 'fbef6929-a721-4b8f-b00b-32add63c15a3'

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams((globalThis as any).__cos9qs ?? ('c=' + CHAT)),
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
  constructor(public url: string) { FakeEventSource.all.push(this) }
  addEventListener(type: string, fn: (e: MessageEvent) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn])
  }
  removeEventListener() {}
  close() { this.readyState = FakeEventSource.CLOSED }
  emit(type: string, data: unknown = {}) {
    if (type === 'open') this.readyState = FakeEventSource.OPEN
    for (const fn of this.listeners.get(type) ?? []) fn(new MessageEvent(type, { data: JSON.stringify(data) }))
  }
  static live() { return FakeEventSource.all.filter((e) => e.url.includes('/conversations/' + CHAT + '/live')) }
}

const msgs = [
  { id: 'h-1', ts: '2026-12-25T19:00:00.000Z', type: 'message', role: 'user', text: 'Earlier question one' },
  { id: 'h-2', ts: '2026-12-25T19:00:01.000Z', type: 'message', role: 'agent', text: 'Earlier answer one' },
  { id: 'h-3', ts: '2026-12-25T19:00:02.000Z', type: 'message', role: 'user', text: 'Earlier question two' },
  { id: 'h-4', ts: '2026-12-25T19:00:03.000Z', type: 'message', role: 'agent', text: 'Earlier answer two' },
]

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

const calls: string[] = []
const scrolls: string[] = []

beforeEach(() => {
  (globalThis as any).__cos9qs = 'c=' + CHAT
  calls.length = 0
  scrolls.length = 0
  FakeEventSource.all = []
  ;(globalThis as any).EventSource = FakeEventSource
  ;(window as any).EventSource = FakeEventSource
  Element.prototype.scrollIntoView = function (opts?: any) {
    const text = (this.parentElement?.textContent || '').slice(0, 40)
    scrolls.push(JSON.stringify(opts ?? null) + ' itemsVisible=' + document.body.innerText.includes('Earlier answer two'))
  }
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = (init?.method || 'GET').toUpperCase()
    calls.push(method + ' ' + url)
    if (method === 'POST' && url.includes('/messages')) return json({ ok: true })
    if (url.includes('working-on')) return json({ jobs: [] })
    if (url.includes('/jobs')) return json({ jobs: [], active: 0 })
    if (url.includes('/tasks')) return json({ task: null })
    if (url.includes('conversation-map')) return json({ map: { [CHAT]: 'agent-lab' } })
    if (url.includes('/api/agent-lab/conversations/' + CHAT) && !url.includes('/live') && !url.includes('/workers')) {
      return json({ items: msgs, status: 'finished', lastTs: msgs[3].ts, hasMore: false })
    }
    if (url.includes('/api/agent-lab/conversations')) return json({ conversations: [{ id: CHAT, status: 'finished', title: 'Earlier' }], hasMore: false })
    if (url.includes('/agents')) return json({ items: [{ id: 'agent-lab', name: 'AgentLab', is_default: true, conversation_id: CHAT }], default_id: 'agent-lab' })
    if (url.includes('working-on')) return json({ jobs: [] })
    return json({ items: [], files: [], handoffs: [], map: {}, workers: [], jobs: [] })
  }) as any
})

afterEach(() => { cleanup() })

async function flush() {
  await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
}

describe('send scroll', () => {
  it('records what happens when sending in an open chat', async () => {
    const { AgentLabChat } = await import('@/components/agent-lab/agent-lab-chat')
    render(<SidebarProvider><AgentLabChat /></SidebarProvider>)
    for (let i = 0; i < 40 && !screen.queryAllByText('Earlier answer two').length; i++) await flush()
    expect(screen.getAllByText('Earlier answer two').length).toBeGreaterThan(0)
    const liveBefore = FakeEventSource.live().length
    const historyBefore = calls.filter((c) => c.includes('/conversations/' + CHAT) && c.startsWith('GET') && !c.includes('live') && !c.includes('workers') && !c.includes('jobs')).length
    scrolls.length = 0
    const box = document.querySelector('textarea') as HTMLTextAreaElement
    expect(box).toBeTruthy()
    await act(async () => {
      fireEvent.change(box, { target: { value: 'Please look this up' } })
    })
    const send = screen.getByRole('button', { name: 'Send' })
    await act(async () => { fireEvent.click(send) })
    const snapshots: string[] = []
    for (let i = 0; i < 15; i++) {
      snapshots.push(i + ': earlier=' + Boolean(screen.queryAllByText('Earlier answer two').length) + ' pending=' + Boolean(screen.queryAllByText('Please look this up').length) + ' live=' + FakeEventSource.live().length)
      await flush()
    }
    const historyAfter = calls.filter((c) => c.includes('/conversations/' + CHAT) && c.startsWith('GET') && !c.includes('live') && !c.includes('workers') && !c.includes('jobs')).length
    console.log('LIVE_BEFORE', liveBefore, 'LIVE_AFTER', FakeEventSource.live().length)
    console.log('HISTORY', historyBefore, historyAfter)
    console.log('SCROLLS', scrolls.join(' | '))
    console.log('SNAPS', snapshots.join(' || '))
    console.log('CALLS', calls.join(' || '))
    console.log('URL', window.location.href)
  })
})

  it('records send on a fresh chat that creates a conversation', async () => {
    (globalThis as any).__cos9qs = ''
    const NEW = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
    const prev = globalThis.fetch
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init?.method || 'GET').toUpperCase()
      calls.push(method + ' ' + url)
      if (method === 'POST' && url.endsWith('/api/agent-lab/conversations')) return json({ id: NEW })
      if (url.includes('/agents')) return json({ items: [{ id: 'agent-lab', name: 'AgentLab', is_default: true, conversation_id: null }], default_id: 'agent-lab' })
      if (url.includes('conversation-map')) return json({ map: {} })
      if (url.includes('working-on')) return json({ jobs: [] })
      if (url.includes('/jobs')) return json({ jobs: [], active: 0 })
      if (url.includes('/api/agent-lab/conversations/' + NEW) && !url.includes('/live')) return json({ items: [], status: 'running', lastTs: null })
      if (url.includes('/api/agent-lab/conversations')) return json({ conversations: [], hasMore: false })
      return json({ items: [], files: [], handoffs: [], map: {}, workers: [], jobs: [] })
    }) as any
    const { AgentLabChat } = await import('@/components/agent-lab/agent-lab-chat')
    render(<SidebarProvider><AgentLabChat /></SidebarProvider>)
    for (let i = 0; i < 30; i++) await flush()
    const box = document.querySelector('textarea') as HTMLTextAreaElement
    await act(async () => { fireEvent.change(box, { target: { value: 'Open GitHub and create an account' } }) })
    scrolls.length = 0
    const send = screen.getByRole('button', { name: 'Send' })
    await act(async () => { fireEvent.click(send) })
    const snapshots: string[] = []
    for (let i = 0; i < 12; i++) {
      snapshots.push(i + ': text=' + Boolean(screen.queryAllByText('Open GitHub and create an account').length) + ' loading=' + Boolean(document.querySelector('[aria-label="Loading conversation"]')) + ' live=' + FakeEventSource.all.filter(e => e.url.includes('/live')).length)
      await flush()
    }
    console.log('NEW_SCROLLS', scrolls.join(' | '))
    console.log('NEW_SNAPS', snapshots.join(' || '))
    console.log('NEW_CALLS', calls.join(' || '))
    console.log('NEW_STREAMS', FakeEventSource.all.map(e => e.url).join(' | '))
  })

