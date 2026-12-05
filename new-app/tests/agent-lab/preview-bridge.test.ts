import { describe, expect, it } from 'vitest'
import { addLog, bridgeQuery, buildContext, describeView, newBridgeSession, PreviewBridge, type PreviewLog } from '@/lib/agent-lab/preview-bridge'

describe('builder preview bridge (select-and-ask + handshake)', () => {
  it('makes an unguessable session and puts it in the frame query', () => {
    const a = newBridgeSession()
    expect(a).toMatch(/^[0-9a-f]{36}$/)
    expect(a).not.toBe(newBridgeSession())
    expect(bridgeQuery('https://transovo.ai', a)).toBe(`?al-edit=${encodeURIComponent('https://transovo.ai')}&al-s=${a}`)
  })

  it('keeps one copy of a repeated problem, newest last, capped', () => {
    let l: PreviewLog[] = []
    l = addLog(l, { kind: 'runtime', text: 'x is undefined', at: 1 })
    l = addLog(l, { kind: 'network', method: 'GET', url: '/api/a', status: 500, at: 2 })
    l = addLog(l, { kind: 'runtime', text: 'x is undefined', at: 3 })
    expect(l.map((x) => x.at)).toEqual([2, 3])
    for (let i = 0; i < 50; i++) l = addLog(l, { kind: 'console', level: 'error', text: `e${i}`, at: 10 + i })
    expect(l).toHaveLength(40)
    expect(l.at(-1)?.text).toBe('e49')
  })

  it('describes the view from page state and skips an empty context', () => {
    expect(describeView({ pane: 'preview', device: 'phone', path: '/menu', title: 'Menu', app: 'bakery' })).toBe('The customer is looking at the preview pane of the live preview of bakery at phone size, page /menu ("Menu").')
    expect(buildContext({ view: 'preview', viewDescription: '', selected: [], logs: [] })).toBeNull()
    const c = buildContext({ view: 'preview', viewDescription: 'v', selected: Array.from({ length: 7 }, (_, i) => ({ tag: 'p', selector: `p:nth-of-type(${i + 1})` })), logs: [] })
    expect(c?.selected).toHaveLength(5)
  })

  it('accepts a hello only from the frame window, its origin and the session; drops other load ids', () => {
    const got: unknown[] = []
    const posted: Array<{ msg: any; origin: string; ports: MessagePort[] }> = []
    const frame = { postMessage: (msg: unknown, origin: string, ports: MessagePort[]) => posted.push({ msg, origin, ports }) } as unknown as Window
    const b = new PreviewBridge('s'.repeat(36), (m) => got.push(m), () => frame, 'https://x.sites.transovo.ai')
    const ev = (data: unknown, origin = 'https://x.sites.transovo.ai', source: unknown = frame) => ({ data, origin, source }) as MessageEvent
    expect(b.handleWindowMessage(ev({ source: 'agentlab-visual', type: 'hello', protocol: 2, session: 'wrong', load: 'L1' }))).toBe(false)
    expect(b.handleWindowMessage(ev({ source: 'agentlab-visual', type: 'hello', protocol: 2, session: 's'.repeat(36), load: 'L1' }, 'https://evil.example'))).toBe(false)
    expect(b.handleWindowMessage(ev({ source: 'agentlab-visual', type: 'hello', protocol: 2, session: 's'.repeat(36), load: 'L1' }, undefined, {}))).toBe(false)
    expect(b.handleWindowMessage(ev({ source: 'agentlab-visual', type: 'hello', protocol: 2, session: 's'.repeat(36), load: 'L1' }))).toBe(true)
    expect(b.connected).toBe(true)
    expect(posted[0].msg).toMatchObject({ type: 'port', session: 's'.repeat(36), load: 'L1' })
    expect(posted[0].ports).toHaveLength(1)
    // once the port is up, window messages are ignored (only the private port counts)
    expect(b.handleWindowMessage(ev({ source: 'agentlab-visual', type: 'selected', elements: [] }))).toBe(false)
    b.reset()
  })
})
