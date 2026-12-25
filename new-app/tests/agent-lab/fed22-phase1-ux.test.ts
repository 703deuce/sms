import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  approvalContract,
  blockedContract,
  changeContract,
  finishedContract,
  questionContract,
} from '@/lib/agent-lab/needs-you-contract'
import { planModeForChat } from '@/lib/agent-lab/plan-mode-gate'

const root = join(__dirname, '../..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8')

describe('P2-03 Needs you: zero polling and the surface contract', () => {
  it('loads Needs you without a timer and refreshes from events and the shared SSE stream', () => {
    const hook = read('components/agent-lab/ops/use-ops-data.ts')
    expect(hook).not.toMatch(/setInterval/)
    expect(hook).toContain('subscribeAgentsEvents')
    expect(hook).toContain('agentlab:needs-you-changed')
    expect(hook).toContain('agentlab:team-changed')
    expect(hook).toContain('agentlab:live-activity')
    const page = read('components/agent-lab/ops/work-pages.tsx')
    expect(page).not.toMatch(/setInterval/)
    expect(page).not.toMatch(/usePolled<[^\n]*>\([^\n]*,\s*[0-9]/)
    expect(page).toContain('/live`')
    expect(page).toContain("addEventListener('status'")
  })

  it('phrases finished items as what was done, with nothing needed', () => {
    expect(finishedContract('Weekly report', 'Sent the weekly report to Sam')).toEqual({
      did: 'Sent the weekly report to Sam.',
      need: null,
    })
    expect(finishedContract('Weekly report', null).need).toBeNull()
  })

  it('phrases blocked, question, approval, and change items as what was done and what is needed', () => {
    const blocked = blockedContract('Invoice follow-up', 'The inbox was unavailable')
    expect(blocked.did.startsWith('Tried to finish Invoice follow-up.')).toBe(true)
    expect(blocked.need).toBeTruthy()
    const q = questionContract('Logo', 'Which logo should I use?')
    expect(q.need).toBe('Which logo should I use?')
    const a = approvalContract('Pay the supplier', 'This charges $40')
    expect(a.need).toBe('Your OK before it goes ahead.')
    expect(changeContract('Allow sending email').need).toContain('Confirm')
    const page = read('components/agent-lab/ops/work-pages.tsx')
    expect(page).toContain("Here&apos;s what I did")
    expect(page).toContain("Here&apos;s what I need")
    expect(page).toContain('Recently finished')
  })
})

describe('P2-02 one working line and the composer Stop', () => {
  it('removes per-worker steer/stop chips and any Stop beside the working line', () => {
    const chat = read('components/agent-lab/agent-lab-chat.tsx')
    expect(chat).not.toContain('active-worker-bar')
    expect(chat).not.toContain('worker-steer-toggle')
    expect(chat).not.toContain('worker-stop-btn')
    expect(chat).not.toContain('steerWorkerId')
    const dock = read('components/agent-lab/agent-lab-progress.tsx')
    expect(dock).not.toContain('worker-status-stop')
    expect(dock).not.toContain('onStopWorker')
    expect(chat).toContain("workerLine={primaryBgWorker ? 'Working on your request' : null}")
  })

  it('keeps the inline composer Stop and cascades it to the turn, workers, and jobs', () => {
    const chat = read('components/agent-lab/agent-lab-chat.tsx')
    expect(chat).toContain('aria-label="Stop run"')
    expect(chat).toContain('(running || backgroundActive) && !draft.trim()')
    const stop = chat.slice(chat.indexOf('const stopRun = useCallback'), chat.indexOf('const stopRun = useCallback') + 1400)
    expect(stop).toContain('/stop`')
    expect(stop).toContain('/workers/abort`')
    expect(stop).toContain('/jobs/cancel`')
  })
})

describe('P2-16 Agent Lab stays out of plan mode; Builder keeps it', () => {
  it('allows plan mode only for Builder chats', () => {
    expect(planModeForChat('builder', true)).toBe(true)
    expect(planModeForChat('builder', false)).toBe(false)
    expect(planModeForChat('agent', true)).toBe(false)
    expect(planModeForChat(undefined, true)).toBe(false)
    expect(planModeForChat(null, true)).toBe(false)
  })

  it('gates both send routes and leaves the Builder plan controls in place', () => {
    const follow = read('app/api/agent-lab/conversations/[id]/messages/route.ts')
    expect(follow).toContain('plan: planModeForChat(chatMeta?.profile, plan)')
    const create = read('app/api/agent-lab/conversations/route.ts')
    expect(create).toContain('plan: planModeForChat(profile, plan)')
    const builder = read('components/agent-lab/builder/builder-page.tsx')
    expect(builder).toContain("form.set('plan', '1')")
    expect(builder).toContain('aria-pressed={planNext}')
    const chat = read('components/agent-lab/agent-lab-chat.tsx')
    expect(chat).not.toContain("set('plan'")
  })
})
