"use client"

import { useEffect, useRef } from "react"

const BASE = "/api/agent-lab/payments"

export class PayError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

export async function pay<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const r = await fetch(`${BASE}/${path.replace(/^\//, "")}`, {
    method: init?.method ?? "GET",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  })
  const text = await r.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  if (!r.ok) {
    const msg = data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
      ? (data as { error: string }).error
      : `Request failed (${r.status})`
    throw new PayError(msg, r.status)
  }
  return data as T
}

export const exportUrl = (qs: string) => `${BASE}/payments/export.csv${qs ? `?${qs}` : ""}`
export const qrUrl = (requestId: string) => `${BASE}/requests/${encodeURIComponent(requestId)}/qr.svg`

type Listener = (type: string, data: unknown) => void
const listeners = new Set<Listener>()
let source: EventSource | null = null
let retry: ReturnType<typeof setTimeout> | null = null

function connect() {
  if (source || typeof window === "undefined") return
  const es = new EventSource(`${BASE}/events`)
  source = es
  es.onmessage = (ev) => {
    try {
      const parsed = JSON.parse(ev.data) as { type?: string; data?: unknown }
      listeners.forEach((l) => l(parsed.type || "bus", parsed.data))
    } catch { /* ignore */ }
  }
  es.onerror = () => {
    es.close()
    source = null
    if (listeners.size && !retry) retry = setTimeout(() => ((retry = null), connect()), 5000)
  }
}

/** Live updates over SSE (no polling). */
export function usePayLive(fn: Listener) {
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
