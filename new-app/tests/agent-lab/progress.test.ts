import { describe, expect, it } from 'vitest'
import events from './fixtures/engine-chat-events.json'
import { toAgentLabItems } from '@/lib/server/agent-lab'
import { deriveProgress, fmtElapsed, stepFromAcp, narrationLine, normalizeEventTimestamp, parseEventTime, splitTurns, summarizeTurn, visibleAgentMessageIds, type ProgressItem } from '@/lib/agent-lab/progress'

const items = toAgentLabItems(events as never) as unknown as ProgressItem[]
const INTERNAL = /[\\/]\w+\/|_[a-z]+_|\bbash\b|\bread_ref\b|\btodo_write\b|\bweb_fetch\b|call_[0-9a-f]{6}|\{|"/i

describe('engine chat progress (real events from a test chat)', () => {
  it('maps the engine tool events to plain steps', () => {
    const steps = items.filter((i) => i.step)
    expect(steps.length).toBeGreaterThan(50)
    for (const s of steps) expect(s.step!.label).not.toMatch(INTERNAL)
  })

  it('never shows tool wording on the one status line, at any point of any turn', () => {
    const lines = new Set<string>()
    for (const turn of splitTurns(items)) {
      for (let n = 1; n <= turn.length; n++) {
        const p = deriveProgress(turn.slice(0, n), true)
        if (p.line) lines.add(p.line)
        expect(p.line).not.toMatch(INTERNAL)
        expect(p.line.length).toBeLessThan(130)
        for (const row of p.plan) expect(row.text).not.toMatch(INTERNAL)
      }
    }
    console.log([...lines].slice(0, 40).join('\n'))
    expect(lines.size).toBeGreaterThan(5)
  })

  it('has no status line when the turn is finished', () => {
    for (const turn of splitTurns(items)) expect(deriveProgress(turn, false).line).toBe('')
  })

  it('hides narration but keeps the acknowledgement and the final answer', () => {
    let hiddenSome = false
    for (const turn of splitTurns(items)) {
      const agent = turn.filter((i) => i.type === 'message' && i.role === 'agent')
      const keep = visibleAgentMessageIds(turn, false)
      if (agent.length) expect(keep.has(agent[agent.length - 1].id)).toBe(true)
      if (keep.size < agent.length) hiddenSome = true
    }
    expect(hiddenSome).toBe(true)
  })

  it('summarises a finished turn in plain lines', () => {
    const turn = splitTurns(items).find((t) => t.filter((i) => i.step && !i.step.quiet).length > 8)!
    const lines = summarizeTurn(turn)
    console.log(lines.join('\n'))
    expect(lines.length).toBeGreaterThan(0)
    for (const l of lines) expect(l).not.toMatch(/\bbash\b|call_|\{/)
  })
})

describe('status line rules', () => {
  const t = (n: number) => `2026-12-02T10:00:${String(n).padStart(2, '0')}Z`
  const user = { id: 'u', ts: t(0), type: 'message', role: 'user', text: 'do it' } as ProgressItem
  const step = (id: string, state: 'running' | 'done' | 'failed', label: string, extra = {}) =>
    ({ id, ts: t(Number(id.replace(/\D/g, '')) || 1), type: 'action', step: { callId: id.replace(/-.*/, ''), kind: 'other', state, label, ...extra } }) as ProgressItem

  it('one line overwrites itself: 30 calls still give one line', () => {
    const list: ProgressItem[] = [user]
    for (let i = 1; i <= 30; i++) list.push(step(`c${i}-s`, 'running', `Reading file${i}.md`), step(`c${i}-e`, 'done', `Reading file${i}.md`, { callId: `c${i}` }))
    const p = deriveProgress(list.map((x, i) => (x.step ? { ...x, step: { ...x.step, callId: `c${Math.ceil(i / 2)}` } } : x)), true)
    expect(p.line).toBe('Reading file30.md')
    expect(p.steps).toBe(30)
  })

  it('shows queue position, retry and needs-you states', () => {
    expect(deriveProgress([user, step('q1', 'running', 'Waiting in line', { kind: 'queue', queue: 3 })], true).line).toMatch(/number 3/)
    expect(deriveProgress([user, step('q1', 'running', 'Waiting in line', { kind: 'queue', queue: 1 })], true).line).toMatch(/next in line/)
    expect(deriveProgress([user, step('a1', 'failed', 'x')], true).line).toBe('Hit a snag, trying another way')
    expect(deriveProgress([user, step('a1', 'failed', 'x'), step('a2', 'failed', 'x'), step('a3', 'failed', 'x')], true).line).toBe('Still working through a problem')
    expect(deriveProgress([user, step('a1', 'running', 'x')], true, { needsYou: true }).line).toBe('Waiting for your answer')
  })

  it('plan: current step highlighted, step number', () => {
    const plan = [{ text: 'Research', status: 'done' }, { text: 'Write', status: 'active' }, { text: 'Check', status: 'pending' }]
    const p = deriveProgress([user, step('p1', 'done', 'Updating the plan', { kind: 'plan', quiet: true, plan })], true)
    expect(p.planStep).toBe(2)
    expect(p.plan[1].status).toBe('active')
  })

  it('narration lines are short and free of paths', () => {
    expect(narrationLine('\n\nFound strong initial sources — now gathering the coffee milestones.')).toBe('Found strong initial sources')
    expect(narrationLine('Saved to /workspace/out/x.md now')).toBe('')
  })
})

describe('event timestamps (elapsed timer)', () => {
  // The live bug: a job that had just started at 8:39 PM EST showed "13h 1m".
  // Engine ts is zone-less Eastern wall time. Date.parse in UTC+8 is 13 hours off.
  const naive = '2026-12-02T20:39:20.878863'
  const instant = Date.parse('2026-12-03T01:39:20.878Z') // 8:39:20.878 PM EST

  it('treats zone-less engine times as America/New_York, not the machine local zone', () => {
    expect(parseEventTime(naive)).toBe(instant)
    expect(parseEventTime('2026-12-02T20:39:20.878863Z')).toBe(Date.parse('2026-12-02T20:39:20.878Z'))
    expect(parseEventTime('2026-12-03T01:39:20.878Z')).toBe(instant)
    expect(normalizeEventTimestamp(naive)).toBe('2026-12-03T01:39:20.878Z')
  })

  it('does not show hours on a job that started a minute ago', () => {
    const now = instant + 65_000
    const startedAt = parseEventTime(naive)!
    expect(fmtElapsed(Math.max(0, now - startedAt))).toBe('1m 05s')
    // The broken Date.parse path in UTC+8 would have been ~13h
    expect(fmtElapsed(Math.max(0, now - startedAt)).startsWith('13h')).toBe(false)
  })

  it('accepts unix seconds or milliseconds', () => {
    const ms = instant
    const sec = ms / 1000
    expect(parseEventTime(ms)).toBe(ms)
    expect(parseEventTime(sec)).toBe(ms)
    expect(parseEventTime(String(ms))).toBe(ms)
    expect(parseEventTime(sec.toFixed(3))).toBe(ms)
  })

  it('sets startedAt from a naive user-message ts so a fresh turn is only seconds old', () => {
    const user = { id: 'u', ts: naive, type: 'message', role: 'user', text: 'research this' } as ProgressItem
    const p = deriveProgress([user], true)
    expect(p.startedAt).toBe(instant)
    expect(fmtElapsed(Math.max(0, instant + 12_000 - p.startedAt!))).toBe('12s')
  })
})

describe('browser steps (fe-chat harness, Dec 3)', () => {
  const plain = (t: string) => t
  const ev = (title: string, raw_input: Record<string, unknown> = {}, tool_kind = 'other') => ({ tool_call_id: 'c1', title, raw_input, tool_kind, status: 'in_progress' })
  it('names the site for a Playwright MCP browser call instead of "Using a connected app"', () => {
    const s = stepFromAcp(ev('mcp__playwright-mcp__browser_navigate: https://httpbin.org/cookies', { url: 'https://httpbin.org/cookies' }), plain)!
    expect(s.label).toBe('Browsing httpbin.org')
    expect(stepFromAcp(ev('mcp__playwright-mcp__browser_navigate: https://www.example.com/a'), plain)!.label).toBe('Browsing example.com')
  })
  it('a browser call without a URL still reads as browsing, never as a connected app', () => {
    expect(stepFromAcp(ev('mcp__playwright-mcp__browser_snapshot'), plain)!.label).toBe('Browsing the web')
    expect(stepFromAcp(ev('mcp__playwright-mcp__browser_click'), plain)!.label).toBe('Browsing the web')
  })
  it('reading the saved page snapshot is "Reading the web page", not a file name', () => {
    expect(stepFromAcp(ev('read: .playwright-mcp/page-2026-12-03T13-38-10-514Z.yml', { file_path: '.playwright-mcp/page-2026-12-03T13-38-10-514Z.yml' }, 'read'), plain)!.label).toBe('Reading the web page')
  })
  it('real connector tools keep the connected-app line', () => {
    expect(stepFromAcp(ev('mcp__composio__SHOPIFY_LIST_PRODUCTS'), plain)!.label).toBe('Using a connected app')
  })
})

describe('final answer next to the runner file list', () => {
  const t = (n: number) => `2026-12-03T16:00:${String(n).padStart(2, '0')}Z`
  const user = { id: 'u', ts: t(0), type: 'message', role: 'user', text: 'build it' } as ProgressItem
  const step = { id: 's1', ts: t(1), type: 'action', step: { callId: 's1', kind: 'other', state: 'done', label: 'Writing app' } } as ProgressItem
  const narr = { id: 'a1', ts: t(2), type: 'message', role: 'agent', text: 'Building your app now.' } as ProgressItem
  const answer = { id: 'a2', ts: t(3), type: 'message', role: 'agent', text: 'Your app is ready. **Try it here:** https://transovo.ai/api/agent-lab/preview/pbrj6xqxulzqmx5tk2x53/' } as ProgressItem
  const files = { id: 'a3', ts: t(4), type: 'message', role: 'agent', text: 'Files:\n- [README (MD)](/api/agent-lab/file?f=x)' } as ProgressItem
  it('keeps the last real answer when the final message is only the file list', () => {
    const keep = visibleAgentMessageIds([user, step, narr, answer, files], false)
    expect([...keep].sort()).toEqual(['a2', 'a3'])
  })
  it('still hides narration when the final message is a real answer', () => {
    const keep = visibleAgentMessageIds([user, step, narr, answer], false)
    expect([...keep]).toEqual(['a2'])
  })
})
