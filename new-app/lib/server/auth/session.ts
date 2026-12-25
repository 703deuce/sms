import 'server-only'
import type { User } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'
import { getPrisma } from '@/lib/server/db'
import { resolveInternalUserId } from '@/lib/server/internal-user'
import { createSupabaseServerClient } from '@/lib/server/supabase/server-client'
import { isSupabaseAuthConfigured } from '@/lib/server/supabase/env'
import { isTempAuthBypassEnabled } from '@/lib/server/auth/bypass'

export type AppAuthUser = {
  id: string
  email: string | null
  supabaseUser: User | null
  /** True when resolved via the temporary auth bypass rather than a Supabase session cookie. */
  isBypass?: boolean
}

const BYPASS_CACHE_TTL_MS = 5 * 60_000
let cachedBypassUser: { user: AppAuthUser; at: number } | null = null
let inflightBypassUser: Promise<AppAuthUser | null> | null = null

async function resolveBypassUser(): Promise<AppAuthUser | null> {
  if (cachedBypassUser && Date.now() - cachedBypassUser.at < BYPASS_CACHE_TTL_MS) {
    return cachedBypassUser.user
  }
  if (inflightBypassUser) return inflightBypassUser

  const work = (async (): Promise<AppAuthUser | null> => {
    try {
      const id = await resolveInternalUserId()
      const prisma = getPrisma()
      const row = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true } })
      if (row) {
        const user: AppAuthUser = { id: row.id, email: row.email, supabaseUser: null, isBypass: true }
        cachedBypassUser = { user, at: Date.now() }
        return user
      }
    } catch {
      // Fallback if DB is temporarily unreachable while bypass is enabled
      return { id: 'workspace-owner', email: null, supabaseUser: null, isBypass: true }
    }
    return null
  })().finally(() => {
    if (inflightBypassUser === work) inflightBypassUser = null
  })

  inflightBypassUser = work
  return work
}

function requestHasAuthCredentials(request?: NextRequest | Request): boolean {
  if (!request) return true
  const auth = request.headers.get('authorization')
  if (auth && auth.trim().length > 0) return true
  const cookie = request.headers.get('cookie')
  if (cookie && cookie.includes('sb-')) return true
  return false
}

/** Resolved Prisma user id from Supabase session, or workspace owner when temporary auth bypass is active. */
export async function getAuthenticatedUserId(request?: NextRequest | Request): Promise<string | null> {
  const user = await getAuthenticatedUser(request)
  return user?.id ?? null
}

export async function getAuthenticatedUser(request?: NextRequest | Request): Promise<AppAuthUser | null> {
  const bypassAllowed = isTempAuthBypassEnabled() || process.env.DEV_AUTH_BYPASS === '1'

  if (!isSupabaseAuthConfigured()) {
    return bypassAllowed ? resolveBypassUser() : null
  }

  // Fast path: when a request carries neither a Supabase auth cookie nor an Authorization header,
  // skip the remote Supabase getUser() round-trip and resolve the cached bypass user immediately.
  if (bypassAllowed && !requestHasAuthCredentials(request)) {
    return resolveBypassUser()
  }

  const supabase = await createSupabaseServerClient(request)
  if (!supabase) return bypassAllowed ? resolveBypassUser() : null

  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    return bypassAllowed ? resolveBypassUser() : null
  }

  const prisma = getPrisma()
  const row = await prisma.user.findUnique({
    where: { id: data.user.id },
    select: { id: true, email: true },
  })
  if (!row) {
    const email = data.user.email?.trim().toLowerCase()
    if (email) {
      const byEmail = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } })
      if (byEmail) return { id: byEmail.id, email: byEmail.email, supabaseUser: data.user }
    }
    return bypassAllowed ? resolveBypassUser() : null
  }

  return { id: row.id, email: row.email, supabaseUser: data.user }
}

export async function requireAuthenticatedUser(request?: NextRequest | Request): Promise<AppAuthUser> {
  const user = await getAuthenticatedUser(request)
  if (!user) throw new AuthRequiredError()
  return user
}

export class AuthRequiredError extends Error {
  readonly status = 401
  constructor() {
    super('Authentication required')
    this.name = 'AuthRequiredError'
  }
}

export class ForbiddenError extends Error {
  readonly status = 403
  constructor(message = 'Forbidden') {
    super(message)
    this.name = 'ForbiddenError'
  }
}
