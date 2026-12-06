'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const BASE = '/api/agent-lab/rv'

export class RvError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

export async function rv<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const method = init?.method ?? 'GET'
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(`${BASE}/${path.replace(/^\//, '')}`, {
      method,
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
      const msg =
        data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
          ? (data as { error: string }).error
          : `Request failed (${r.status})`
      // Transient gateway failures (Coolify/Traefik 502/503/504 while the service or a deploy
      // is settling) get one retry for safe methods — a create is never retried, so a
      // retry can never double-create.
      if (attempt === 0 && (r.status === 502 || r.status === 503 || r.status === 504) && method !== 'POST') {
        await new Promise((res) => setTimeout(res, 750))
        continue
      }
      throw new RvError(msg, r.status)
    }
    return data as T
  }
  throw new RvError('Request failed', 0)
}


type Listener = (type: string, data: unknown) => void
const listeners = new Set<Listener>()
let source: EventSource | null = null
let retry: ReturnType<typeof setTimeout> | null = null
const LIVE_TYPES = ['review', 'request', 'feedback', 'site', 'campaign', 'staff', 'share', 'settings', 'bus', 'ready', 'competitor', 'nps']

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
    if (listeners.size && !retry) retry = setTimeout(() => ((retry = null), connect()), 5000)
  }
}

/** One shared EventSource for the whole page; the callback runs for every live event type. */
export function useRvLive(fn: Listener) {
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

/** Fetch once, then refetch when a matching live event arrives (never on a timer). */
export function useRv<T>(path: string | null, liveTypes: string[] = LIVE_TYPES) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const seq = useRef(0)
  const load = useCallback(async () => {
    if (!path) return
    const n = ++seq.current
    try {
      const d = await rv<T>(path)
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
  useRvLive((t) => {
    if (!types.split(',').includes(t)) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void load(), 200)
  })
  return { data, error, loading, reload: load, setData }
}
