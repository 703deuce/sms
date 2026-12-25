export type FreeChatTextAttachment = {
  name: string
  mimeType: string
  text: string
}

export const PARTIAL_PRESERVE_MIN_CHARS = 80

export function buildAttachedFilePromptBlocks(attachments: FreeChatTextAttachment[]): string[] {
  return attachments.map(
    (a) => `<attached_file name="${a.name.replace(/"/g, '')}" type="${a.mimeType}">\n${a.text}\n</attached_file>`,
  )
}

export function buildAttachmentUserPromptPrefix(attachments: FreeChatTextAttachment[]): string {
  const blocks = buildAttachedFilePromptBlocks(attachments)
  if (!blocks.length) return ''
  return `The user attached ${blocks.length} file(s). Use the file contents below to answer accurately:\n\n${blocks.join('\n\n')}`
}

/** Silent Muse Ember fallback only when synthesis stalled or timed out — not for short completed harness answers. */
export function shouldRunSilentAnswerFallback(
  answerLength: number,
  timedOutReason: 'ceiling' | 'idle' | null,
  aborted: boolean,
): boolean {
  if (aborted) return false
  if (answerLength >= PARTIAL_PRESERVE_MIN_CHARS) return false
  return timedOutReason !== null || answerLength === 0
}

export type FreeChatFollowTurnEndAction = 'ignore' | 'consume_prior' | 'complete'

/** When a queued prompt opened follow while another turn was still running, consume that turn/end without finishing the HTTP response. */
export function resolveFreeChatFollowTurnEnd(
  skipPriorTurnEnd: boolean,
  hasTurnContent: boolean,
): FreeChatFollowTurnEndAction {
  if (skipPriorTurnEnd) return 'consume_prior'
  if (hasTurnContent) return 'complete'
  return 'ignore'
}

/** Minimal session-log row for recovery: only customer-visible user/assistant message events. */
export type FreeChatSessionLogEvent = { type: string; seq: number; assistantText?: string | null }

export function lastCustomerUserMessageSeq(events: FreeChatSessionLogEvent[]): number {
  let lastUserSeq = -1
  for (const e of events) {
    if (e.type === 'user/message') lastUserSeq = e.seq
  }
  return lastUserSeq
}

/** Assistant text for the newest customer user turn only — never an earlier completed turn. */
export function assistantTextAfterLastUserMessage(events: FreeChatSessionLogEvent[]): string | null {
  const lastUserSeq = lastCustomerUserMessageSeq(events)
  if (lastUserSeq < 0) return null
  let answer: string | null = null
  for (const e of events) {
    if (e.seq <= lastUserSeq) continue
    if (e.type !== 'assistant/message') continue
    const text = e.assistantText?.trim()
    if (text) answer = text
  }
  return answer
}

export function sessionTurnStillAwaitingAssistant(events: FreeChatSessionLogEvent[], logOpen: boolean): boolean {
  if (!logOpen) return false
  const lastUserSeq = lastCustomerUserMessageSeq(events)
  if (lastUserSeq < 0) return false
  return !assistantTextAfterLastUserMessage(events)
}

/**
 * Whether reload recovery should keep waiting (same SSE connection) instead of concluding "no answer."
 * Covers early reload before turn/start is visible in the read log.
 */
export function sessionRecoverAwaitingAnswer(
  events: FreeChatSessionLogEvent[],
  logOpen: boolean,
  harnessSessionRunning: boolean,
): boolean {
  if (assistantTextAfterLastUserMessage(events)) return false
  if (logOpen || harnessSessionRunning) return true
  if (events.length === 0) return true
  if (lastCustomerUserMessageSeq(events) >= 0) return true
  return false
}

export function recoverWaitShouldContinue(
  events: FreeChatSessionLogEvent[],
  logOpen: boolean,
  harnessSessionRunning: boolean,
  answer: string | null,
): boolean {
  if (answer?.trim()) return false
  return sessionRecoverAwaitingAnswer(events, logOpen, harnessSessionRunning)
}