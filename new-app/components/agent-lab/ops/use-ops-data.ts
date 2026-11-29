'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Overview } from '@/lib/agent-lab/ops'

export type Loadable<T> = { data: T | null; error: string | null; loading: boolean; reload: () => void }

/**
 * Fired in this tab when something the agent does may have changed shared data: a chat's turn started or finished
 * (agent-lab-chat.tsx, from the conversation's live stream). Not a network event; an in-page signal only.
 */
export const LIVE_ACTIVITY = 'agentlab:live-activity'

/** Reloads triggered by LIVE_ACTIVITY or the tab coming back are spaced at least this far apart per endpoint. */
const MIN_RELOAD_GAP_MS = 2_000

/**
 * Loads one JSON endpoint. No timer: it loads when the page opens, when the customer comes back to the tab, when a chat
 * on this page reports agent activity (LIVE_ACTIVITY), and when the page calls reload() after its own change.
 * `_intervalMs` is ignored (kept so callers did not have to change); timers were removed on purpose (Nov 29, 2026).
 */
export function usePolled<T>(url: string | null, _intervalMs?: number): Loadable<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(Boolean(url))
  const alive = useRef(true)
  const lastAt = useRef(0)

  const load = useCallback(async () => {
    if (!url) return
    lastAt.current = Date.now()
    try {
      const res = await fetch(url, { cache: 'no-store' })
      const body = (await res.json().catch(() => ({}))) as T & { error?: string }
      if (!alive.current) return
      if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`)
      setData(body)
      setError(null)
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'Request failed')
    } finally {
      if (alive.current) setLoading(false)
    }
  }, [url])

  useEffect(() => {
    alive.current = true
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
    window.addEventListener('focus', maybe)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      alive.current = false
      window.removeEventListener(LIVE_ACTIVITY, maybe)
      window.removeEventListener('focus', maybe)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [load, url])

  return { data, error, loading, reload: () => void load() }
}

export function useOverview(): Loadable<Overview> {
  return usePolled<Overview>('/api/agent-lab/overview')
}
