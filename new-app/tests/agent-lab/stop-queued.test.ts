import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentLabError } from '@/lib/server/agent-lab'

const agentLabJson = vi.hoisted(() => vi.fn())
const runnerJson = vi.hoisted(() => vi.fn())

vi.mock('@/lib/server/agent-lab', async () => {
  const actual = await vi.importActual<typeof import('@/lib/server/agent-lab')>('@/lib/server/agent-lab')
  return { ...actual, agentLabJson, runnerJson }
})

import { POST } from '@/app/api/agent-lab/conversations/[id]/stop/route'

const CID = '6399d611-6b1f-4e01-939d-373e5cdfee15'
const params = { params: Promise.resolve({ id: CID }) }
const req = () => new Request('http://local/api/agent-lab/conversations/' + CID + '/stop', { method: 'POST' })

describe('POST /api/agent-lab/conversations/[id]/stop', () => {
  beforeEach(() => {
    agentLabJson.mockReset()
    runnerJson.mockReset()
    runnerJson.mockResolvedValue({ stopped: 'run_queued1', children: 0 })
  })

  it('still stops a queued run when the agent server has no conversation yet (404)', async () => {
    agentLabJson.mockRejectedValue(new AgentLabError('Agent server 404: {"detail":"Not Found"}', 404))
    const res = await POST(req(), params)
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toEqual({ ok: true, stopped: 'run_queued1', children: 0 })
    expect(JSON.stringify(body)).not.toMatch(/404|Not Found/i)
    expect(runnerJson).toHaveBeenCalledWith(
      '/runs/stop',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ conversation_id: CID, by: 'user' }) }),
    )
  })

  it('returns the interrupt error and does not call the runner for a non-404 failure', async () => {
    agentLabJson.mockRejectedValue(new AgentLabError('Agent server unreachable', 502))
    const res = await POST(req(), params)
    const body = await res.json()
    expect(res.status).toBe(502)
    expect(body).toEqual({ error: 'Agent server unreachable' })
    expect(runnerJson).not.toHaveBeenCalled()
  })

  it('stops a running conversation after a successful interrupt', async () => {
    agentLabJson.mockResolvedValue({})
    runnerJson.mockResolvedValue({ stopped: 'run_live1', children: 2 })
    const res = await POST(req(), params)
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toEqual({ ok: true, stopped: 'run_live1', children: 2 })
    expect(agentLabJson).toHaveBeenCalledWith(`/api/conversations/${CID}/interrupt`, { method: 'POST' })
    expect(runnerJson).toHaveBeenCalled()
  })

  it('rejects a malformed conversation id', async () => {
    const res = await POST(req(), { params: Promise.resolve({ id: 'not-an-id' }) })
    const body = await res.json()
    expect(res.status).toBe(400)
    expect(body).toEqual({ error: 'Invalid conversation id' })
    expect(agentLabJson).not.toHaveBeenCalled()
    expect(runnerJson).not.toHaveBeenCalled()
  })
})
