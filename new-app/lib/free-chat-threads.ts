export type StoredFreeChatActivity = {
  id: string
  kind: 'thinking' | 'search' | 'fetch' | 'writing'
  label: string
  detail?: string
  done: boolean
}

export type StoredChatAttachmentBadge = {
  name: string
  kind: 'image' | 'video' | 'audio' | 'file'
  sizeLabel?: string
}

export type StoredFreeChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  attachments?: StoredChatAttachmentBadge[]
  /** True while the assistant reply was still streaming when last autosaved (reload recovery). */
  answerPending?: boolean
  activities?: StoredFreeChatActivity[]
  sources?: Array<{
    id?: number
    title: string
    url: string
    domain?: string
    snippet?: string
    quote?: string
    excerpt?: string
    highlight?: string
    fragmentUrl?: string
    verified?: boolean
    claims?: Record<string, import('@/lib/source-evidence').ClaimEvidence>
    sourceType?: 'web' | 'youtube_transcript'
    videoId?: string
    channel?: string
    timestampSec?: number
    timestampLabel?: string
    thumbnailUrl?: string
  }>
  /** Deterministic per-citation evidence keyed by citationId (SSE top-level citations). */
  citations?: import('@/lib/citation-binding').CitationMap
  images?: Array<{ url: string; title?: string; sourceUrl?: string }>
  videos?: Array<{ title: string; url: string; thumbnailUrl: string; domain: string; channel?: string; duration?: string }>
  widget?: import('@/lib/free-chat-types').FreeChatWidget | null
  followUps?: string[]
  elapsedMs?: number
  searchCount?: number
  feedback?: 'up' | 'down'
  /** Saved regeneration drafts for 1/N version navigation (UX-009). */
  versions?: StoredFreeChatMessage[]
  activeVersion?: number
  generatedImage?: { id?: string; creationId?: string; dataUrl?: string; url?: string; prompt?: string; transparent?: boolean; width?: number; height?: number }
}

export type FreeChatThread = {
  id: string
  title: string
  updatedAt: string
  /** When set, autosave must not replace the title from the first user message. */
  titleCustom?: boolean
  pinned?: boolean
  messages: StoredFreeChatMessage[]
  /** Server harness chat id (from SSE `meta.chatId`) so this thread keeps its own model memory. */
  serverChatId?: string
}

const STORAGE_KEY = 'transovo_free_chat_threads_v1'
const ACTIVE_KEY = 'transovo_free_chat_active_v1'
export const FREE_CHAT_THREADS_EVENT = 'transovo:free-chat-threads'
export const FREE_CHAT_SELECT_EVENT = 'transovo:free-chat-select'
export const FREE_CHAT_NEW_EVENT = 'transovo:free-chat-new'
export const FREE_CHAT_DELETE_EVENT = 'transovo:free-chat-delete'
export const FREE_CHAT_OPEN_SEARCH_EVENT = 'transovo:free-chat-open-search'
export const FREE_CHAT_PRO_MODAL_EVENT = 'transovo:free-chat-pro-modal'
const MAX_THREADS = 40

function emitThreadsChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FREE_CHAT_THREADS_EVENT))
  }
}

function stripLargeImages(m: StoredFreeChatMessage): StoredFreeChatMessage {
  return {
    ...m,
    generatedImage: m.generatedImage ? { ...m.generatedImage, dataUrl: undefined } : undefined,
    versions: m.versions ? m.versions.map((v) => ({ ...v, generatedImage: v.generatedImage ? { ...v.generatedImage, dataUrl: undefined } : undefined, versions: undefined })) : undefined,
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
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
        return (b.updatedAt || '').localeCompare(a.updatedAt || '')
      })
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
    const stored = listFreeChatThreads()
    const prev = stored.find((t) => t.id === thread.id)
    // Strip large inline base64 images before persisting to localStorage so quota never overflows
    const compact: FreeChatThread = {
      ...thread,
      pinned: thread.pinned ?? prev?.pinned,
      titleCustom: thread.titleCustom ?? prev?.titleCustom,
      title:
        prev?.titleCustom && prev.title
          ? prev.title
          : prev?.title && prev.title !== 'New chat' && thread.title === 'New chat'
            ? prev.title
            : thread.title,
      messages: thread.messages.slice(-40).map(stripLargeImages),
    }
    // Callers that only update messages must not wipe a previously captured server chat id.
    if (!compact.serverChatId && prev?.serverChatId) {
      compact.serverChatId = prev.serverChatId
    }
    const existing = stored.filter((t) => t.id !== compact.id)
    const next = [compact, ...existing].slice(0, MAX_THREADS)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    window.localStorage.setItem(ACTIVE_KEY, compact.id)
    emitThreadsChanged()
  } catch {
    /* ignore storage quota errors */
  }
}

export function renameFreeChatThread(id: string, title: string): void {
  if (typeof window === 'undefined') return
  const trimmed = title.trim().slice(0, 120)
  if (!trimmed) return
  try {
    const next = listFreeChatThreads().map((t) => (t.id === id ? { ...t, title: trimmed, titleCustom: true } : t))
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    emitThreadsChanged()
  } catch {
    /* ignore */
  }
}

export function setFreeChatThreadPinned(id: string, pinned: boolean): void {
  if (typeof window === 'undefined') return
  try {
    const next = listFreeChatThreads().map((t) => (t.id === id ? { ...t, pinned } : t))
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    emitThreadsChanged()
  } catch {
    /* ignore */
  }
}

export function restoreFreeChatThread(thread: FreeChatThread): void {
  if (typeof window === 'undefined') return
  try {
    const existing = listFreeChatThreads().filter((t) => t.id !== thread.id)
    const next = [thread, ...existing].slice(0, MAX_THREADS)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    emitThreadsChanged()
  } catch {
    /* ignore */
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
    window.dispatchEvent(new CustomEvent(FREE_CHAT_DELETE_EVENT, { detail: { id } }))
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

/** How many saved threads reference the same server harness chat id (legacy cookie id collisions). */
export function countThreadsWithServerChatId(serverChatId: string | undefined): number {
  if (!serverChatId) return 0
  return listFreeChatThreads().filter((t) => t.serverChatId === serverChatId).length
}

/** Persist the server chat id for one stored thread without touching its messages or ordering. */
export function setFreeChatThreadServerChatId(id: string, serverChatId: string | undefined): void {
  if (typeof window === 'undefined') return
  try {
    const threads = listFreeChatThreads()
    const idx = threads.findIndex((t) => t.id === id)
    if (idx === -1 || threads[idx].serverChatId === serverChatId) return
    const next = threads.map((t, i) => {
      if (i !== idx) return t
      const copy: FreeChatThread = { ...t }
      if (serverChatId) copy.serverChatId = serverChatId
      else delete copy.serverChatId
      return copy
    })
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* ignore storage quota errors */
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

export function requestOpenFreeChatSearch(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FREE_CHAT_OPEN_SEARCH_EVENT))
  }
}

export function requestOpenProModal(mode: 'agent' | 'builder'): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FREE_CHAT_PRO_MODAL_EVENT, { detail: { mode } }))
  }
}
