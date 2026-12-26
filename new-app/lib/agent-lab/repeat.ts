/**
 * A second agent reply that only says the previous one again in the *same turn*: the same text, or the earlier reply
 * with a short tail added ("…Standing by for your answer"). Typical cases are a `finish` that repeats the message
 * just delivered, or a second pass mid-turn. Deduping never uses text alone: two events collapse only when they share
 * an event id, or their timestamps fall in the same short turn window, and no user message sits between them. A later
 * turn's identical reply (new user message, or a later timestamp) still shows.
 */
export const REPEAT_TAIL_MAX = 300

/** Message + finish, or a mid-turn second pass, happen within this window. 28 minutes later is a new turn. */
export const SAME_TURN_MS = 5 * 60 * 1000

export function isRepeatOfPreviousReply(previous: string | null | undefined, next: string | null | undefined): boolean {
  const a = (previous ?? '').trim()
  const b = (next ?? '').trim()
  if (!a || !b) return false
  if (a === b) return true
  return b.startsWith(a) && b.length - a.length <= REPEAT_TAIL_MAX
}

type MessageLike = { type: string; role?: string; text: string; id?: string; ts?: string }

export function eventTimeMs(ts: string | null | undefined): number | null {
  if (!ts) return null
  const n = Date.parse(ts)
  return Number.isFinite(n) ? n : null
}

/** True when two events are the same one (same id) or landed in the same short turn window (timestamps). Never text. */
export function isSameTurn(prev: { id?: string; ts?: string }, next: { id?: string; ts?: string }): boolean {
  if (prev.id && next.id && prev.id === next.id) return true
  const a = eventTimeMs(prev.ts)
  const b = eventTimeMs(next.ts)
  if (a == null || b == null) return false
  return Math.abs(b - a) <= SAME_TURN_MS
}

/**
 * Why `next` (an agent message) should be hidden as a duplicate of the newest message in `shown`, or null to keep it.
 * A user message in between, or a later turn by timestamp, means it is not a duplicate.
 */
export function duplicateAgentReplyReason(shown: readonly MessageLike[], next: MessageLike): string | null {
  if (next.type !== 'message' || next.role !== 'agent') return null
  for (let i = shown.length - 1; i >= 0; i--) {
    const it = shown[i]
    if (it.type !== 'message') continue
    if (it.role !== 'agent') return null
    if (!isRepeatOfPreviousReply(it.text, next.text)) return null
    if (it.id && next.id && it.id === next.id) return 'same event id'
    if (!isSameTurn(it, next)) return null
    const exact = (it.text ?? '').trim() === (next.text ?? '').trim()
    return exact
      ? 'same text as the previous agent message or finish in the same turn'
      : 'previous agent message with a short tail, same turn'
  }
  return null
}

/** True when `next` (an agent message) repeats the newest message in `shown` in the same turn. */
export function repeatsLastAgentMessage(shown: readonly MessageLike[], next: MessageLike): boolean {
  return duplicateAgentReplyReason(shown, next) != null
}

// ---- Messages that carry files, and matching a just-sent message with the saved one ----

/** Placeholder text for a message sent with files and no words (the server stores the same text). */
export const FILES_ONLY_TEXT = 'Please look at the attached files.'

const ATTACH_MARK = '\u{1F4CE} '
const MEDIA_PREFIX = '[AGENTLAB_MEDIA:'
const ATTACHED_HEADING = '[Attached files]'
// The note the server appends for the agent; older chats say "Rick attached".
const ATTACH_NOTE = /\n*\[(?:The user|Rick) attached (?:a file|\d+ files), saved in your job folder\]\n?((?:- [^\n]*(?:\n|$))*)/

/** Strip the leading base36 timestamp prefix added by saveAttachments (e.g. "mjo1a2b3-photo.png" -> "photo.png"). */
export function cleanUploadedFilename(rawPath: string): string {
  const base = rawPath.split('/').pop() ?? rawPath
  const dash = base.indexOf('-')
  if (dash >= 7 && dash <= 10 && dash < base.length - 1) {
    const prefix = base.slice(0, dash)
    let isBase36 = true
    for (let i = 0; i < prefix.length; i++) {
      const c = prefix.charCodeAt(i)
      const ok = (c >= 48 && c <= 57) || (c >= 97 && c <= 122)
      if (!ok) { isBase36 = false; break }
    }
    if (isBase36) return base.slice(dash + 1)
  }
  return base
}

/** Extract structured [AGENTLAB_MEDIA:<path>|mime=<mime>] markers using plain string scanning (no regex on free text). */
function splitMediaMarkers(text: string): { body: string; files: string[] } {
  if (!text.includes(MEDIA_PREFIX)) return { body: text, files: [] }
  const lines = text.split('\n')
  const kept: string[] = []
  const files: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (trimmed === ATTACHED_HEADING) {
      const next = lines[i + 1]?.trim() ?? ''
      if (next.startsWith(MEDIA_PREFIX)) continue
    }
    if (trimmed.startsWith(MEDIA_PREFIX) && trimmed.endsWith(']')) {
      const inner = trimmed.slice(MEDIA_PREFIX.length, -1)
      const pipe = inner.indexOf('|')
      const pathPart = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim()
      if (pathPart) files.push(cleanUploadedFilename(pathPart))
      continue
    }
    // Also handle any inline [AGENTLAB_MEDIA:...|mime=...] inside a line
    if (lines[i].includes(MEDIA_PREFIX)) {
      let line = lines[i]
      for (let guard = 0; guard < 30; guard++) {
        const start = line.indexOf(MEDIA_PREFIX)
        if (start < 0) break
        const end = line.indexOf(']', start + MEDIA_PREFIX.length)
        if (end < 0) break
        const inner = line.slice(start + MEDIA_PREFIX.length, end)
        const pipe = inner.indexOf('|')
        const pathPart = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim()
        if (pathPart) files.push(cleanUploadedFilename(pathPart))
        line = (line.slice(0, start) + line.slice(end + 1)).trim()
      }
      if (line && line !== ATTACHED_HEADING) kept.push(line)
      continue
    }
    kept.push(lines[i])
  }
  while (kept.length && kept[kept.length - 1].trim() === '') kept.pop()
  return { body: kept.join('\n').trim(), files }
}

/** A message's own words and the plain names of the files it carried, with the agent-facing note and folder paths removed. */
export function splitAttachmentNote(text: string): { body: string; files: string[] } {
  const normalized = text.replace(/\r\n?/g, '\n')
  const media = splitMediaMarkers(normalized)
  const m = ATTACH_NOTE.exec(media.body)
  if (!m) return media
  const legacyFiles = m[1]
    .split('\n')
    .map((l) => l.replace(/^- /, '').replace(/ \((?:image|voice memo)[^)]*\)$/, '').trim())
    .filter(Boolean)
    .map((p) => cleanUploadedFilename(p))
  return {
    body: (media.body.slice(0, m.index) + media.body.slice(m.index + m[0].length)).trim(),
    files: [...media.files, ...legacyFiles],
  }
}

/** What the page shows for a customer message: their words, then one line naming the files. */
export function withAttachmentLine(text: string, files: readonly string[]): string {
  return files.length ? `${text}\n\n${ATTACH_MARK}${files.join(', ')}` : text
}

/** Replace any internal attachment notes or [AGENTLAB_MEDIA:...] markers with the clean customer-facing attachment line. */
export function formatUserAttachmentText(text: string): string {
  const { body, files } = splitAttachmentNote(text)
  return files.length ? withAttachmentLine(body, files) : text
}

/**
 * The customer's own words, without the files line: the key a just-sent message is matched with its saved copy by.
 * Line breaks are normalized: a multipart form post turns each \n into \r\n, so the saved copy of a multi-line message
 * otherwise never matches its just-sent bubble and both stay on screen.
 */
export function messageKey(text: string | null | undefined): string {
  // The just-sent bubble uses a paperclip line; the saved copy uses "[Attached files]\n[AGENTLAB_MEDIA:...]" or "[The user attached…]".
  // Both have to reduce to the same words, or the pending bubble stays on screen as a second copy.
  const normalized = (text ?? '').replace(/\r\n?/g, '\n')
  return splitAttachmentNote(normalized).body.split(`\n\n${ATTACH_MARK}`)[0].trim()
}

/** Original paths named by the structured attachment markers of a stored customer message. */
export function attachmentPaths(text: string): string[] {
  const out: string[] = []
  let from = 0
  while (from < text.length) {
    const start = text.indexOf(MEDIA_PREFIX, from)
    if (start < 0) break
    const end = text.indexOf(']', start + MEDIA_PREFIX.length)
    if (end < 0) break
    const inner = text.slice(start + MEDIA_PREFIX.length, end)
    const pipe = inner.indexOf('|')
    const path = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim()
    if (path) out.push(path)
    from = end + 1
  }
  const m = ATTACH_NOTE.exec(text.replace(/\r\n?/g, '\n'))
  if (m) {
    for (const l of m[1].split('\n')) {
      const path = l.replace(/^- /, '').replace(/ \((?:image|voice memo)[^)]*\)$/, '').trim()
      if (path) out.push(path)
    }
  }
  return out
}

/** The files line the page appends to a customer message (withAttachmentLine), split back into words and names. */
export function splitDisplayedAttachments(text: string): { body: string; files: string[] } {
  const sep = '\n\n' + ATTACH_MARK
  const at = text.lastIndexOf(sep)
  if (at < 0) {
    if (text.startsWith(ATTACH_MARK)) return { body: '', files: text.slice(ATTACH_MARK.length).split(', ').filter(Boolean) }
    return { body: text, files: [] }
  }
  return { body: text.slice(0, at), files: text.slice(at + sep.length).split(', ').filter(Boolean) }
}
