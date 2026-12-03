import { describe, expect, it } from 'vitest'
import events from './fixtures/engine-chat-events.json'
import { toAgentLabItems } from '@/lib/server/agent-lab'
import { deriveProgress, narrationLine, splitTurns, summarizeTurn, visibleAgentMessageIds, type ProgressItem } from '@/lib/agent-lab/progress'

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
