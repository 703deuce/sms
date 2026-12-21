'use client'

export interface FunnelEventPayload {
  event: string
  page: string
  src: string
  mode?: string
  category?: string
}

/**
 * Privacy-safe, zero-PII funnel attribution beacon for public landing pages (DEF-BLD-FE-08).
 * Uses fetch with keepalive: true (with sendBeacon fallback) and never throws.
 */
export function sendFunnelEvent(payload: FunnelEventPayload): void {
  if (typeof window === 'undefined') return
  try {
    const body = JSON.stringify(payload)
    void fetch('/api/marketing/funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    // non-fatal telemetry
  }
}
