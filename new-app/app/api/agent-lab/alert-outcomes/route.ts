import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Scheduler-alert outcomes for Settings > Notifications: whether each scheduled-job alert was sent to your Notifications chat,
 * held (recorded only) or failed, and when. Read-only. The jobs service answers with plain words only; its token stays on the server.
 * Same server-side pattern as conversations/[id]/working-on.
 */
function jobsBase(): string {
  const set = process.env.JOBS_SVC_URL?.trim()
  if (set) return set.replace(/\/+$/, '')
  try {
    const host = new URL(process.env.AGENT_LAB_URL?.trim() || '').hostname
    if (host) return `http://${host}:8108`
  } catch {
    /* fall through */
  }
  return 'http://127.0.0.1:8108'
}

export async function GET() {
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  try {
    const res = await fetch(`${jobsBase()}/v1/alerts/outcomes`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
      headers: { ...(token ? { 'x-session-api-key': token } : {}), 'x-tenant-id': process.env.JOBS_TENANT?.trim() || 'agent-lab' },
    })
    if (!res.ok) return NextResponse.json({ error: 'Could not load alert history right now.' }, { status: 502 })
    return NextResponse.json(await res.json())
  } catch {
    return NextResponse.json({ error: 'Could not load alert history right now.' }, { status: 502 })
  }
}
