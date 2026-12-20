import { describe, expect, it } from 'vitest'
import { buildBuilderProjectForm } from '@/components/agent-lab/builder/builder-page'
import { readMessageRequest } from '@/lib/server/agent-lab'

// LND-BLD-001: starting a Builder project from Builder Home must carry the customer's message, because
// POST /api/agent-lab/conversations answers 400 "Message is required" when the body has none.
describe('LND-BLD-001 Builder project start request', () => {
  it('sends the prompt, builder profile, plan-first flag, timezone and attachments', async () => {
    const file = new File(['hello'], 'brief.txt', { type: 'text/plain' })
    const form = buildBuilderProjectForm({ text: '  Build a bakery site  ', files: [file], plan: true, timezone: 'America/New_York' })
    const parsed = await readMessageRequest(new Request('http://localhost/api/agent-lab/conversations', { method: 'POST', body: form }))
    expect(parsed.message).toBe('Build a bakery site')
    expect(parsed.profile).toBe('builder')
    expect(parsed.plan).toBe(true)
    expect(parsed.timezone).toBe('America/New_York')
    expect(parsed.files).toHaveLength(1)
    expect(parsed.files[0]?.name).toBe('brief.txt')
  })

  it('omits plan and timezone when not set, and still carries an attachment-only start', async () => {
    const file = new File(['x'], 'logo.png', { type: 'image/png' })
    const form = buildBuilderProjectForm({ text: '', files: [file], plan: false })
    const parsed = await readMessageRequest(new Request('http://localhost/api/agent-lab/conversations', { method: 'POST', body: form }))
    expect(parsed.message).toBe('')
    expect(parsed.plan).toBe(false)
    expect(parsed.timezone).toBeUndefined()
    expect(parsed.profile).toBe('builder')
    expect(parsed.files).toHaveLength(1)
    expect(Boolean(parsed.message) || parsed.files.length > 0).toBe(true)
  })

  it('the old JSON body without a message is what the route rejects', async () => {
    const parsed = await readMessageRequest(
      new Request('http://localhost/api/agent-lab/conversations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ profile: 'builder', timezone: 'America/New_York' }),
      }),
    )
    expect(parsed.message).toBe('')
    expect(parsed.files).toHaveLength(0)
  })
})
