export interface StoredCreation {
  id: string
  dataUrl: string
  width: number
  height: number
  transparent: boolean
  seed: number
  styleId: string | null
  lora?: string | null
  prompt: string
  elapsedMs: number
  createdAt: string
  isEdit: boolean
  referenceImageUrl?: string | null
}

const DB_PREFIX = 'transovo-images-studio-v2-'
const STORE_NAME = 'creations'
const FALLBACK_PREFIX = 'transovo-images-creations-fallback-v2-'
const HANDOFF_KEY = 'transovo-images-handoff'
const MAX_ITEMS = 60

export interface StudioHandoffPayload {
  prompt: string
  imageUrl?: string
  transparent?: boolean
  styleId?: string | null
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
}

/**
 * Derive a download filename whose extension matches the actual image MIME type
 * or URL extension (e.g. Ming PNG data URLs always download as .png; static
 * .webp showcase assets stay .webp).
 */
export function getImageDownloadFilename(id: string, imageUrl: string): string {
  if (imageUrl.startsWith('data:')) {
    const semi = imageUrl.indexOf(';')
    const comma = imageUrl.indexOf(',')
    const end = semi !== -1 && (comma === -1 || semi < comma) ? semi : comma
    const mime = (end !== -1 ? imageUrl.slice(5, end) : '').trim().toLowerCase()
    const ext = MIME_TO_EXT[mime] ?? 'png'
    return `transovo-${id}.${ext}`
  }

  const cleanUrl = imageUrl.split(/[?#]/)[0] ?? ''
  const match = cleanUrl.match(/\.([a-zA-Z0-9]+)$/)
  const rawExt = match?.[1]?.toLowerCase()
  const ext =
    rawExt === 'jpeg'
      ? 'jpg'
      : rawExt && ['png', 'webp', 'jpg', 'gif', 'svg'].includes(rawExt)
        ? rawExt
        : 'png'
  return `transovo-${id}.${ext}`
}

function sanitizeScope(userScope?: string | null): string {
  const raw = (userScope ?? 'guest').trim()
  const safe = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
  return safe || 'guest'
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

function openDb(userScope?: string | null): Promise<IDBDatabase> {
  const dbName = `${DB_PREFIX}${sanitizeScope(userScope)}`
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'))
      return
    }
    const req = indexedDB.open(dbName, 1)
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

export async function loadCreations(userScope?: string | null): Promise<StoredCreation[]> {
  const scope = sanitizeScope(userScope)
  try {
    const db = await openDb(scope)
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
      const raw = localStorage.getItem(`${FALLBACK_PREFIX}${scope}`)
      return raw ? (JSON.parse(raw) as StoredCreation[]) : []
    } catch {
      return []
    }
  }
}

export async function loadCreationsByIds(
  ids: string[],
  userScope?: string | null,
): Promise<Map<string, StoredCreation>> {
  const wanted = new Set(ids.filter(Boolean))
  const result = new Map<string, StoredCreation>()
  if (wanted.size === 0) return result
  const all = await loadCreations(userScope)
  for (const item of all) {
    if (wanted.has(item.id)) {
      result.set(item.id, item)
    }
  }
  return result
}

export async function saveCreation(
  item: StoredCreation,
  userScope?: string | null,
): Promise<StoredCreation[]> {
  return saveCreations([item], userScope)
}

export async function saveCreations(
  newItems: StoredCreation[],
  userScope?: string | null,
): Promise<StoredCreation[]> {
  const scope = sanitizeScope(userScope)
  if (newItems.length === 0) return loadCreations(scope)
  try {
    const db = await openDb(scope)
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
      const existing = await loadCreations(scope)
      const merged = [...newItems, ...existing].slice(0, 12)
      localStorage.setItem(`${FALLBACK_PREFIX}${scope}`, JSON.stringify(merged))
      return merged
    } catch {
      return newItems
    }
  }
}

export async function deleteCreation(
  id: string,
  userScope?: string | null,
): Promise<StoredCreation[]> {
  const scope = sanitizeScope(userScope)
  try {
    const db = await openDb(scope)
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
    db.close()
  } catch {
    try {
      const raw = localStorage.getItem(`${FALLBACK_PREFIX}${scope}`)
      if (raw) {
        const list = (JSON.parse(raw) as StoredCreation[]).filter((x) => x.id !== id)
        localStorage.setItem(`${FALLBACK_PREFIX}${scope}`, JSON.stringify(list))
      }
    } catch {
      /* ignore */
    }
  }
  return loadCreations(scope)
}


export async function clearCreations(userScope?: string | null): Promise<void> {
  const scope = sanitizeScope(userScope)
  try {
    const db = await openDb(scope)
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
    db.close()
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem(`${FALLBACK_PREFIX}${scope}`)
  } catch {
    /* ignore */
  }
}
