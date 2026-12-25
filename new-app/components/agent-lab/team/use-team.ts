'use client'

import { useEffect } from 'react'
import { usePolled } from '@/components/agent-lab/ops/use-ops-data'
import { gbUrl } from '@/components/agent-lab/ops/gb14'
import { subscribeAgentsEvents } from '@/lib/agent-lab-agents-events'
import type { AgentsDoc } from '@/lib/agent-lab/team'

export const TEAM_CHANGED = 'agentlab:team-changed'

/**
 * The team (agents list). Loaded when the page opens, right after any change on this page (create, rename, remove),
 * and whenever the server pushes `agents_changed` on the shared agent-list event stream. No polling.
 */
export function useAgents() {
  const res = usePolled<AgentsDoc>(gbUrl('agents'))
  const { reload } = res
  useEffect(() => {
    const on = () => reload()
    window.addEventListener(TEAM_CHANGED, on)
    const off = subscribeAgentsEvents(on)
    return () => {
      window.removeEventListener(TEAM_CHANGED, on)
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return res
}

export function teamChanged() {
  window.dispatchEvent(new Event(TEAM_CHANGED))
}
