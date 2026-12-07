/**
 * Plain-language error mapper (elevation pass, cross-cutting #3).
 *
 * One place that turns raw service/run errors into one sentence a customer
 * can act on. The raw text is never thrown away — it rides along as
 * `detail` so surfaces can put it behind a "Details" disclosure instead of
 * printing "HTTP 401 … token=…" at the user. Already-plain messages from
 * the services pass through untouched.
 */

export type PlainError = {
  /** One plain sentence: what happened + what to do. Safe to show as-is. */
  message: string
  /** The raw error, when it was technical. For a Details disclosure only. */
  detail?: string
}

const FALLBACK = 'Something went wrong on our side. Try again in a moment.'

/** Raw IDs (ct_…, au_…, wfr_…), JSON blobs, and stack fragments mark a string as internal. */
const TECHNICAL =
  /(https?\s*\d{3}|\bhttp\s*\d|token\s*=|code\s*=|stack|traceback|\{\s*"|\b(?:ct|au|wfr|rv|inv|est)_[a-z0-9]{6,}\b|econn|enotfound|socket hang|ssl|certificate|panic|unwrap)/i

export function plainError(raw: unknown): PlainError {
  const text = raw instanceof Error ? raw.message : typeof raw === 'string' ? raw : ''
  const t = text.trim()
  if (!t) return { message: FALLBACK }
  if (/\b401\b|\b403\b|unauthor|forbidden|refused the api connection|invalid.*key|key was rejected/i.test(t)) {
    // A rejected key message from a provider is already plain and actionable — keep it.
    if (/key/i.test(t) && !TECHNICAL.test(t) && t.length <= 220) return { message: t }
    return {
      message: 'The connection was refused — a sign-in or permission needs attention before this can run.',
      detail: t,
    }
  }
  if (/\b404\b|not found/i.test(t)) {
    return { message: "Something this needs couldn't be found. It may have been moved or removed.", detail: t }
  }
  if (/\b429\b|rate.?limit|too many requests/i.test(t)) {
    return { message: 'Too much is happening at once. Wait a moment, then try again.', detail: t }
  }
  if (/timeout|timed out|deadline exceeded/i.test(t)) {
    return { message: 'That took too long and timed out. Try again in a moment.', detail: t }
  }
  if (/network|fetch failed|failed to fetch|offline|connection refused|connection reset/i.test(t)) {
    return { message: "Couldn't reach the service. Check the connection, then try again.", detail: t }
  }
  if (/\b5\d\d\b|internal server|bad gateway|service unavailable/i.test(t)) {
    return { message: FALLBACK, detail: t }
  }
  if (TECHNICAL.test(t) || t.length > 220) return { message: FALLBACK, detail: t }
  return { message: t }
}

/** Convenience: just the plain sentence. */
export function plainErrorMessage(raw: unknown): string {
  return plainError(raw).message
}
