'use client'

import { usePolled } from '@/components/agent-lab/ops/use-ops-data'
import { gbUrl } from '@/components/agent-lab/ops/gb14'
import type { AgentsDoc } from '@/lib/agent-lab/team'

export const TEAM_CHANGED = 'agentlab:team-changed'

/**
 * The team (agents list). Loaded when the page opens, right after any change on this page (create, rename, remove),
 * and whenever the server pushes `agents_changed` on the shared agent-list event stream. No polling.
 * The shared store owns these subscriptions, so each change causes a single refresh.
 */
export function useAgents() {
  return usePolled<AgentsDoc>(gbUrl('agents'))
}

export function teamChanged() {
  window.dispatchEvent(new Event(TEAM_CHANGED))
}
