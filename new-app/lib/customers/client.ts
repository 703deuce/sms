'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const BASE = '/api/agent-lab/crm'

export class CrmError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

export async function crm<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const r = await fetch(`${BASE}/${path.replace(/^\//, '')}`, {
    method: init?.method ?? 'GET',
    headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  })
  const text = await r.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!r.ok) {
    const msg = (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
      ? (data as { error: string }).error
      : `Request failed (${r.status})`)
    throw new CrmError(msg, r.status)
  }
  return data as T
}

// ---- live updates: one EventSource per tab, shared by every hook on the page (Server-Sent Events, no polling)
type Listener = (type: string, data: unknown) => void
const listeners = new Set<Listener>()
let source: EventSource | null = null
let retry: ReturnType<typeof setTimeout> | null = null
const LIVE_TYPES = ['contact', 'company', 'deal', 'task', 'note', 'field', 'activity', 'list', 'segment', 'bus', 'settings', 'sequence']

function connect() {
  if (source || typeof window === 'undefined') return
  const es = new EventSource(`${BASE}/events`)
  source = es
  for (const t of LIVE_TYPES) {
    es.addEventListener(t, (ev) => {
      let payload: unknown = null
      try {
        payload = JSON.parse((ev as MessageEvent).data)?.data
      } catch {
        payload = null
      }
      listeners.forEach((l) => l(t, payload))
    })
  }
  es.onerror = () => {
    es.close()
    source = null
    // Reconnect after a pause while someone is still listening (EventSource reconnect, not polling for data).
    if (listeners.size && !retry) retry = setTimeout(() => ((retry = null), connect()), 5000)
  }
}

export function useCrmLive(fn: Listener) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    const l: Listener = (t, d) => ref.current(t, d)
    listeners.add(l)
    connect()
    return () => {
      listeners.delete(l)
      if (!listeners.size && source) {
        source.close()
        source = null
      }
    }
  }, [])
}

/** Load a CRM resource and reload it when a related live event arrives. */
export function useCrm<T>(path: string | null, liveTypes: string[] = LIVE_TYPES) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const seq = useRef(0)
  const load = useCallback(async () => {
    if (!path) return
    const n = ++seq.current
    try {
      const d = await crm<T>(path)
      if (n === seq.current) {
        setData(d)
        setError(null)
      }
    } catch (e) {
      if (n === seq.current) setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      if (n === seq.current) setLoading(false)
    }
  }, [path])
  useEffect(() => {
    setLoading(true)
    void load()
  }, [load])
  const types = liveTypes.join(',')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useCrmLive((t) => {
    if (!types.split(',').includes(t)) return
    // Coalesce bursts (one change emits a record + an activity + a bus event).
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void load(), 150)
  })
  return { data, error, loading, reload: load, setData }
}
