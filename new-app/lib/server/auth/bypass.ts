/**
 * Temporary workspace auth bypass (Dec 18 2026 — John).
 * Keeps all Supabase auth, JWT session verification, onboarding, and billing code intact,
 * while auto-entering the workspace session with zero login wall until TRANSOVO_ENFORCE_AUTH=1.
 */
export function isTempAuthBypassEnabled(): boolean {
  return process.env.TRANSOVO_ENFORCE_AUTH !== '1'
}
