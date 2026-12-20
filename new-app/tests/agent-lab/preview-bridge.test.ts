import { describe, expect, it } from 'vitest'
import { addLog, bridgeQuery, buildContext, describeView, newBridgeSession, PreviewBridge, type PreviewLog, type SelectedElement } from '@/lib/agent-lab/preview-bridge'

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

describe('BLD-FEAT-019 overlay source.src "file:start:end" is sent as a plain file path', () => {
  const cases: Array<[string, string]> = [
    ['index.html:13522:17494', 'index.html'],
    ['index.html:378:399', 'index.html'],
    ['src/app/page.tsx:10:42', 'src/app/page.tsx'],
  ]
  it('sourceFilePath strips a trailing :start:end and keeps plain paths', async () => {
    const { sourceFilePath } = await import('@/lib/agent-lab/preview-bridge')
    for (const [raw, file] of cases) expect(sourceFilePath(raw)).toBe(file)
    expect(sourceFilePath('index.html')).toBe('index.html')
    expect(sourceFilePath('src/app/page.tsx')).toBe('src/app/page.tsx')
    expect(sourceFilePath(null)).toBeNull()
    expect(sourceFilePath('')).toBeNull()
  })

  it('Move down / reorder sends the clean file with the line/col from data-transovo-loc', async () => {
    const { sectionsFromPreview, planSingleSectionMove, planReorderRequests } = await import('@/lib/agent-lab/preview-bridge')
    for (const [raw, file] of cases) {
      const el: SelectedElement = {
        tag: 'section', selector: 'section#menu', text: 'Menu', attrs: { id: 'menu', 'data-transovo-loc': file + ':218:3' },
        source: { src: raw, id: null, exact: true },
      }
      const [sec] = sectionsFromPreview(el)
      expect(sec.file).toBe(file)
      const [down] = planSingleSectionMove(sec, 'down', 'desktop', 'coffee-roastery')
      expect(down).toEqual({ action: 'reorder', file, app: 'coffee-roastery', line: 218, col: 3, elementId: 'menu', viewport: 'desktop', value: { direction: 'down' }, rebuild: true })

      const kids = [1, 2, 3].map((n) => ({ ...el, selector: 'section:nth-of-type(' + n + ')', attrs: { 'data-transovo-loc': file + ':' + (200 + n) + ':3' } }))
      const container: SelectedElement = { tag: 'main', selector: 'main', source: { src: raw, id: null, exact: true }, children: kids }
      const steps = planReorderRequests(sectionsFromPreview(container), 0, 2)
      expect(steps.map((s) => s.file)).toEqual([file, file])
      expect(steps[0]).toMatchObject({ line: 201, col: 3 })
    }
  })

  it('nudge, spacing, align and reset patches carry the clean file', async () => {
    const { buildVisualEditPatch, toVisualEditRequest } = await import('@/lib/agent-lab/preview-bridge')
    for (const [raw, file] of cases) {
      const el: SelectedElement = { tag: 'section', selector: 'section#menu', attrs: { 'data-transovo-loc': file + ':218:3' }, source: { src: raw, id: 'menu', exact: true } }
      for (const action of ['nudge', 'spacing', 'align', 'reset', 'reorder'] as const) {
        const req = toVisualEditRequest(buildVisualEditPatch(el, action, { nudgeX: 4 }), 'desktop', 'coffee-roastery')
        expect(req.file).toBe(file)
        expect(req).toMatchObject({ line: 218, col: 3 })
      }
      // defensive: a raw src handed in as patch.file is cleaned too
      expect(toVisualEditRequest({ ...buildVisualEditPatch(el, 'nudge', {}), file: raw }).file).toBe(file)
    }
  })
})
