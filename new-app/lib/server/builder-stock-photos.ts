import { launcherRaw } from '@/lib/server/agent-lab-harness'

export type StockPhotoResult = {
  id: string
  title: string
  url: string
  thumbnail: string
  creator: string
  source: string
}

const LAUNCHER_PATHS = ['/builder/stock-photos', '/builder/media-search'] as const

function slugAuthor(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

function coercePhoto(row: Record<string, unknown>, index: number): StockPhotoResult | null {
  const url = typeof row.url === 'string' ? row.url.trim() : typeof row.image_url === 'string' ? row.image_url.trim() : ''
  if (!url) return null
  const thumb =
    typeof row.thumbnail === 'string'
      ? row.thumbnail.trim()
      : typeof row.thumbnail_url === 'string'
        ? row.thumbnail_url.trim()
        : url
  const title =
    (typeof row.title === 'string' && row.title.trim()) ||
    (typeof row.name === 'string' && row.name.trim()) ||
    'Stock photo'
  const id =
    (typeof row.id === 'string' && row.id.trim()) ||
    (typeof row.external_id === 'string' && row.external_id.trim()) ||
    `stock-${index}`
  const creator =
    (typeof row.creator === 'string' && row.creator.trim()) ||
    (typeof row.attribution === 'string' && row.attribution.trim()) ||
    (typeof row.creator_name === 'string' && row.creator_name.trim()) ||
    'Unknown'
  const source =
    (typeof row.source === 'string' && row.source.trim()) ||
    (typeof row.provider === 'string' && row.provider.trim()) ||
    'Openverse'
  return { id, title, url, thumbnail: thumb, creator, source }
}

export function normalizeStockPhotoPayload(body: unknown): StockPhotoResult[] {
  if (!body || typeof body !== 'object') return []
  const o = body as Record<string, unknown>
  const list =
    (Array.isArray(o.photos) && o.photos) ||
    (Array.isArray(o.results) && o.results) ||
    (Array.isArray(o.items) && o.items) ||
    (Array.isArray(o.images) && o.images) ||
    []
  const out: StockPhotoResult[] = []
  for (let i = 0; i < list.length; i++) {
    const row = list[i]
    if (!row || typeof row !== 'object') continue
    const photo = coercePhoto(row as Record<string, unknown>, i)
    if (photo) out.push(photo)
  }
  return out
}

export async function fetchBuilderStockPhotos(q: string, timeoutMs = 12_000): Promise<StockPhotoResult[]> {
  const qs = `?${new URLSearchParams({ q }).toString()}`
  for (let i = 0; i < LAUNCHER_PATHS.length; i++) {
    const base = LAUNCHER_PATHS[i]
    const up = await launcherRaw('GET', `${base}${qs}`, undefined, timeoutMs)
    if (up.status === 404 && i + 1 < LAUNCHER_PATHS.length) continue
    if (!up.ok) continue
    const text = await up.text()
    let parsed: unknown = null
    try {
      parsed = JSON.parse(text)
    } catch {
      if (i + 1 < LAUNCHER_PATHS.length) continue
      return []
    }
    const photos = normalizeStockPhotoPayload(parsed)
    if (photos.length > 0 || i === LAUNCHER_PATHS.length - 1) return photos
    const o = parsed as Record<string, unknown>
    if (Array.isArray(o.photos) || Array.isArray(o.results)) return photos
  }
  return []
}
