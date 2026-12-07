'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const BASE = '/api/agent-lab/automations'

export class AutoError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

export async function auto<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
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
    const msg = data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string' ? (data as { error: string }).error : `Request failed (${r.status})`
    throw new AutoError(msg, r.status)
  }
  return data as T
}

// ---- live updates: one shared EventSource (SSE, never polling) ----
type Listener = (type: string, data: Record<string, unknown>) => void
const listeners = new Set<Listener>()
let source: EventSource | null = null
let retry: ReturnType<typeof setTimeout> | null = null
const LIVE_TYPES = ['automation.updated', 'run.created', 'run.updated', 'run.step', 'ready']

function connect() {
  if (source || typeof window === 'undefined') return
  const es = new EventSource(`${BASE}/events`)
  source = es
  for (const t of LIVE_TYPES) {
    es.addEventListener(t, (ev) => {
      let payload: Record<string, unknown> = {}
      try {
        payload = JSON.parse((ev as MessageEvent).data)?.data ?? {}
      } catch {
        payload = {}
      }
      listeners.forEach((l) => l(t, payload))
    })
  }
  es.onerror = () => {
    es.close()
    source = null
    if (listeners.size && !retry) retry = setTimeout(() => ((retry = null), connect()), 5000)
  }
}

export function useAutoLive(fn: Listener) {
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

export function useAuto<T>(path: string | null, liveTypes: string[] = LIVE_TYPES) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const seq = useRef(0)
  const load = useCallback(async () => {
    if (!path) return
    const n = ++seq.current
    try {
      const d = await auto<T>(path)
      // An OK response with an empty or unparseable body resolves to null
      // in auto(). That is never a real payload for these endpoints (every
      // consumer expects an object) — during a deploy's container swap it
      // is exactly the shape a half-answered request takes — so treat it
      // as a failed load: the last good data stays installed and only the
      // error surfaces. A failed load already behaved that way; this
      // closes the one path where a bad response could replace good state
      // (the editor used to drop to its skeleton until the next event).
      if (d == null) throw new Error('Empty response')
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
  useAutoLive((t) => {
    if (!types.split(',').includes(t)) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void load(), 150)
  })
  return { data, error, loading, reload: load, setData }
}
