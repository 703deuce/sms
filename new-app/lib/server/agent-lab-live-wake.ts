import 'server-only'
import { EventEmitter } from 'node:events'

/** Tells an idle live stream that its chat received a message, so it can attach to the chat's feed. */
const g = globalThis as typeof globalThis & { __agentLabLiveWake?: { bus: EventEmitter; recent: Map<string, number> } }
const state = (g.__agentLabLiveWake ??= { bus: new EventEmitter(), recent: new Map() })
state.bus.setMaxListeners(0)

export function wakeChatLive(id: string) {
  const now = Date.now()
  state.recent.delete(id)
  state.recent.set(id, now)
  if (state.recent.size > 500) {
    const first = state.recent.keys().next().value
    if (first !== undefined) state.recent.delete(first)
  }
  state.bus.emit(id)
}

export function chatRecentlyPrompted(id: string): boolean {
  const at = state.recent.get(id)
  return at !== undefined && Date.now() - at < 180_000
}

export function onChatPrompt(id: string, fn: () => void): () => void {
  state.bus.on(id, fn)
  return () => { state.bus.off(id, fn) }
}
