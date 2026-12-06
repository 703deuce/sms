'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const BASE = '/api/agent-lab/ct'

export class CtError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

export async function ct<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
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
    const msg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${r.status})`
    throw new CtError(msg, r.status)
  }
  return data as T
}

export const recordingUrl = (id: string) => `${BASE}/recording/${encodeURIComponent(id)}`

type Listener = (type: string, data: unknown) => void
const listeners = new Set<Listener>()
let source: EventSource | null = null
let retry: ReturnType<typeof setTimeout> | null = null
const LIVE_TYPES = ['call', 'source', 'flow', 'number', 'conversion', 'form', 'settings', 'seen', 'property', 'bus', 'ready', 'revenue', 'question', 'textback']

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
export function useCtLive(fn: Listener) {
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
export function useCt<T>(path: string | null, liveTypes: string[] = LIVE_TYPES) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const seq = useRef(0)
  const load = useCallback(async () => {
    if (!path) return
    const n = ++seq.current
    try {
      const d = await ct<T>(path)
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
  useCtLive((t) => {
    if (!types.split(',').includes(t)) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void load(), 200)
  })
  return { data, error, loading, reload: load, setData }
}
