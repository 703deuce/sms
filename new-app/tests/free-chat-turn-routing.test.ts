import { describe, expect, it } from 'vitest'
import { shouldUseMultimodalFreeChatPath } from '@/lib/free-chat-turn-routing'

describe('shouldUseMultimodalFreeChatPath', () => {
  it('never multimodal for text-only attachments (no media)', () => {
    expect(
      shouldUseMultimodalFreeChatPath({ media: [], webSearch: true, hasMuseKey: true }),
    ).toBe(false)
  })

  it('multimodal for video even when web search is on', () => {
    expect(
      shouldUseMultimodalFreeChatPath({
        media: [{ kind: 'video' }],
        webSearch: true,
        hasMuseKey: true,
      }),
    ).toBe(true)
  })

  it('image-only uses harness when web search is on', () => {
    expect(
      shouldUseMultimodalFreeChatPath({
        media: [{ kind: 'image' }],
        webSearch: true,
        hasMuseKey: true,
      }),
    ).toBe(false)
  })
})