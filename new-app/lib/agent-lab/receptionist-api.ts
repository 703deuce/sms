// The body may be a JSON object (serialised below) or a ready string; RequestInit's own body type is left out so
// object bodies type-check (it was intersected before, which rejected every object body at type level).
export async function rtApi<T = any>(path: string, init: Omit<RequestInit, 'body'> & { body?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && typeof init.body !== 'string') {
    headers.set('Content-Type', 'application/json')
  }
  const r = await fetch(`/api/agent-lab/receptionist/${path.replace(/^\//, '')}`, {
    ...init,
    headers,
    body: init.body == null ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body),
    cache: 'no-store',
  })
  const text = await r.text()
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { data = { error: text } }
  if (!r.ok) throw new Error(data?.error || `Request failed (${r.status})`)
  return data as T
}

export function rtEvents(onEvent: (ev: { type: string; data: any; at?: string }) => void): () => void {
  const es = new EventSource('/api/agent-lab/receptionist/events')
  es.onmessage = (m) => {
    if (!m.data || m.data === 'ping') return
    try {
      const ev = JSON.parse(m.data)
      if (ev?.type) onEvent(ev)
    } catch { /* keep-alive */ }
  }
  return () => es.close()
}
