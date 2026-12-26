'use client'

import { useCallback, useSyncExternalStore } from 'react'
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
type Snapshot = { data: unknown; error: string | null; loading: boolean }
type SharedEntry = {
  snapshot: Snapshot
  lastAt: number
  inflight: Promise<void> | null
  listeners: Set<() => void>
  dispose: () => void
}

/** One request and one set of event listeners per endpoint, shared by every mounted view (desktop and mobile drawers). */
const sharedEntries = new Map<string, SharedEntry>()
const EMPTY: Snapshot = { data: null, error: null, loading: false }
const PENDING: Snapshot = { data: null, error: null, loading: true }

function updateShared(entry: SharedEntry, next: Snapshot) {
  const prev = entry.snapshot
  let data = next.data
  if (prev.data !== null && data !== null && prev.data !== data) {
    try {
      if (JSON.stringify(prev.data) === JSON.stringify(data)) data = prev.data
    } catch {
      /* keep the new value */
    }
  }
  if (prev.data === data && prev.error === next.error && prev.loading === next.loading) return
  entry.snapshot = { data, error: next.error, loading: next.loading }
  for (const l of [...entry.listeners]) l()
}

function loadShared(url: string, followUp = false): Promise<void> {
  const entry = sharedEntries.get(url)
  if (!entry) return Promise.resolve()
  if (entry.inflight) {
    // An explicit change during a read: fetch once more afterwards so the change is not missed.
    if (followUp) return entry.inflight.then(() => (sharedEntries.get(url) === entry ? loadShared(url) : undefined))
    return entry.inflight
  }
  entry.lastAt = Date.now()
  const current = () => sharedEntries.get(url) === entry
  entry.inflight = (async () => {
    try {
      const res = await fetch(url, { cache: 'no-store' })
      const body = (await res.json().catch(() => ({}))) as { error?: string }
      if (!current()) return
      if (!res.ok) throw new Error(body?.error || 'Request failed (' + res.status + ')')
      updateShared(entry, { data: body, error: null, loading: false })
    } catch (e) {
      if (current()) updateShared(entry, { ...entry.snapshot, error: e instanceof Error ? e.message : String(e), loading: false })
    } finally {
      entry.inflight = null
    }
  })()
  return entry.inflight
}

function subscribeShared(url: string, listener: () => void): () => void {
  let entry = sharedEntries.get(url)
  if (!entry) {
    const created: SharedEntry = {
      snapshot: PENDING,
      lastAt: 0,
      inflight: null,
      listeners: new Set(),
      dispose: () => {},
    }
    sharedEntries.set(url, created)
    entry = created
    const maybe = () => {
      if (document.visibilityState === 'visible' && Date.now() - created.lastAt >= MIN_RELOAD_GAP_MS) void loadShared(url)
    }
    // A change the customer just made must show at once, even inside the spacing window.
    const changed = () => {
      void loadShared(url, true)
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') maybe()
    }
    window.addEventListener(LIVE_ACTIVITY, maybe)
    window.addEventListener(TEAM_CHANGED, changed)
    window.addEventListener(NEEDS_YOU_CHANGED, changed)
    document.addEventListener('visibilitychange', onVis)
    // Shared SSE singletons (/api/agent-lab/gb14/agents/events + /api/agent-lab/notifications/events): zero timers.
    const offSse = subscribeAgentsEvents(() => {
      if (document.visibilityState === 'visible') void loadShared(url)
    })
    const offNotifSse = subscribeNotificationsEvents(() => maybe())
    created.dispose = () => {
      offSse()
      offNotifSse()
      window.removeEventListener(LIVE_ACTIVITY, maybe)
      window.removeEventListener(TEAM_CHANGED, changed)
      window.removeEventListener(NEEDS_YOU_CHANGED, changed)
      document.removeEventListener('visibilitychange', onVis)
    }
    created.listeners.add(listener)
    void loadShared(url)
  } else {
    entry.listeners.add(listener)
  }
  const held = entry
  return () => {
    held.listeners.delete(listener)
    if (held.listeners.size === 0 && sharedEntries.get(url) === held) {
      held.dispose()
      sharedEntries.delete(url)
    }
  }
}

export function usePolled<T>(url: string | null): Loadable<T> {
  const subscribe = useCallback((listener: () => void) => (url ? subscribeShared(url, listener) : () => {}), [url])
  const getSnapshot = useCallback(() => (url ? sharedEntries.get(url)?.snapshot ?? PENDING : EMPTY), [url])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => (url ? PENDING : EMPTY))
  const reload = useCallback(() => {
    if (url) void loadShared(url, true)
  }, [url])
  return { data: snapshot.data as T | null, error: snapshot.error, loading: snapshot.loading, reload }
}

export function useOverview(): Loadable<Overview> {
  return usePolled<Overview>('/api/agent-lab/overview')
}
