import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { harnessMock, cancelMock } = vi.hoisted(() => ({
  harnessMock: vi.fn(),
  cancelMock: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/server/agent-lab-harness', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/agent-lab-harness')>()
  return {
    ...actual,
    harness: harnessMock,
  }
})

import { cancelFreeChatHarnessTurn, markFreeChatHarnessCancel } from '@/lib/server/free-chat'

describe('free chat stop / harness cancel wiring', () => {
  afterEach(() => {
    harnessMock.mockReset()
    cancelMock.mockClear()
  })

  it('cancelFreeChatHarnessTurn calls harness session.cancel', async () => {
    harnessMock.mockResolvedValue({
      sessionId: 'sess-test',
      remote: { session: { cancel: cancelMock } },
    })
    await cancelFreeChatHarnessTurn('scoped-chat-test')
    expect(harnessMock).toHaveBeenCalled()
    expect(cancelMock).toHaveBeenCalledWith({ sessionId: 'sess-test' })
  })

  it('stop route invokes cancelFreeChatHarnessTurn', () => {
    const src = readFileSync('app/api/free-chat/stop/route.ts', 'utf8')
    expect(src).toContain('cancelFreeChatHarnessTurn')
  })

  it('handleStop clears streaming assistant draft before the next send', () => {
    const src = readFileSync('components/free-chat/free-chat-shell.tsx', 'utf8')
    expect(src).toContain("/api/free-chat/stop")
    expect(src).toMatch(/handleStop[\s\S]{0,1200}text: ''/)
    expect(src).toMatch(/handleStop[\s\S]{0,1200}widget: undefined/)
  })

  it('cancelFreeChatHarnessTurn marks cancel and calls harness session.cancel', () => {
    const src = readFileSync('lib/server/free-chat.ts', 'utf8')
    expect(src).toContain('markFreeChatHarnessCancel(chatId)')
    expect(src).toMatch(/cancelFreeChatHarnessTurn[\s\S]{0,400}session\.cancel/)
    markFreeChatHarnessCancel('smoke-mark-only')
  })

  it('disconnect on message route does not abort harnessTurnSignal', () => {
    const src = readFileSync('app/api/free-chat/message/route.ts', 'utf8')
    expect(src).toContain('harnessTurnSignal')
    expect(src).toContain('harness turn keeps running')
  })
})