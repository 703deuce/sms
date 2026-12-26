/**
 * One shared EventSource for the zero-polling Notifications push stream (/api/agent-lab/notifications/events,
 * proxied from agent-lab-runner GET /notifications/events). Every Needs-you / Agent Lab view subscribes here,
 * so a page holds at most ONE SSE connection with zero timers and zero polling.
 */

export const NOTIFICATIONS_EVENTS_URL = '/api/agent-lab/notifications/events'
export const NEEDS_YOU_CHANGED_EVENT = 'agentlab:needs-you-changed'
export const TEAM_CHANGED_EVENT = 'agentlab:team-changed'

export type NeedsYouChangedPayload = {
  event: string
  kind: 'approval' | 'decision' | 'responsibility_created' | string
  item_id: string | null
  chat_id: string | null
  summary: string | null
  created_at: string | number | null
}

type Listener = (payload: NeedsYouChangedPayload | null) => void

let source: EventSource | null = null
const listeners = new Set<Listener>()

export function parseNotificationPayload(
  raw: string,
  fallbackEvent = 'needs_you_changed',
): NeedsYouChangedPayload | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return null
    const eventName =
      typeof parsed.event === 'string' && parsed.event.trim() ? parsed.event.trim() : fallbackEvent
    const kind =
      typeof parsed.kind === 'string' && parsed.kind.trim()
        ? parsed.kind.trim()
        : fallbackEvent === 'responsibility_created'
          ? 'responsibility_created'
          : 'decision'
    return {
      event: eventName,
      kind,
      item_id: typeof parsed.item_id === 'string' ? parsed.item_id : null,
      chat_id: typeof parsed.chat_id === 'string' ? parsed.chat_id : null,
      summary: typeof parsed.summary === 'string' ? parsed.summary : null,
      created_at:
        typeof parsed.created_at === 'string' || typeof parsed.created_at === 'number'
          ? parsed.created_at
          : null,
    }
  } catch {
    return null
  }
}

function dispatchNotification(payload: NeedsYouChangedPayload | null) {
  for (const l of [...listeners]) {
    try {
      l(payload)
    } catch {
      /* one subscriber failing must not stop the others */
    }
  }
  if (typeof window !== 'undefined' && payload) {
    window.dispatchEvent(new CustomEvent(NEEDS_YOU_CHANGED_EVENT, { detail: payload }))
    if (payload.kind === 'responsibility_created' || payload.event === 'responsibility_created') {
      window.dispatchEvent(new CustomEvent(TEAM_CHANGED_EVENT, { detail: payload }))
    }
  }
}

function open() {
  if (source || typeof window === 'undefined' || typeof EventSource === 'undefined') return
  const es = new EventSource(NOTIFICATIONS_EVENTS_URL)

  const handleNamed = (eventName: string) => (ev: MessageEvent) => {
    const payload = parseNotificationPayload(typeof ev.data === 'string' ? ev.data : '{}', eventName)
    dispatchNotification(
      payload ?? {
        event: eventName,
        kind: eventName === 'responsibility_created' ? 'responsibility_created' : 'decision',
        item_id: null,
        chat_id: null,
        summary: null,
        created_at: null,
      },
    )
  }

  es.addEventListener('needs_you_changed', handleNamed('needs_you_changed'))
  es.addEventListener('responsibility_created', handleNamed('responsibility_created'))

  // After a dropped connection the browser reconnects and the server sends `ready` again;
  // notify listeners once on reconnect so missed items are fetched, without triggering a mount loop.
  let opened = false
  es.addEventListener('ready', () => {
    if (opened) dispatchNotification(null)
    opened = true
  })
  source = es
}

/** Subscribe to Needs-you / responsibility notifications. Closes the shared SSE when nobody listens. */
export function subscribeNotificationsEvents(listener: Listener): () => void {
  listeners.add(listener)
  open()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && source) {
      source.close()
      source = null
    }
  }
}

/** Test helper. */
export function notificationsEventsConnectionCount(): number {
  return source ? 1 : 0
}
