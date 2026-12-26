'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { subscribeAgentsEvents } from '@/lib/agent-lab-agents-events'
import { subscribeNotificationsEvents } from '@/lib/agent-lab-notifications-events'
import type { Overview } from '@/lib/agent-lab/ops'

export type Loadable<T> = { data: T | null; error: string | null; loading: boolean; reload: () => void }

/**
 * Fired in this tab when something the agent does may have changed shared data: a chat's turn started or finished
 * (agent-lab-chat.tsx, from the conversation's live stream). Not a network event; an in-page signal only.
 */
export const LIVE_ACTIVITY = 'agentlab:live-activity'

/** Fired in this tab after the customer answers, approves, or otherwise changes what Needs you shows. */
export const NEEDS_YOU_CHANGED = 'agentlab:needs-you-changed'

/** Fired in this tab when the agent team list changes (same name as components/agent-lab/team/use-team.ts). */
const TEAM_CHANGED = 'agentlab:team-changed'

/** Reloads triggered by LIVE_ACTIVITY or the tab coming back are spaced at least this far apart per endpoint. */
const MIN_RELOAD_GAP_MS = 2_000

/**
 * Loads one JSON endpoint. No timer and no polling: it loads when the page opens, when the customer comes back to the tab,
 * when a chat on this page reports agent activity (LIVE_ACTIVITY), when the team changes (TEAM_CHANGED), when this tab
 * changes Needs-you data (NEEDS_YOU_CHANGED), when the shared agent-list SSE stream pushes a change, and when the page
 * calls reload() after its own change.
 */
export function usePolled<T>(url: string | null): Loadable<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(Boolean(url))
  const alive = useRef(true)
  const lastAt = useRef(0)
  // When the URL changes (for example the Files page turning to the next page), a reply for the old URL that lands
  // late must not overwrite the new one, so only replies for the current URL are applied.
  const currentUrl = useRef(url)

  const load = useCallback(async () => {
    if (!url) return
    lastAt.current = Date.now()
    const current = () => alive.current && currentUrl.current === url
    try {
      const res = await fetch(url, { cache: 'no-store' })
      const body = (await res.json().catch(() => ({}))) as T & { error?: string }
      if (!current()) return
      if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`)
      setData(body)
      setError(null)
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : 'Request failed')
    } finally {
      if (current()) setLoading(false)
    }
  }, [url])

  useEffect(() => {
    alive.current = true
    if (currentUrl.current !== url) {
      currentUrl.current = url
      setLoading(Boolean(url))
    }
    void load()
    if (!url) return () => {
      alive.current = false
    }
    const maybe = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastAt.current >= MIN_RELOAD_GAP_MS) void load()
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') maybe()
    }
    window.addEventListener(LIVE_ACTIVITY, maybe)
    window.addEventListener(TEAM_CHANGED, maybe)
    window.addEventListener(NEEDS_YOU_CHANGED, maybe)
    window.addEventListener('focus', maybe)
    document.addEventListener('visibilitychange', onVis)
    // Shared SSE singletons (/api/agent-lab/gb14/agents/events + /api/agent-lab/notifications/events): zero timers.
    const offSse = subscribeAgentsEvents(maybe)
    const offNotifSse = subscribeNotificationsEvents(() => maybe())
    return () => {
      alive.current = false
      offSse()
      offNotifSse()
      window.removeEventListener(LIVE_ACTIVITY, maybe)
      window.removeEventListener(TEAM_CHANGED, maybe)
      window.removeEventListener(NEEDS_YOU_CHANGED, maybe)
      window.removeEventListener('focus', maybe)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [load, url])

  return { data, error, loading, reload: () => void load() }
}

export function useOverview(): Loadable<Overview> {
  return usePolled<Overview>('/api/agent-lab/overview')
}
