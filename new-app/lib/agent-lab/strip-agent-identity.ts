import { formatUserAttachmentText } from '@/lib/agent-lab/repeat'

/**
 * The per-agent identity block (SOUL.md / MEMORY.md / teammates) is prepended to a customer's prompt on the server so the
 * agent gets its isolated context. It is internal and must never be shown to the customer: not in their chat bubble, not in
 * thread titles or previews. Plain string scanning only (no pattern matching on free text).
 */
const START = '[AGENT IDENTITY & ISOLATED CONTEXT'
const END = '[END AGENT IDENTITY & ISOLATED CONTEXT]'

export function stripAgentIdentity(text: string | null | undefined): string {
  if (text == null) return ''
  let s = String(text)
  if (!s.includes(START)) return s
  for (let guard = 0; guard < 20; guard++) {
    const a = s.indexOf(START)
    if (a < 0) break
    const b = s.indexOf(END, a)
    // No end marker (e.g. a title cut short inside the block): everything from the start marker on is internal.
    s = b < 0 ? s.slice(0, a) : s.slice(0, a) + s.slice(b + END.length)
    if (b < 0) break
  }
  return s.trim()
}

/** Thread title for display: the customer's own words, or a plain fallback when only the internal block was stored. */
export function cleanThreadTitle(title: string | null | undefined, fallback = 'New conversation'): string {
  const t = stripAgentIdentity(title)
  if (t) return t
  return title && String(title).includes(START) ? fallback : String(title ?? '') || fallback
}

/**
 * Free Chat prepends internal instructions (mode meta, clock, math rule, search rules) to the stored user turn.
 * The customer should only see what they typed. Plain string scanning only.
 */
export function stripFreeChatPreamble(text: string | null | undefined): string {
  if (text == null) return ''
  let s = String(text)
  if (!s.startsWith('[free-chat-meta:')) return s
  const follow = s.lastIndexOf('<!-- followups:')
  if (follow >= 0) {
    const end = s.indexOf('-->]', follow)
    if (end >= 0) return s.slice(end + 4).trim()
  }
  const attached = s.lastIndexOf('</attached_file>')
  if (attached >= 0) return s.slice(attached + '</attached_file>'.length).trim()
  const math = s.lastIndexOf('Not mental math.]')
  if (math >= 0) return s.slice(math + 'Not mental math.]'.length).trim()
  return s
}

export function stripInternalUserText(text: string | null | undefined): string {
  return formatUserAttachmentText(stripFreeChatPreamble(stripAgentIdentity(text)))
}
