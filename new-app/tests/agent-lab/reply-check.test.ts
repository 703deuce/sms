import { describe, expect, it } from 'vitest'
import { toAgentLabItems } from '@/lib/server/agent-lab'

const userMessage = (id: string, text: string, timestamp: string) => ({
  id,
  timestamp,
  kind: 'MessageEvent',
  source: 'user',
  llm_message: { content: [{ type: 'text', text }] },
})

const agentMessage = (id: string, text: string, timestamp: string) => ({
  id,
  timestamp,
  kind: 'MessageEvent',
  source: 'agent',
  llm_message: { content: [{ type: 'text', text }] },
})

const finish = (id: string, message: string, timestamp: string) => ({
  id,
  timestamp,
  kind: 'ActionEvent',
  tool_name: 'finish',
  action: { message },
  thought: [],
})

const replyCheck = (id: string, timestamp: string) => ({
  id,
  timestamp,
  kind: 'MessageEvent',
  source: 'environment',
  llm_message: {
    content: [
      {
        type: 'text',
        text: '[Stop hook feedback] [Reply check] Your reply shows wording the customer must not see: a file or folder path ("/workspace/jobs/x/out/a.csv"). Write your COMPLETE final reply again in everyday words. Add nothing new. This replaces your previous reply. (This is an automatic check, not a new request from the user.)',
      },
    ],
  },
})

const turnCheck = (id: string, timestamp: string) => ({
  id,
  timestamp,
  kind: 'MessageEvent',
  source: 'environment',
  llm_message: {
    content: [
      {
        type: 'text',
        text: '[Stop hook feedback] [Turn check] Your last message did not call a tool, so the run was about to stop with the work as it is. If anything the person asked for is still not done, keep working now: make your next tool call (do not repeat your reply).',
      },
    ],
  },
})

const agentTexts = (items: ReturnType<typeof toAgentLabItems>) =>
  items.filter((i) => i.type === 'message' && i.role === 'agent').map((i) => i.text)

describe('reply-check replacement', () => {
  it('drops the denied finish reply and keeps only the rewrite', () => {
    const items = toAgentLabItems([
      userMessage('u1', 'Make the CSV', '2026-12-01T11:38:31Z'),
      finish('f-denied', 'Here you go: /workspace/jobs/x/out/a.csv', '2026-12-01T11:39:00Z'),
      replyCheck('rc1', '2026-12-01T11:39:00Z'),
      finish('f-clean', 'Here you go: [A CSV](/api/agent-lab/file?f=abc)', '2026-12-01T11:39:03Z'),
    ] as never)
    expect(agentTexts(items)).toEqual(['Here you go: [A CSV](/api/agent-lab/file?f=abc)'])
  })

  it('drops the denied agent message and keeps the rewrite', () => {
    const items = toAgentLabItems([
      userMessage('u1', 'Say hi', '2026-12-01T11:38:31Z'),
      agentMessage('m-denied', 'Done — out/hello.txt created', '2026-12-01T11:39:00Z'),
      replyCheck('rc1', '2026-12-01T11:39:01Z'),
      agentMessage('m-clean', 'Done — [hello file](/api/agent-lab/file?f=abc) created', '2026-12-01T11:39:03Z'),
    ] as never)
    expect(agentTexts(items)).toEqual(['Done — [hello file](/api/agent-lab/file?f=abc) created'])
  })

  it('keeps the reply when the stop-hook feedback is a [Turn check]', () => {
    const items = toAgentLabItems([
      userMessage('u1', 'Build the chart', '2026-12-01T11:45:49Z'),
      agentMessage('m1', 'Building your chart now.', '2026-12-01T11:45:51Z'),
      turnCheck('tc1', '2026-12-01T11:45:52Z'),
      finish('f1', 'Here is your chart.', '2026-12-01T11:46:13Z'),
    ] as never)
    expect(agentTexts(items)).toEqual(['Building your chart now.', 'Here is your chart.'])
  })

  it('does not drop a previous turn\u2019s reply when the feedback follows a new user message', () => {
    const items = toAgentLabItems([
      userMessage('u1', 'First question', '2026-12-01T11:38:31Z'),
      agentMessage('m1', 'First answer.', '2026-12-01T11:39:00Z'),
      userMessage('u2', 'Second question', '2026-12-01T11:43:07Z'),
      replyCheck('rc1', '2026-12-01T11:43:08Z'),
      agentMessage('m2', 'Second answer.', '2026-12-01T11:43:18Z'),
    ] as never)
    expect(agentTexts(items)).toEqual(['First answer.', 'Second answer.'])
  })

  it('keeps later turns\u2019 replies after a same-turn drop', () => {
    const items = toAgentLabItems([
      userMessage('u1', 'First question', '2026-12-01T11:38:31Z'),
      finish('f-denied', 'Denied reply with /workspace/jobs/x/out/a.csv', '2026-12-01T11:39:00Z'),
      replyCheck('rc1', '2026-12-01T11:39:00Z'),
      finish('f-clean', 'Clean first answer.', '2026-12-01T11:39:03Z'),
      userMessage('u2', 'Second question', '2026-12-01T11:43:07Z'),
      agentMessage('m2', 'Second answer.', '2026-12-01T11:43:18Z'),
    ] as never)
    expect(agentTexts(items)).toEqual(['Clean first answer.', 'Second answer.'])
  })
})
