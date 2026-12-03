import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import fs from 'node:fs'
import { ProgressDock, TurnSummary } from '@/components/agent-lab/agent-lab-progress'
import { CustomerThread } from '@/components/agent-lab/agent-lab-chat'
import type { ProgressItem, StepInfo } from '@/lib/agent-lab/progress'

const OUT = process.env.UI_PREVIEW_DIR
const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString()
const user = (text: string, s: number) => ({ id: `u${s}`, ts: ago(s), type: 'message', role: 'user', text }) as ProgressItem
const agent = (id: string, text: string, s: number) => ({ id, ts: ago(s), type: 'message', role: 'agent', text }) as ProgressItem
const step = (id: string, s: number, st: Partial<StepInfo>) =>
  ({ id, ts: ago(s), type: 'action', step: { callId: id, kind: 'other', state: 'running', label: 'x', ...st } }) as ProgressItem

const plan = (active: number) =>
  ['Look up competitor prices', 'Compare them with yours', 'Write the summary report', 'Check the numbers and save it'].map((text, i) => ({
    text,
    status: i < active ? 'done' : i === active ? 'active' : 'pending',
  })) as StepInfo['plan']

const research: ProgressItem[] = [
  user('Compare our prices with our top 3 competitors and write me a short report', 80),
  agent('a1', "On it. I'll update you here as I go.", 79),
  step('t1', 70, { kind: 'plan', state: 'done', label: 'Updating the plan', quiet: true, plan: plan(0) }),
  step('t2', 60, { kind: 'search', state: 'done', label: 'Searching the web for competitor prices' }),
  step('t3', 40, { kind: 'plan', state: 'done', label: 'Updating the plan', quiet: true, plan: plan(1) }),
  agent('a2', 'Found three solid sources — comparing them with your price list.', 35),
  step('t4', 20, { kind: 'read', state: 'done', label: 'Reading price-list.csv' }),
  step('t5', 5, { kind: 'search', state: 'running', label: 'Searching the web for Acme Co pricing 2026' }),
]

const html = (body: string) => `<!doctype html><html class="dark"><head><meta charset="utf-8"><link rel="stylesheet" href="app.css"><style>html,body{background:var(--background);color:var(--foreground);font-family:ui-sans-serif,system-ui,sans-serif}</style></head><body><div style="max-width:760px;margin:24px auto;border:1px solid var(--border);border-radius:12px;overflow:hidden;background:var(--background);display:flex;flex-direction:column"><div class="px-4 py-5 sm:px-6 flex flex-col gap-4" style="min-height:160px">${body.split('<!--dock-->')[0]}</div>${body.split('<!--dock-->')[1] ?? ''}</div></body></html>`
const save = (name: string, body: string) => {
  if (OUT) fs.writeFileSync(`${OUT}/${name}.html`, html(body))
}
const thread = (items: ProgressItem[], live: boolean) => renderToStaticMarkup(<CustomerThread items={items as never} live={live} />)
const dock = (items: ProgressItem[], live: boolean, extra: object = {}) => renderToStaticMarkup(<ProgressDock items={items} live={live} {...extra} />)

describe('customer progress UI', () => {
  it('while working: no tool rows, no narration bubbles, one status line, a plan with the current step', () => {
    const t = thread(research, true)
    const d = dock(research, true)
    save('1-working', `${t}<!--dock-->${d}`)
    expect(t).toContain('On it. I&#x27;ll update you here')
    expect(t).not.toContain('Found three solid sources')
    expect(t).not.toMatch(/Searching the web|Reading price-list|Working ·|step/i)
    expect(d.match(/data-testid="status-line"/g)).toHaveLength(1)
    expect(d).toContain('Searching the web for Acme Co pricing 2026')
    expect(d).toContain('Step 2 of 4')
    expect(d).toMatch(/data-plan-status="active"[^>]*>(?:(?!<li)[\s\S])*Compare them with yours/)
    expect(d).toContain('type <span class="font-medium">stop</span>')
    expect(d).not.toMatch(/token|cache|bash|tool/i)
  })

  it('thirty calls are still one status line', () => {
    const many = [user('go', 100), ...Array.from({ length: 30 }, (_, i) => step(`c${i}`, 90 - i, { kind: 'read', state: i === 29 ? 'running' : 'done', label: `Reading file-${i}.md` }))]
    const d = dock(many, true)
    expect(d.match(/data-testid="status-line"/g)).toHaveLength(1)
    expect(d).toContain('Reading file-29.md')
    expect(thread(many, true)).not.toContain('Reading file')
  })

  it('queue and snag states', () => {
    const q = [user('go', 30), step('q', 20, { kind: 'queue', label: 'Waiting in line', queue: 3 })]
    save('2-queued', `${thread(q, true)}<!--dock-->${dock(q, true)}`)
    expect(dock(q, true)).toContain('Waiting in line, you&#x27;re number 3')
    const s = [user('go', 30), step('a', 20, { kind: 'run', state: 'failed', label: 'x' })]
    save('3-snag', `${thread(s, true)}<!--dock-->${dock(s, true)}`)
    expect(dock(s, true)).toContain('Hit a snag, trying another way')
  })

  it('when done: the dock is gone, only the answer shows, with a closed "What I did"', () => {
    const done = [...research.slice(0, -1), step('t5', 5, { kind: 'search', state: 'done', label: 'Searching the web for Acme Co pricing 2026' }),
      agent('a3', 'Here is your report: you are about 8% cheaper than the average. I saved it as price-report.md.', 2)]
    const t = thread(done, false)
    expect(dock(done, false)).toBe('')
    expect(t).toContain('Here is your report')
    expect(t).not.toContain('Found three solid sources')
    expect(t).toContain('What I did')
    save('4-done', `${t}${renderToStaticMarkup(<TurnSummary lines={['✓ Look up competitor prices', '✓ Compare them with yours', '✓ Write the summary report', 'Along the way: 3 web searches, 1 file read, wrote price-report.md.', 'Took 1m 18s.']} />).replace('<button', '<button data-x')}<!--dock-->`)
  })

  it('admin detail strip', () => {
    const d = dock(research, true, { stats: true })
    save('5-admin-dock', `<!--dock-->${d}`)
    expect(d).toContain('data-testid="admin-stats"')
    expect(dock(research, true)).not.toContain('admin-stats')
  })
})
