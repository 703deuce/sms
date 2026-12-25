/**
 * One shared EventSource for the agent-list push stream (/api/agent-lab/gb14/agents/events, proxied from the runner's
 * GET /gb14/agents/events). Every useAgents() mount subscribes here, so a page with several agent lists still holds
 * exactly ONE SSE connection. The server pushes `agents_changed` whenever an agent is created, updated, archived, or
 * the default / responsibility owner / message changes; subscribers then reload the list. No timers, no polling.
 */

export const AGENTS_EVENTS_URL = '/api/agent-lab/gb14/agents/events'

type Listener = () => void

let source: EventSource | null = null
const listeners = new Set<Listener>()

function notify() {
  for (const l of [...listeners]) {
    try {
      l()
    } catch {
      /* one subscriber failing must not stop the others */
    }
  }
}

function open() {
  if (source || typeof window === 'undefined' || typeof EventSource === 'undefined') return
  const es = new EventSource(AGENTS_EVENTS_URL)
  es.addEventListener('agents_changed', notify)
  // After a dropped connection the browser reconnects and the server sends `ready` again; reload once so changes
  // made while the stream was down are not missed.
  let opened = false
  es.addEventListener('ready', () => {
    if (opened) notify()
    opened = true
  })
  source = es
}

/** Subscribe to agent-list changes. Returns an unsubscribe function; the connection closes when nobody listens. */
export function subscribeAgentsEvents(listener: Listener): () => void {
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
export function agentsEventsConnectionCount(): number {
  return source ? 1 : 0
}
