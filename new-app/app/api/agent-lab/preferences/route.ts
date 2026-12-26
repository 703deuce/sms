import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { requireAgentPrincipal } from '@/lib/server/agent-lab-workers'
import { runnerJson } from '@/lib/server/agent-lab'
import { sanitizePreferences, type AgentPreferences } from '@/lib/agent-lab/preferences'

export const dynamic = 'force-dynamic'

const FIELDS = {
  theme: 'theme',
  compactMode: 'compact_mode',
  askBeforeSend: 'ask_before_send',
  askBeforeSpend: 'ask_before_spend',
  notifyDesktop: 'notify_desktop',
  notifyApprovals: 'notify_approvals',
  notifySchedules: 'notify_schedules',
  voice: 'voice',
} as const satisfies Record<keyof AgentPreferences, string>

type PrefDoc = { preferences?: Record<string, unknown> }

function scopeOf(userId: string) {
  return 'user-' + createHash('sha256').update(userId).digest('hex').slice(0, 24)
}

function fromServer(doc: PrefDoc): Partial<AgentPreferences> {
  const raw = doc.preferences ?? {}
  const out: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(FIELDS)) {
    if (raw[field] !== undefined) out[key] = raw[field]
  }
  return sanitizePreferences(out)
}

const headers = { 'Cache-Control': 'no-store' }

/** Workspace appearance and preference settings, stored on the server for the signed-in user. */
export async function GET(request: Request) {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return auth.response
  try {
    const doc = await runnerJson<PrefDoc>('/gb14/preferences?scope=' + scopeOf(auth.principal.userId), { timeoutMs: 10_000 })
    return NextResponse.json({ preferences: fromServer(doc) }, { headers })
  } catch {
    return NextResponse.json({ error: 'Could not load your settings. Please try again.' }, { status: 502, headers })
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return auth.response
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid settings' }, { status: 400 })
  }
  const patch = sanitizePreferences(body)
  const preferences: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(patch)) preferences[FIELDS[key as keyof AgentPreferences]] = value
  try {
    const doc = await runnerJson<PrefDoc>('/gb14/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: scopeOf(auth.principal.userId), preferences }),
      timeoutMs: 10_000,
    })
    return NextResponse.json({ preferences: fromServer(doc) }, { headers })
  } catch {
    return NextResponse.json({ error: 'Could not save your settings. Please try again.' }, { status: 502, headers })
  }
}
