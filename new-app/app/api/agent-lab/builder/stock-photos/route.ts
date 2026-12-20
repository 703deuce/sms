import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

export type StockPhotoResult = {
  id: string
  title: string
  url: string
  thumbnail: string
  creator: string
  source: string
}

async function searchOpenverse(query: string): Promise<StockPhotoResult[]> {
  const endpoint = new URL('https://api.openverse.org/v1/images/')
  endpoint.searchParams.set('q', query)
  endpoint.searchParams.set('page_size', '12')
  endpoint.searchParams.set('license_type', 'commercial')
  const res = await fetch(endpoint.toString(), {
    headers: { Accept: 'application/json', 'User-Agent': 'TransovoBuilder/1.0' },
    signal: AbortSignal.timeout(7_000),
    cache: 'no-store',
  })
  if (!res.ok) return []
  const data = (await res.json().catch(() => null)) as {
    results?: Array<{ id?: string; title?: string; url?: string; thumbnail?: string; creator?: string; source?: string }>
  } | null
  return (data?.results ?? [])
    .filter((r) => typeof r.url === 'string' && r.url.startsWith('https://'))
    .slice(0, 12)
    .map((r, i) => ({
      id: r.id || `ov-${i}`,
      title: (r.title || query).slice(0, 80),
      url: r.url!,
      thumbnail: r.thumbnail && r.thumbnail.startsWith('https://') ? r.thumbnail : r.url!,
      creator: r.creator || 'Openverse contributor',
      source: r.source || 'Openverse',
    }))
}

async function searchWikimedia(query: string): Promise<StockPhotoResult[]> {
  const endpoint = new URL('https://commons.wikimedia.org/w/api.php')
  endpoint.searchParams.set('action', 'query')
  endpoint.searchParams.set('generator', 'search')
  endpoint.searchParams.set('gsrsearch', `filetype:bitmap ${query}`)
  endpoint.searchParams.set('gsrnamespace', '6')
  endpoint.searchParams.set('gsrlimit', '12')
  endpoint.searchParams.set('prop', 'imageinfo')
  endpoint.searchParams.set('iiprop', 'url|mime')
  endpoint.searchParams.set('iiurlwidth', '480')
  endpoint.searchParams.set('format', 'json')
  const res = await fetch(endpoint.toString(), {
    headers: { Accept: 'application/json', 'User-Agent': 'TransovoBuilder/1.0' },
    signal: AbortSignal.timeout(7_000),
    cache: 'no-store',
  })
  if (!res.ok) return []
  const data = (await res.json().catch(() => null)) as {
    query?: { pages?: Record<string, { pageid?: number; title?: string; imageinfo?: Array<{ url?: string; thumburl?: string; mime?: string }> }> }
  } | null
  const pages = Object.values(data?.query?.pages ?? {})
  return pages
    .flatMap((p) => {
      const info = p.imageinfo?.[0]
      if (!info?.url || !info.url.startsWith('https://')) return []
      if (info.mime && !info.mime.startsWith('image/')) return []
      return [
        {
          id: String(p.pageid ?? info.url),
          title: (p.title ?? query).replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '').slice(0, 80),
          url: info.url,
          thumbnail: info.thumburl && info.thumburl.startsWith('https://') ? info.thumburl : info.url,
          creator: 'Wikimedia Commons',
          source: 'Wikimedia Commons',
        },
      ]
    })
    .slice(0, 12)
}

/** Live stock photo search for the Builder Design Inspector (authenticated, zero hardcoded URLs). */
export async function GET(req: Request) {
  try {
    const auth = await requireBuilderAccess(req)
    if (!auth.ok) return auth.response
    const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 100)
    if (!q) {
      return Response.json({ photos: [] }, { headers: { 'Cache-Control': 'no-store' } })
    }
    let photos = await searchOpenverse(q).catch(() => [])
    if (photos.length === 0) {
      photos = await searchWikimedia(q).catch(() => [])
    }
    return Response.json({ photos }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
