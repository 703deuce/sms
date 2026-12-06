'use client'
import { useEffect, useRef } from 'react'

/** Browser helpers for Ask Telnyx. Data comes from /api/agent-lab/support/* (server proxy). */
export async function supportApi<T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(`/api/agent-lab/support/${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error ?? `Request failed (${r.status})`)
  return j as T
}

export type SupportAsk = {
  id: string
  thread_id: string
  question: string
  answer?: string | null
  state: string
  asked_by: string
  asked_at: string
  answered_at?: string | null
  latency_ms?: number | null
}

export type SupportThread = {
  id: string
  context_id: string
  topic?: string | null
  subject_kind: string
  subject_ref?: string | null
  opened_by: string
  status: string
  ticket_id?: string | null
  ticket_url?: string | null
  created_at: string
  updated_at: string
  latest_state?: string | null
  latest_question?: string | null
  latest_answer?: string | null
  asks?: SupportAsk[]
}

export type SupportSettings = {
  allow_tickets: boolean
  auto_diagnose: boolean
  max_asks_per_day: number
  asks_today: number
  key_configured: boolean
}

export function useSupportEvents(onEvent: (e: { type: string; data: any }) => void) {
  const ref = useRef(onEvent)
  ref.current = onEvent
  useEffect(() => {
    const es = new EventSource('/api/agent-lab/support/events')
    const handle = (ev: MessageEvent) => {
      try {
        ref.current(JSON.parse(ev.data))
      } catch {}
    }
    for (const t of ['support.asked', 'support.answered', 'support.failed', 'support.ticket_opened', 'ready']) {
      es.addEventListener(t, handle)
    }
    return () => es.close()
  }, [])
}

export function prefillQuestion(kind: string, ref?: string | null): string {
  const r = (ref ?? '').trim()
  switch (kind) {
    case 'number':
      return r ? `Can ${r} send A2P texts, and if not, why?` : 'Can this number send A2P texts, and if not, why?'
    case 'campaign':
      return r ? `What is the status of 10DLC campaign ${r}?` : 'What is the status of this 10DLC campaign?'
    case 'brand':
      return r ? `What is the status of 10DLC brand ${r}?` : 'What is the status of this 10DLC brand?'
    case 'call':
      return r ? `Please troubleshoot voice call ${r}.` : 'Please help troubleshoot this voice call.'
    case 'porting':
      return r ? `What is the status of porting request ${r}?` : 'What is the status of this porting request?'
    default:
      return ''
  }
}

export function isWorking(state?: string | null): boolean {
  return state === 'submitted' || state === 'working'
}
