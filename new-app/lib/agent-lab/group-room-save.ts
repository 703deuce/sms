import type { AgentGroupRoom } from '@/components/agent-lab/agent-group-chat-dialog'

export const groupCreations = new Map<string, Promise<void>>()

export function saveGroupRoom(room: AgentGroupRoom): Promise<void> {
  const promise = (async () => {
    const res = await fetch('/api/agent-lab/gb14/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: room.id, name: room.name, member_ids: room.agentIds }),
    })
    if (!res.ok) throw new Error('Group save failed')
    const data = (await res.json()) as { room?: { id?: string } }
    if (data.room?.id && data.room.id !== room.id) throw new Error('Group save failed')
    rememberSyncedGroups([room.id])
  })()
  groupCreations.set(room.id, promise)
  void promise.then(
    () => { if (groupCreations.get(room.id) === promise) groupCreations.delete(room.id) },
    () => { if (groupCreations.get(room.id) === promise) groupCreations.delete(room.id) },
  )
  return promise
}


const SYNCED_KEY = 'transovo:agent-group-rooms-synced'

export function syncedGroupIds(): Set<string> {
  try {
    const value = JSON.parse(window.localStorage.getItem(SYNCED_KEY) || '[]')
    return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

export function rememberSyncedGroups(ids: string[]) {
  try {
    const known = syncedGroupIds()
    for (const id of ids) known.add(id)
    window.localStorage.setItem(SYNCED_KEY, JSON.stringify([...known]))
  } catch { /* storage unavailable */ }
}
