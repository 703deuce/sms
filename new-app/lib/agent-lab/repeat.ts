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

// ---- Messages that carry files, and matching a just-sent message with the saved one ----

/** Placeholder text for a message sent with files and no words (the server stores the same text). */
export const FILES_ONLY_TEXT = 'Please look at the attached files.'

const ATTACH_MARK = '\u{1F4CE} '
// The note the server appends for the agent; older chats say "Rick attached".
const ATTACH_NOTE = /\n*\[(?:The user|Rick) attached (?:a file|\d+ files), saved in your job folder\]\n?((?:- [^\n]*(?:\n|$))*)/

/** A message's own words and the plain names of the files it carried, with the agent-facing note and folder paths removed. */
export function splitAttachmentNote(text: string): { body: string; files: string[] } {
  const m = ATTACH_NOTE.exec(text)
  if (!m) return { body: text, files: [] }
  const files = m[1]
    .split('\n')
    .map((l) => l.replace(/^- /, '').replace(/ \((?:image|voice memo)[^)]*\)$/, '').trim())
    .filter(Boolean)
    .map((p) => (p.split('/').pop() ?? p).replace(/^[0-9a-z]{8}-/, ''))
  return { body: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim(), files }
}

/** What the page shows for a customer message: their words, then one line naming the files. */
export function withAttachmentLine(text: string, files: readonly string[]): string {
  return files.length ? `${text}\n\n${ATTACH_MARK}${files.join(', ')}` : text
}

/**
 * The customer's own words, without the files line: the key a just-sent message is matched with its saved copy by.
 * Line breaks are normalized: a multipart form post turns each \n into \r\n, so the saved copy of a multi-line message
 * otherwise never matches its just-sent bubble and both stay on screen.
 */
export function messageKey(text: string | null | undefined): string {
  return (text ?? '').replace(/\r\n?/g, '\n').split(`\n\n${ATTACH_MARK}`)[0].trim()
}
