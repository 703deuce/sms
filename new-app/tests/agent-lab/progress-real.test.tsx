import { it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import fs from 'node:fs'
import events from './fixtures/engine-chat-events.json'
import { toAgentLabItems } from '@/lib/server/agent-lab'
import { ProgressDock } from '@/components/agent-lab/agent-lab-progress'
import { CustomerThread } from '@/components/agent-lab/agent-lab-chat'
import { splitTurns, type ProgressItem } from '@/lib/agent-lab/progress'

const OUT = process.env.UI_PREVIEW_DIR
it('real test-chat turn (airports report), at three moments', () => {
  const items = toAgentLabItems(events as never) as unknown as ProgressItem[]
  const turn = splitTurns(items).find((t) => t.some((i) => i.step?.plan?.some((p) => /airports/i.test(p.text))))!
  expect(turn).toBeTruthy()
  // Re-time the turn so "elapsed" reads naturally
  const shift = Date.now() - Date.parse(turn[turn.length - 1].ts) - 2000
  const timed = turn.map((i) => ({ ...i, ts: new Date(Date.parse(i.ts) + shift).toISOString() }))
  const cuts = [0.3, 0.65, 1]
  cuts.forEach((c, n) => {
    const part = timed.slice(0, Math.max(2, Math.floor(timed.length * c)))
    const live = c < 1
    const t = renderToStaticMarkup(<CustomerThread items={part as never} live={live} />)
    const d = renderToStaticMarkup(<ProgressDock items={part} live={live} />)
    expect(t).not.toMatch(/bash|todo_write|read_ref|web_fetch|\/workspace/)
    if (OUT) fs.writeFileSync(`${OUT}/real-${n + 1}.html`, fs.readFileSync(`${OUT}/1-working.html`, 'utf8').replace(/<body>[\s\S]*<\/body>/, `<body><div style="max-width:760px;margin:24px auto;border:1px solid var(--border);border-radius:12px;overflow:hidden;background:var(--background);display:flex;flex-direction:column"><div class="px-4 py-5 sm:px-6 flex flex-col gap-4" style="min-height:160px">${t}</div>${d}</div></body>`))
  })
})
