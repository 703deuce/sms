import { agentEmberGwBase, agentEmberGwHeaders } from '@/lib/server/agent-ember-gw'
import { requireAgentPrincipal } from '@/lib/server/agent-lab-workers'

export const dynamic = 'force-dynamic'

/** Thin proxy to Rust agent-ember-gw-rs POST /v1/live-session (LiveKit room + JWT minted in Rust). */
export async function POST(request: Request) {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return auth.response
  const body = await request.text()
  const upstream = await fetch(`${agentEmberGwBase()}/v1/live-session`, {
    method: 'POST',
    headers: agentEmberGwHeaders({ 'Content-Type': 'application/json' }),
    body,
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  })
  const text = await upstream.text()
  return new Response(text, {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  })
}
