import { describe, expect, it } from 'vitest'
import { PROVIDER_ERROR_LINE, isProviderErrorText, toAgentLabItems } from '@/lib/server/agent-lab'

const providerRaw = 'litellm.APIError: OpenAIException - {"code": "billing_not_configured", "message": "Billing verification failed."}'

const providerError = (id: string, kind = 'AgentErrorEvent') => ({
  id,
  timestamp: '2026-12-01T02:01:50Z',
  kind,
  error: providerRaw,
})

const agentMessage = (id = 'm1', text = 'OK') => ({
  id,
  timestamp: '2026-12-01T02:01:55Z',
  kind: 'MessageEvent',
  source: 'agent',
  llm_message: { content: [{ type: 'text', text }] },
})

const action = (id = 'a1') => ({
  id,
  timestamp: '2026-12-01T02:01:51Z',
  kind: 'ActionEvent',
  tool_name: 'terminal',
  action: { command: 'echo hi' },
  thought: [],
})

const toolError = () => ({
  id: 'o1',
  timestamp: '2026-12-01T02:01:52Z',
  kind: 'ObservationEvent',
  tool_name: 'terminal',
  observation: {
    content: [{ type: 'text', text: 'ls: cannot access /x: No such file or directory' }],
    is_error: true,
  },
})

describe('provider error hiding', () => {
  it('detects the provider family', () => {
    expect(isProviderErrorText(providerRaw)).toBe(true)
    expect(isProviderErrorText('RateLimit exceeded')).toBe(true)
    expect(isProviderErrorText('Rate limit exceeded')).toBe(true)
    expect(isProviderErrorText('Request Timeout')).toBe(true)
    expect(isProviderErrorText('ls: cannot access /x')).toBe(false)
  })

  it('hides a recovered provider error when the agent continues', () => {
    const items = toAgentLabItems([providerError('e1'), agentMessage()] as never)
    expect(items.some((i) => i.type === 'error' && i.text.includes('litellm'))).toBe(false)
    expect(items.some((i) => i.type === 'error' && i.text === PROVIDER_ERROR_LINE)).toBe(false)
    expect(items.some((i) => i.role === 'agent' && i.text === 'OK')).toBe(true)

    const viaAction = toAgentLabItems([providerError('e2', 'ConversationErrorEvent'), action()] as never)
    expect(viaAction.some((i) => i.type === 'error' && i.text.includes('litellm'))).toBe(false)
  })

  it('shows one plain line when a provider error ends the run', () => {
    const items = toAgentLabItems([providerError('e1'), providerError('e2', 'ServerErrorEvent')] as never)
    const errors = items.filter((i) => i.type === 'error')
    expect(errors).toHaveLength(1)
    expect(errors[0].text).toBe(PROVIDER_ERROR_LINE)
    expect(errors[0].isError).toBe(true)
    expect(errors[0].text).not.toMatch(/litellm|billing|APIError|OpenAIException/i)
  })

  it('keeps real tool errors unchanged', () => {
    const items = toAgentLabItems([toolError()] as never)
    expect(items.some((i) => i.type === 'observation' && i.isError && i.text.includes('No such file'))).toBe(true)
  })

  it('keeps non-provider agent errors unchanged', () => {
    const raw = 'The file could not be read.'
    const items = toAgentLabItems([{ id: 'e1', timestamp: '2026-12-01T02:01:50Z', kind: 'AgentErrorEvent', error: raw }] as never)
    expect(items.some((i) => i.type === 'error' && i.text === raw)).toBe(true)
  })
})
