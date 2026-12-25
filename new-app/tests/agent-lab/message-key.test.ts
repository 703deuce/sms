import { describe, expect, it } from 'vitest'
import { formatUserAttachmentText, messageKey, splitAttachmentNote, withAttachmentLine } from '@/lib/agent-lab/repeat'

describe('messageKey: just-sent bubbles match the saved copy, including when files were attached', () => {
  it('strips the paperclip line from a just-sent bubble', () => {
    const words = 'Here is the recording.'
    expect(messageKey(withAttachmentLine(words, ['stripe_scroll_recording.mp4', 'stripe-VIDEO.md']))).toBe(words)
  })

  it('strips the server\'s legacy agent-facing attachment note from the saved copy', () => {
    const words = 'Here is the recording.'
    const saved =
      words +
      '\n\n[The user attached 2 files, saved in your job folder]\n' +
      '- /workspace/jobs/e495e725-1947-4510-9ce2-af9f165874e2/inputs/mx98p510-stripe_scroll_recording.mp4 (video)\n' +
      '- /workspace/jobs/e495e725-1947-4510-9ce2-af9f165874e2/inputs/mx98p59v-stripe-VIDEO.md'
    expect(messageKey(saved)).toBe(words)
    expect(messageKey(saved)).toBe(messageKey(withAttachmentLine(words, ['stripe_scroll_recording.mp4', 'stripe-VIDEO.md'])))
  })

  it('strips [Attached files] and [AGENTLAB_MEDIA:...] markers for image, audio, and video attachments', () => {
    const words = 'What is in this screenshot?'
    const saved =
      words +
      '\n\n[Attached files]\n' +
      '[AGENTLAB_MEDIA:/workspace/jobs/daabf2c4-3352-4f85-ab6e-773734b777f8/inputs/mjo1a2b3-test-attach.png|mime=image/png]'
    expect(splitAttachmentNote(saved)).toEqual({ body: words, files: ['test-attach.png'] })
    expect(formatUserAttachmentText(saved)).toBe(withAttachmentLine(words, ['test-attach.png']))
    expect(messageKey(saved)).toBe(words)
    expect(messageKey(saved)).toBe(messageKey(withAttachmentLine(words, ['test-attach.png'])))

    const multi =
      'Check both clips' +
      '\n\n[Attached files]\n' +
      '[AGENTLAB_MEDIA:/workspace/jobs/daabf2c4-3352-4f85-ab6e-773734b777f8/inputs/mjo1a2b4-greeting.mp3|mime=audio/mpeg]\n' +
      '[AGENTLAB_MEDIA:/workspace/jobs/daabf2c4-3352-4f85-ab6e-773734b777f8/inputs/mjo1a2b5-clip.mp4|mime=video/mp4]'
    expect(splitAttachmentNote(multi)).toEqual({ body: 'Check both clips', files: ['greeting.mp3', 'clip.mp4'] })
    expect(messageKey(multi)).toBe('Check both clips')
  })

  it('still matches a message with no files, and normalizes line breaks', () => {
    expect(messageKey("Actually stop it, don't wait.")).toBe("Actually stop it, don't wait.")
    expect(messageKey('line1\r\nline2')).toBe('line1\nline2')
  })
})
