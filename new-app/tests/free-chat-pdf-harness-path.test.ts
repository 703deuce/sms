import { describe, expect, it } from 'vitest'
import { buildAttachedFilePromptBlocks } from '@/lib/free-chat-turn-policy'
import { shouldUseMultimodalFreeChatPath } from '@/lib/free-chat-turn-routing'

describe('PDF attachments use harness path', () => {
  it('does not route text-only PDF blocks through multimodal Muse', () => {
    expect(
      shouldUseMultimodalFreeChatPath({ media: [], webSearch: true, hasMuseKey: true }),
    ).toBe(false)
  })

  it('embeds extracted PDF text in attached_file blocks for the harness prompt', () => {
    const blocks = buildAttachedFilePromptBlocks([
      { name: 'qa-doc.pdf', mimeType: 'application/pdf', text: 'Answer inside PDF: ORANGE99' },
    ])
    expect(blocks.join('\n')).toContain('attached_file')
    expect(blocks.join('\n')).toContain('ORANGE99')
  })
})