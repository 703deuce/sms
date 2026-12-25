import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi, beforeEach } from 'vitest'

const runnerJsonMock = vi.fn()
vi.mock('@/lib/server/agent-lab', () => ({
  runnerJson: (...args: unknown[]) => runnerJsonMock(...args),
}))

import { buildIsolatedAgentPrefix } from '@/lib/server/agent-lab-agents'

const ROOT = process.cwd()

describe('Agent Lab SSE & send latency optimizations', () => {
  beforeEach(() => {
    runnerJsonMock.mockReset()
  })

  it('caches fetchAllAgents and fetchAgentSoulMemory across turns and fetches in parallel when requestedAgentId is known', async () => {
    runnerJsonMock.mockImplementation(async (path: string) => {
      if (path === '/gb14/agents') {
        return {
          items: [
            { id: 'main', name: 'Main Agent', role: 'Assistant', is_default: true },
            { id: 'helper', name: 'Helper', role: 'Research' },
          ],
          default_id: 'main',
        }
      }
      if (path === '/gb14/agents/main/soul') {
        return {
          agent_id: 'main',
          name: 'Main Agent',
          role: 'Assistant',
          soul: 'Be concise.',
          memory: 'No stale notes.',
          soul_updated_at: null,
          memory_updated_at: null,
          isolated_dir: '/tmp/main',
        }
      }
      throw new Error('Unexpected path: ' + path)
    })

    const first = await buildIsolatedAgentPrefix('conv-1', 'main')
    expect(first).toContain('Main Agent (main)')
    expect(runnerJsonMock).toHaveBeenCalledTimes(2)

    // Second turn on same conversation: hits in-memory TTL cache (0 upstream calls) and skips unchanged prefix
    const second = await buildIsolatedAgentPrefix('conv-1', 'main')
    expect(second).toBe('')
    expect(runnerJsonMock).toHaveBeenCalledTimes(2)

    // Different conversation within TTL: still reuses cached agent list + soul doc (0 upstream calls)
    const otherConv = await buildIsolatedAgentPrefix('conv-2', 'main')
    expect(otherConv).toContain('Main Agent (main)')
    expect(runnerJsonMock).toHaveBeenCalledTimes(2)
  })

  it('attaches /live immediately for brand-new chats without blocking on GET /conversations/[id]', () => {
    const src = readFileSync(join(ROOT, 'components/agent-lab/agent-lab-chat.tsx'), 'utf8')
    expect(src).toContain('if (keep) {')
    expect(src).toContain('wasRunning = true')
    expect(src).toContain('openLive()')
  })

  it('starts harnessDrafts in parallel with openLiveFeed in /live route', () => {
    const src = readFileSync(join(ROOT, 'app/api/agent-lab/conversations/[id]/live/route.ts'), 'utf8')
    const draftIdx = src.indexOf('await harnessDrafts(id, abort.signal')
    const feedIdx = src.indexOf('const reader = await openLiveFeed(id, afterMs')
    expect(draftIdx).toBeGreaterThan(-1)
    expect(feedIdx).toBeGreaterThan(-1)
    expect(draftIdx).toBeLessThan(feedIdx)
  })

  it('primes chat cache in POST /conversations and reuses warm client in harnessDrafts', () => {
    const convSrc = readFileSync(join(ROOT, 'app/api/agent-lab/conversations/route.ts'), 'utf8')
    expect(convSrc).toContain('noteHarnessChatKnown(id, { agentId, profile })')

    const harnessSrc = readFileSync(join(ROOT, 'lib/server/agent-lab-harness.ts'), 'utf8')
    expect(harnessSrc).toContain('const c = await harness(id, { reuseWarm: true })')
  })

  it('lazy-loads heavy drawers/dialogs/terminal in agent-lab-chat.tsx', () => {
    const src = readFileSync(join(ROOT, 'components/agent-lab/agent-lab-chat.tsx'), 'utf8')
    expect(src).toContain("dynamic(() => import('@/components/agent-lab/code/code-terminal')")
    expect(src).toContain("dynamic(() => import('@/components/agent-lab/agent-voice-call-dialog')")
    expect(src).toContain("dynamic(() => import('@/components/agent-lab/agent-settings-drawer')")
    expect(src).toContain("dynamic(() => import('@/components/agent-lab/agent-workspace-dock')")
  })
})
