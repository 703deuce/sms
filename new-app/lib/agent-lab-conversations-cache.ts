/**
 * Shared client loader for the Agent Lab chat list (GET /api/agent-lab/conversations?limit=5[&offset=][&q=]).
 *
 * Why (Build Verifier, Dec 25 2026): opening /app/agent-lab fired the same `?limit=5` request 6-10 times. The chat's
 * thread list and the app sidebar's recent threads each load it, the chat reloads it when the agent list arrives and
 * again when the open chat changes, and every reload whose length changed told the sidebar to reload again.
 *
 * - In-flight dedupe: concurrent callers of the same URL share one network request.
 * - Short TTL: a repeat of the same URL within LIST_TTL_MS reuses the last answer (mount burst only).
 * - Invalidation: a real change (chat created, turn finished, thread list changed, team changed) calls
 *   invalidateAgentLabConversations() first, so the next read is fresh. `{ fresh: true }` does the same for one read.
 * - Search (`?q=`) is never cached: each debounced keystroke is its own request and can be aborted by the caller.
 */

export type ConversationListResponse<T = unknown> = {
  conversations?: T[]
  total?: number
  hasMore?: boolean
  nextOffset?: number
}

export const LIST_TTL_MS = 4_000

type Entry = { at: number; gen: number; data: ConversationListResponse }

const cache = new Map<string, Entry>()
const inflight = new Map<string, { gen: number; promise: Promise<ConversationListResponse> }>()
let generation = 0

export function conversationsListUrl(opts: { limit?: number; offset?: number; q?: string } = {}): string {
  const params = new URLSearchParams()
  params.set('limit', String(opts.limit ?? 5))
  if (opts.offset && opts.offset > 0) params.set('offset', String(opts.offset))
  const q = (opts.q ?? '').trim()
  if (q) params.set('q', q)
  return `/api/agent-lab/conversations?${params.toString()}`
}

/** Forget every cached list answer; reads already in flight are not reused by later callers. */
export function invalidateAgentLabConversations(): void {
  generation++
  cache.clear()
}

async function request(url: string, signal?: AbortSignal): Promise<ConversationListResponse> {
  const res = await fetch(url, { cache: 'no-store', signal })
  const data = (await res.json().catch(() => ({}))) as ConversationListResponse & { error?: string }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data
}

export async function fetchAgentLabConversations<T = unknown>(
  url: string,
  opts: { fresh?: boolean; signal?: AbortSignal; reuse?: boolean } = {},
): Promise<ConversationListResponse<T>> {
  // Searches and abortable reads always go to the network.
  if (opts.signal || url.includes('q=')) return (await request(url, opts.signal)) as ConversationListResponse<T>
  if (opts.fresh) invalidateAgentLabConversations()
  const gen = generation
  const hit = cache.get(url)
  // Opening another view (the mobile menu) reuses the list until a real change invalidates it.
  if (hit && hit.gen === gen && (opts.reuse || Date.now() - hit.at < LIST_TTL_MS)) return hit.data as ConversationListResponse<T>
  const pending = inflight.get(url)
  if (pending && pending.gen === gen) return pending.promise as Promise<ConversationListResponse<T>>
  const promise = request(url)
    .then((data) => {
      if (gen === generation) cache.set(url, { at: Date.now(), gen, data })
      return data
    })
    .finally(() => {
      const cur = inflight.get(url)
      if (cur && cur.promise === promise) inflight.delete(url)
    })
  inflight.set(url, { gen, promise })
  return promise as Promise<ConversationListResponse<T>>
}

/** Test helper: reset module state. */
export function resetAgentLabConversationsCache(): void {
  generation = 0
  cache.clear()
  inflight.clear()
}

// Thread changes announced by the chat (rename, delete, agent switch) make the next passive read fresh.
if (typeof window !== 'undefined') {
  window.addEventListener('transovo:agent-threads-changed', () => invalidateAgentLabConversations())
}
