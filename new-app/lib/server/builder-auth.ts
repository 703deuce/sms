import 'server-only'
import { createHash } from 'node:crypto'
import { getAuthenticatedUser } from '@/lib/server/auth/session'
import { harnessChatById, type HarnessChatSummary } from '@/lib/server/agent-lab-harness'
import { isSupabaseAuthConfigured } from '@/lib/server/supabase/env'
import { isTempAuthBypassEnabled } from '@/lib/server/auth/bypass'

export type BuilderPrincipal = {
  userId: string
  email: string | null
  customerKey: string
  isTestMode: boolean
}

const CHAT_ID_RE = /^[0-9a-f-]{36}$/

/** Deterministic per-user Builder customer namespace (replaces hardcoded "tony-builder" for real users). */
export function builderCustomerFor(userId: string): string {
  const hash = createHash('sha256').update(`builder-tenant:${userId}`).digest('hex').slice(0, 12)
  return `u-${hash}-builder`
}

function isSameOriginBrowserRequest(req: Request): boolean {
  const secFetchSite = req.headers.get('sec-fetch-site')?.toLowerCase()
  if (secFetchSite === 'same-origin') return true
  const origin = req.headers.get('origin') || ''
  const referer = req.headers.get('referer') || ''
  const host = req.headers.get('host') || ''
  if (!host) return false
  try {
    if (origin && new URL(origin).host === host) return true
    if (referer && new URL(referer).host === host) return true
  } catch {
    return false
  }
  return false
}

function isTestModeDeployment(): boolean {
  return (
    process.env.DEV_AUTH_BYPASS === '1' ||
    process.env.TEST_MODE === '1' ||
    process.env.NEXT_PUBLIC_TEST_MODE === '1' ||
    process.env.TRANSOVO_TEST_MODE === '1' ||
    isTempAuthBypassEnabled() ||
    !isSupabaseAuthConfigured()
  )
}

/**
 * Resolve the authenticated Builder principal.
 * - Real Supabase users get strict per-user tenant isolation (customerKey = u-<hash>-builder).
 * - Unauthenticated requests are rejected with null (401) UNLESS the deployment is in Test Mode AND the request is a
 *   same-origin browser request (blocking anonymous cross-origin/script IDOR scraping).
 */
export async function resolveBuilderPrincipal(req: Request): Promise<BuilderPrincipal | null> {
  const user = await getAuthenticatedUser(req).catch(() => null)
  if (user && !user.isBypass) {
    return {
      userId: user.id,
      email: user.email,
      customerKey: builderCustomerFor(user.id),
      isTestMode: false,
    }
  }
  // Allow workspace bypass / Test Mode session for same-origin browser requests (preserves owner's tony-builder projects)
  if (isTempAuthBypassEnabled() || (isTestModeDeployment() && isSameOriginBrowserRequest(req))) {
    return {
      userId: user?.id ?? 'test-mode-guest',
      email: user?.email ?? null,
      customerKey: 'tony-builder',
      isTestMode: true,
    }
  }
  return null
}

/** Check whether a chat belongs to the resolved principal (prevents cross-tenant IDOR). */
export function chatOwnedByPrincipal(chat: HarnessChatSummary, principal: BuilderPrincipal): boolean {
  const cust = (chat.customer || '').trim()
  if (principal.isTestMode) {
    return !cust || cust === 'tony-builder' || cust === 'tony' || cust === principal.customerKey
  }
  // Real authenticated user: owns their isolated namespace (and legacy tony-builder only if explicitly configured as owner email)
  if (cust === principal.customerKey) return true
  const ownerEmail = (process.env.TRANSOVO_OWNER_EMAIL || '').trim().toLowerCase()
  if (ownerEmail && principal.email?.toLowerCase() === ownerEmail && (!cust || cust === 'tony-builder' || cust === 'tony')) {
    return true
  }
  return false
}

export function fileOwnerScope(principal: BuilderPrincipal): string {
  return principal.isTestMode ? 'test-mode-guest' : principal.userId
}

export type BuilderAccessResult =
  | { ok: true; principal: BuilderPrincipal; chat: HarnessChatSummary | null }
  | { ok: false; response: Response }

/**
 * Shared auth + O(1) chat lookup + tenant isolation guard for all Builder API routes.
 * Eliminates anonymous IDOR (P0 #1) and N+1 global harnessChats() scans (P0 #5).
 */
export async function requireBuilderAccess(
  req: Request,
  chatId?: string | null,
  opts?: { requireBuilderProfile?: boolean },
): Promise<BuilderAccessResult> {
  const principal = await resolveBuilderPrincipal(req)
  if (!principal) {
    return { ok: false, response: Response.json({ error: 'Authentication required' }, { status: 401 }) }
  }
  if (chatId === undefined || chatId === null) {
    return { ok: true, principal, chat: null }
  }
  if (!CHAT_ID_RE.test(chatId)) {
    return { ok: false, response: Response.json({ error: 'Invalid project id' }, { status: 400 }) }
  }
  const chat = await harnessChatById(chatId)
  if (!chat) {
    return { ok: false, response: Response.json({ error: 'Unknown project' }, { status: 404 }) }
  }
  if (opts?.requireBuilderProfile !== false && chat.profile !== 'builder') {
    return { ok: false, response: Response.json({ error: 'Unknown project' }, { status: 404 }) }
  }
  if (!chatOwnedByPrincipal(chat, principal)) {
    return { ok: false, response: Response.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  return { ok: true, principal, chat }
}
