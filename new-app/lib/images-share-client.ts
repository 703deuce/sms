/** Shrink large IndexedDB data URLs before POST /api/images/share (upload + decode dominate first share). */
const SHARE_DATA_URL_MAX_CHARS = 520_000
const SHARE_MAX_EDGE_PX = 1280

export async function shrinkDataUrlForShare(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:') || dataUrl.length <= SHARE_DATA_URL_MAX_CHARS) {
    return dataUrl
  }
  if (typeof document === 'undefined') return dataUrl

  const img = new Image()
  img.decoding = 'async'
  const loaded = new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('image_load_failed'))
  })
  img.src = dataUrl
  await loaded

  const longest = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height, 1)
  const scale = Math.min(1, SHARE_MAX_EDGE_PX / longest)
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale))
  const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return dataUrl
  ctx.drawImage(img, 0, 0, w, h)

  const webp = canvas.toDataURL('image/webp', 0.88)
  return webp.length < dataUrl.length ? webp : dataUrl
}