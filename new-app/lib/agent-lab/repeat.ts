/**
 * A second agent reply that only says the previous one again: the same text, or the earlier reply with a short tail added
 * ("…Standing by for your answer"). It can happen when a message sent mid-run makes the agent take another pass.
 * Pure text comparison between two consecutive agent messages; never used to decide what the agent does.
 */
export const REPEAT_TAIL_MAX = 300

export function isRepeatOfPreviousReply(previous: string | null | undefined, next: string | null | undefined): boolean {
  const a = (previous ?? '').trim()
  const b = (next ?? '').trim()
  if (!a || !b) return false
  if (a === b) return true
  return b.startsWith(a) && b.length - a.length <= REPEAT_TAIL_MAX
}

type MessageLike = { type: string; role?: string; text: string }

/** True when `next` (an agent message) repeats the newest message in `shown`, with no user message in between. */
export function repeatsLastAgentMessage(shown: readonly MessageLike[], next: MessageLike): boolean {
  if (next.type !== 'message' || next.role !== 'agent') return false
  for (let i = shown.length - 1; i >= 0; i--) {
    const it = shown[i]
    if (it.type !== 'message') continue
    return it.role === 'agent' && isRepeatOfPreviousReply(it.text, next.text)
  }
  return false
}
