'use client'

import { toast } from 'sonner'

/**
 * R-CLIP (page fix plan, Dec 9): one copy action for every "Copy" button.
 *
 * Before this, each page called navigator.clipboard.writeText on its own and either swallowed a refusal
 * (`catch {}`) or showed "Copied" without waiting for the result, so a browser that blocked the clipboard
 * left the user with no feedback or a false success. This helper:
 *   1. tries the async Clipboard API,
 *   2. falls back to the legacy copy command (works on pages where the async API is blocked),
 *   3. always tells the user the real outcome: a "Copied" toast, or "Could not copy" with the text shown
 *      so it can be copied by hand.
 * Returns true only when the text really reached the clipboard.
 */
export async function copyText(text: string, opts?: { success?: string; inlineFeedback?: boolean }): Promise<boolean> {
  let ok = false
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      ok = true
    }
  } catch {
    ok = false
  }
  if (!ok) ok = legacyCopy(text)
  // inlineFeedback: the button that was pressed already shows its own "Copied!" state (e.g. inside a bottom
  // sheet whose primary action a bottom toast would cover), so skip the duplicate success toast. Failures still toast.
  if (ok && !opts?.inlineFeedback) {
    toast.success(opts?.success ?? 'Copied')
  } else if (!ok) {
    toast.error('Could not copy', {
      description: `Your browser blocked copying. Select this and copy it by hand: ${text.length > 300 ? `${text.slice(0, 300)}…` : text}`,
      duration: 15_000,
    })
  }
  return ok
}

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.top = '0'
  ta.style.left = '0'
  ta.style.opacity = '0'
  const active = document.activeElement as HTMLElement | null
  document.body.appendChild(ta)
  try {
    ta.select()
    ta.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(ta)
    active?.focus?.()
  }
}
