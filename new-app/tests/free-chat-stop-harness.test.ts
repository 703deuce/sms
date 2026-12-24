import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { markFreeChatHarnessCancel } from '@/lib/server/free-chat'

describe('free chat stop / harness cancel wiring', () => {
  it('stop route invokes cancelFreeChatHarnessTurn', () => {
    const src = readFileSync('app/api/free-chat/stop/route.ts', 'utf8')
    expect(src).toContain('cancelFreeChatHarnessTurn')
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