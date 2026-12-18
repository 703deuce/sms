export type StoredFreeChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  sources?: Array<{ id?: number; title: string; url: string; domain?: string; snippet?: string; quote?: string }>
  images?: Array<{ url: string; title?: string; sourceUrl?: string }>
  videos?: Array<{ title: string; url: string; thumbnailUrl: string; domain: string; channel?: string; duration?: string }>
  widget?: import('@/lib/free-chat-types').FreeChatWidget | null
  followUps?: string[]
  elapsedMs?: number
  searchCount?: number
  generatedImage?: { dataUrl?: string; url?: string; prompt?: string; transparent?: boolean; width?: number; height?: number }
}

export type FreeChatThread = {
  id: string
  title: string
  updatedAt: string
  messages: StoredFreeChatMessage[]
}

const STORAGE_KEY = 'transovo_free_chat_threads_v1'
const ACTIVE_KEY = 'transovo_free_chat_active_v1'
export const FREE_CHAT_THREADS_EVENT = 'transovo:free-chat-threads'
export const FREE_CHAT_SELECT_EVENT = 'transovo:free-chat-select'
export const FREE_CHAT_NEW_EVENT = 'transovo:free-chat-new'
const MAX_THREADS = 40

function emitThreadsChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FREE_CHAT_THREADS_EVENT))
  }
}

export function listFreeChatThreads(): FreeChatThread[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((t): t is FreeChatThread => Boolean(t && typeof t.id === 'string' && Array.isArray(t.messages)))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
  } catch {
    return []
  }
}

export function getFreeChatThread(id: string): FreeChatThread | null {
  return listFreeChatThreads().find((t) => t.id === id) ?? null
}

export function saveFreeChatThread(thread: FreeChatThread): void {
  if (typeof window === 'undefined') return
  try {
    // Strip large inline base64 images before persisting to localStorage so quota never overflows
    const compact: FreeChatThread = {
      ...thread,
      messages: thread.messages.slice(-40).map((m) => ({
        ...m,
        generatedImage: m.generatedImage ? { ...m.generatedImage, dataUrl: undefined } : undefined,
      })),
    }
    const existing = listFreeChatThreads().filter((t) => t.id !== compact.id)
    const next = [compact, ...existing].slice(0, MAX_THREADS)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    window.localStorage.setItem(ACTIVE_KEY, compact.id)
    emitThreadsChanged()
  } catch {
    /* ignore storage quota errors */
  }
}

export function deleteFreeChatThread(id: string): void {
  if (typeof window === 'undefined') return
  try {
    const next = listFreeChatThreads().filter((t) => t.id !== id)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    if (window.localStorage.getItem(ACTIVE_KEY) === id) {
      window.localStorage.removeItem(ACTIVE_KEY)
    }
    emitThreadsChanged()
  } catch {
    /* ignore */
  }
}

export function getActiveFreeChatThreadId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(ACTIVE_KEY)
  } catch {
    return null
  }
}

export function setActiveFreeChatThreadId(id: string | null): void {
  if (typeof window === 'undefined') return
  try {
    if (id) window.localStorage.setItem(ACTIVE_KEY, id)
    else window.localStorage.removeItem(ACTIVE_KEY)
    emitThreadsChanged()
  } catch {
    /* ignore */
  }
}

export function requestSelectFreeChatThread(id: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FREE_CHAT_SELECT_EVENT, { detail: { id } }))
  }
}

export function requestNewFreeChatThread(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FREE_CHAT_NEW_EVENT))
  }
}
