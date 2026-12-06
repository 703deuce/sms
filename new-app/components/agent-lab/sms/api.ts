'use client'
import { useEffect, useRef } from 'react'

/** Browser helpers for the SMS, Numbers, Compliance and Automations pages. Data comes from /api/agent-lab/sms/* (server proxy). */
export async function smsApi<T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(`/api/agent-lab/sms/${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(j?.error ?? `Request failed (${r.status})`), { status: r.status })
  return j as T
}

/** "1 person" / "2 people" (with thousands separators). */
export function people(n: number): string {
  return `${n.toLocaleString()} ${n === 1 ? 'person' : 'people'}`
}

export type SmsEvent = { type: string; data: any }

/** Live updates over Server-Sent Events (EventSource reconnects by itself). No polling. */
export function useSmsEvents(onEvent: (e: SmsEvent) => void) {
  const ref = useRef(onEvent)
  ref.current = onEvent
  useEffect(() => {
    const es = new EventSource('/api/agent-lab/sms/events')
    const handle = (ev: MessageEvent) => {
      try {
        ref.current(JSON.parse(ev.data))
      } catch {}
    }
    for (const t of ['message', 'conversation', 'note', 'contact', 'campaign', 'automation', 'agent_event']) es.addEventListener(t, handle)
    return () => es.close()
  }, [])
}

export function formatPhone(n?: string | null): string {
  const d = (n ?? '').replace(/\D/g, '')
  const t = d.length === 11 && d.startsWith('1') ? d.slice(1) : d
  return t.length === 10 ? `(${t.slice(0, 3)}) ${t.slice(3, 6)}-${t.slice(6)}` : n ?? ''
}

export function initials(name?: string | null, phone?: string | null): string {
  const n = (name ?? '').trim()
  if (n) return n.split(/\s+/).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')
  return (phone ?? '').replace(/\D/g, '').slice(-2) || '#'
}

const ET = 'America/New_York'
export function relTime(iso?: string | null): string {
  if (!iso) return ''
  const t = new Date(iso)
  const s = (Date.now() - t.getTime()) / 1000
  if (s < 60) return 'now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400 && new Date().toLocaleDateString('en-US', { timeZone: ET }) === t.toLocaleDateString('en-US', { timeZone: ET }))
    return t.toLocaleTimeString('en-US', { timeZone: ET, hour: 'numeric', minute: '2-digit' })
  if (s < 6 * 86400) return t.toLocaleDateString('en-US', { timeZone: ET, weekday: 'short' })
  return t.toLocaleDateString('en-US', { timeZone: ET, month: 'short', day: 'numeric' })
}
export function clock(iso?: string | null): string {
  return iso ? new Date(iso).toLocaleTimeString('en-US', { timeZone: ET, hour: 'numeric', minute: '2-digit' }) : ''
}
export function dayLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date().toLocaleDateString('en-US', { timeZone: ET })
  const yest = new Date(Date.now() - 86400000).toLocaleDateString('en-US', { timeZone: ET })
  const k = d.toLocaleDateString('en-US', { timeZone: ET })
  if (k === today) return 'Today'
  if (k === yest) return 'Yesterday'
  return d.toLocaleDateString('en-US', { timeZone: ET, weekday: 'long', month: 'short', day: 'numeric' })
}
export function fullTime(iso?: string | null): string {
  return iso ? `${new Date(iso).toLocaleString('en-US', { timeZone: ET, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} ET` : ''
}

// GSM 03.38 (same table as the Rust service)
const GSM_BASIC = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
const GSM_EXT = '^{}\\[~]|€\f'
export function segments(body: string): { encoding: 'GSM-7' | 'UCS-2'; units: number; segments: number; perSegment: number } {
  let septets = 0
  let gsm = true
  for (const c of body) {
    if (GSM_BASIC.includes(c)) septets += 1
    else if (GSM_EXT.includes(c)) septets += 2
    else { gsm = false; break }
  }
  if (gsm) {
    const segs = septets === 0 ? 0 : septets <= 160 ? 1 : Math.ceil(septets / 153)
    return { encoding: 'GSM-7', units: septets, segments: segs, perSegment: segs > 1 ? 153 : 160 }
  }
  let units = 0
  for (const c of body) units += c.length // UTF-16 code units
  const segs = units === 0 ? 0 : units <= 70 ? 1 : Math.ceil(units / 67)
  return { encoding: 'UCS-2', units, segments: segs, perSegment: segs > 1 ? 67 : 70 }
}

export function avatarTone(seed: string): string {
  const tones = ['bg-accent text-accent-foreground', 'bg-sky-100 text-sky-800', 'bg-teal-100 text-teal-800', 'bg-emerald-100 text-emerald-800', 'bg-blue-100 text-blue-800', 'bg-slate-100 text-slate-700', 'bg-cyan-100 text-cyan-800']
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return tones[h % tones.length]!
}
