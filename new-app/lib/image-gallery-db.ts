export interface StoredCreation {
  id: string
  dataUrl: string
  width: number
  height: number
  transparent: boolean
  seed: number
  styleId: string | null
  prompt: string
  elapsedMs: number
  createdAt: string
  isEdit: boolean
  referenceImageUrl?: string | null
}

const DB_NAME = 'transovo-images-studio-v1'
const STORE_NAME = 'creations'
const FALLBACK_KEY = 'transovo-images-creations-fallback'
const HANDOFF_KEY = 'transovo-images-handoff'
const MAX_ITEMS = 60

export interface StudioHandoffPayload {
  prompt: string
  imageUrl?: string
  transparent?: boolean
  styleId?: string | null
}

export function saveStudioHandoff(payload: StudioHandoffPayload): void {
  try {
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(payload))
  } catch {
    /* ignore */
  }
}

export function consumeStudioHandoff(): StudioHandoffPayload | null {
  try {
    const raw = sessionStorage.getItem(HANDOFF_KEY)
    if (!raw) return null
    sessionStorage.removeItem(HANDOFF_KEY)
    return JSON.parse(raw) as StudioHandoffPayload
  } catch {
    return null
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'))
      return
    }
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Failed to open DB'))
  })
}

export async function loadCreations(): Promise<StoredCreation[]> {
  try {
    const db = await openDb()
    const items = await new Promise<StoredCreation[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const req = store.getAll()
      req.onsuccess = () => resolve((req.result as StoredCreation[]) ?? [])
      req.onerror = () => reject(req.error)
    })
    db.close()
    return items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  } catch {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY)
      return raw ? (JSON.parse(raw) as StoredCreation[]) : []
    } catch {
      return []
    }
  }
}

export async function saveCreations(newItems: StoredCreation[]): Promise<StoredCreation[]> {
  if (newItems.length === 0) return loadCreations()
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      for (const item of newItems) {
        store.put(item)
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })

    // Prune beyond MAX_ITEMS
    const all = await new Promise<StoredCreation[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).getAll()
      req.onsuccess = () => resolve((req.result as StoredCreation[]) ?? [])
      req.onerror = () => reject(req.error)
    })
    const sorted = all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    if (sorted.length > MAX_ITEMS) {
      const toDelete = sorted.slice(MAX_ITEMS)
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        for (const item of toDelete) store.delete(item.id)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
      })
    }
    db.close()
    return sorted.slice(0, MAX_ITEMS)
  } catch {
    try {
      const existing = await loadCreations()
      const merged = [...newItems, ...existing].slice(0, 12)
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(merged))
      return merged
    } catch {
      return newItems
    }
  }
}

export async function deleteCreation(id: string): Promise<StoredCreation[]> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
    db.close()
  } catch {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY)
      if (raw) {
        const list = (JSON.parse(raw) as StoredCreation[]).filter((x) => x.id !== id)
        localStorage.setItem(FALLBACK_KEY, JSON.stringify(list))
      }
    } catch {
      /* ignore */
    }
  }
  return loadCreations()
}
