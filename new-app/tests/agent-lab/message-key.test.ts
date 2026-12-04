import { describe, expect, it } from 'vitest'
import { messageKey, withAttachmentLine } from '@/lib/agent-lab/repeat'

describe('messageKey: just-sent bubbles match the saved copy, including when files were attached', () => {
  it('strips the paperclip line from a just-sent bubble', () => {
    const words = 'Here is the recording.'
    expect(messageKey(withAttachmentLine(words, ['stripe_scroll_recording.mp4', 'stripe-VIDEO.md']))).toBe(words)
  })

  it('strips the server\'s agent-facing attachment note from the saved copy', () => {
    const words = 'Here is the recording.'
    const saved =
      words +
      '\n\n[The user attached 2 files, saved in your job folder]\n' +
      '- /workspace/jobs/e495e725-1947-4510-9ce2-af9f165874e2/inputs/mx98p510-stripe_scroll_recording.mp4 (video)\n' +
      '- /workspace/jobs/e495e725-1947-4510-9ce2-af9f165874e2/inputs/mx98p59v-stripe-VIDEO.md'
    expect(messageKey(saved)).toBe(words)
    expect(messageKey(saved)).toBe(messageKey(withAttachmentLine(words, ['stripe_scroll_recording.mp4', 'stripe-VIDEO.md'])))
  })

  it('still matches a message with no files, and normalizes line breaks', () => {
    expect(messageKey("Actually stop it, don't wait.")).toBe("Actually stop it, don't wait.")
    expect(messageKey('line1\r\nline2')).toBe('line1\nline2')
  })
})
