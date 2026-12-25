import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  PARTIAL_PRESERVE_MIN_CHARS,
  assistantTextAfterLastUserMessage,
  buildAttachmentUserPromptPrefix,
  recoverWaitShouldContinue,
  resolveFreeChatFollowTurnEnd,
  sessionRecoverAwaitingAnswer,
  sessionTurnStillAwaitingAssistant,
  shouldRunSilentAnswerFallback,
} from '@/lib/free-chat-turn-policy'
import {
  countThreadsWithServerChatId,
  renameFreeChatThread,
  saveFreeChatThread,
  listFreeChatThreads,
} from '@/lib/free-chat-threads'

describe('Chat click-test fixes', () => {
  it('does not run silent fallback for short completed harness answers', () => {
    expect(PARTIAL_PRESERVE_MIN_CHARS).toBe(80)
    expect(shouldRunSilentAnswerFallback(41, null, false)).toBe(false)
    expect(shouldRunSilentAnswerFallback(79, null, false)).toBe(false)
    expect(shouldRunSilentAnswerFallback(0, null, false)).toBe(true)
    expect(shouldRunSilentAnswerFallback(10, 'idle', false)).toBe(true)
    expect(shouldRunSilentAnswerFallback(10, null, true)).toBe(false)
  })

  it('includes attached file blocks in fallback prompt prefix', () => {
    const prefix = buildAttachmentUserPromptPrefix([
      { name: 'qa.txt', mimeType: 'text/plain', text: 'secret: BANANA42' },
    ])
    expect(prefix).toContain('attached_file')
    expect(prefix).toContain('BANANA42')
  })

  it('consumes prior turn/end when a queued prompt followed another running turn', () => {
    expect(resolveFreeChatFollowTurnEnd(true, true)).toBe('consume_prior')
    expect(resolveFreeChatFollowTurnEnd(false, true)).toBe('complete')
    expect(resolveFreeChatFollowTurnEnd(false, false)).toBe('ignore')
  })

  it('early reload recovery waits before turn/start appears in the log', () => {
    expect(sessionRecoverAwaitingAnswer([], false, false)).toBe(true)
    expect(recoverWaitShouldContinue([], false, false, null)).toBe(true)
    expect(recoverWaitShouldContinue([], false, true, null)).toBe(true)
    const userOnly = [{ type: 'user/message', seq: 1 }]
    expect(sessionRecoverAwaitingAnswer(userOnly, false, false)).toBe(true)
    const done = [
      { type: 'user/message', seq: 1 },
      { type: 'assistant/message', seq: 2, assistantText: '212°F.' },
    ]
    expect(sessionRecoverAwaitingAnswer(done, false, false)).toBe(false)
    expect(recoverWaitShouldContinue(done, false, false, '212°F.')).toBe(false)
  })

  it('recovery uses assistant text only for the latest customer user turn', () => {
    const events = [
      { type: 'user/message', seq: 1 },
      { type: 'assistant/message', seq: 2, assistantText: '17 times 23 is 391.' },
      { type: 'user/message', seq: 3 },
    ]
    expect(assistantTextAfterLastUserMessage(events)).toBeNull()
    expect(sessionTurnStillAwaitingAssistant(events, true)).toBe(true)
    expect(sessionTurnStillAwaitingAssistant(events, false)).toBe(false)
    const done = [
      ...events,
      { type: 'assistant/message', seq: 4, assistantText: '212°F and 100°C.' },
    ]
    expect(assistantTextAfterLastUserMessage(done)).toBe('212°F and 100°C.')
    expect(sessionTurnStillAwaitingAssistant(done, true)).toBe(false)
  })

  describe('titleCustom survives autosave-shaped updates', () => {
    beforeEach(() => {
      vi.stubGlobal('window', {
        localStorage: {
          store: {} as Record<string, string>,
          getItem(k: string) {
            return this.store[k] ?? null
          },
          setItem(k: string, v: string) {
            this.store[k] = v
          },
          removeItem(k: string) {
            delete this.store[k]
          },
        },
        dispatchEvent: vi.fn(),
      })
    })

    it('detects legacy shared serverChatId across threads', () => {
      const shared = '11111111-1111-4111-8111-111111111111'
      saveFreeChatThread({
        id: 't1',
        title: 'A',
        updatedAt: new Date().toISOString(),
        messages: [],
        serverChatId: shared,
      })
      saveFreeChatThread({
        id: 't2',
        title: 'B',
        updatedAt: new Date().toISOString(),
        messages: [],
        serverChatId: shared,
      })
      expect(countThreadsWithServerChatId(shared)).toBe(2)
      expect(countThreadsWithServerChatId('22222222-2222-4222-8222-222222222222')).toBe(0)
    })

    it('keeps renamed title when save passes a first-message title', () => {
      saveFreeChatThread({
        id: 't1',
        title: 'New chat',
        updatedAt: new Date().toISOString(),
        messages: [{ id: 'u1', role: 'user', text: 'What is 17 times 24?' }],
      })
      renameFreeChatThread('t1', 'QA test chat cos210')
      saveFreeChatThread({
        id: 't1',
        title: 'What is 17 times 24?',
        updatedAt: new Date().toISOString(),
        messages: [{ id: 'u1', role: 'user', text: 'What is 17 times 24?' }],
      })
      expect(listFreeChatThreads().find((t) => t.id === 't1')?.title).toBe('QA test chat cos210')
      expect(listFreeChatThreads().find((t) => t.id === 't1')?.titleCustom).toBe(true)
    })
  })
})