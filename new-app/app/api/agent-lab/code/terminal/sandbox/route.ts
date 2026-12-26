import { resolveBuilderPrincipal } from '@/lib/server/builder-auth'
import { agentLabErrorResponse, runnerJson } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

/** BE-275-06: Persisted Terminal sandbox toggle backed by Contabo /gb14/preferences. */
export async function GET(req: Request) {
  const principal = await resolveBuilderPrincipal(req)
  if (!principal) return Response.json({ error: 'Authentication required' }, { status: 401 })
  try {
    const data = await runnerJson<{ preferences?: { terminal_sandbox?: boolean } }>('/gb14/preferences?scope=global', { timeoutMs: 10_000 })
    const enabled = data?.preferences?.terminal_sandbox !== false
    return Response.json({ ok: true, enabled, sandbox: enabled }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

export async function POST(req: Request) {
  const principal = await resolveBuilderPrincipal(req)
  if (!principal) return Response.json({ error: 'Authentication required' }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { enabled?: boolean; sandbox?: boolean } | null
  if (!body || (typeof body.enabled !== 'boolean' && typeof body.sandbox !== 'boolean')) {
    return Response.json({ error: 'enabled (boolean) is required' }, { status: 400 })
  }
  const enabled = typeof body.enabled === 'boolean' ? body.enabled : Boolean(body.sandbox)
  try {
    await runnerJson('/gb14/preferences', {
      method: 'POST',
      body: JSON.stringify({ scope: 'global', terminal_sandbox: enabled }),
      timeoutMs: 10_000,
    })
    return Response.json({ ok: true, enabled, sandbox: enabled }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

export async function PUT(req: Request) {
  return POST(req)
}
