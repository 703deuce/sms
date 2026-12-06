"use client"

import { useEffect, useRef } from "react"

const BASE = "/api/agent-lab/billing"

export class BillingError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

export async function billing<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const r = await fetch(`${BASE}/${path.replace(/^\//, "")}`, {
    method: init?.method ?? "GET",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  })
  const ct = r.headers.get("content-type") || ""
  if (ct.includes("pdf")) {
    if (!r.ok) throw new BillingError("Could not download the PDF", r.status)
    return (await r.blob()) as T
  }
  const text = await r.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  if (!r.ok) {
    const raw = data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
      ? (data as { error: string }).error
      : `Request failed (${r.status})`
    // Never show a raw database error to the user (I4: "duplicate key value violates unique
    // constraint \"line_items_pkey\"" was shown word-for-word). The raw string still goes to the
    // console so it is not lost.
    if (/duplicate key|unique constraint|_pkey|violates/i.test(raw)) {
      console.error("billing request failed:", raw)
      throw new BillingError("That record already exists — please try again", r.status)
    }
    throw new BillingError(raw, r.status)
  }
  return data as T
}

/** Upload raw image bytes (logo, cover, or a line photo). The service sniffs the type. */
export async function billingUpload(kind: "logo" | "cover" | "photo", file: File): Promise<{ id: string; url: string }> {
  const r = await fetch(`${BASE}/uploads?kind=${kind}&filename=${encodeURIComponent(file.name)}`, { method: "POST", body: await file.arrayBuffer(), cache: "no-store" })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new BillingError(typeof data?.error === "string" ? data.error : `Upload failed (${r.status})`, r.status)
  return data
}

/** HTML or plain text bodies (the email preview). */
export async function billingText(path: string, body: unknown): Promise<string> {
  const r = await fetch(`${BASE}/${path.replace(/^\//, "")}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" })
  if (!r.ok) throw new BillingError(`Request failed (${r.status})`, r.status)
  return r.text()
}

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

export function useBillingLive(fn: Listener) {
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
