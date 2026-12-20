import type { CSSProperties } from 'react'
import type { AspectRatioId } from '@/lib/image-styles'

export const CHECKERBOARD_STYLE: CSSProperties = {
  backgroundColor: '#f8fafc',
  backgroundImage:
    'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
  backgroundSize: '18px 18px',
  backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0px',
}

export const ASPECT_RATIO_CSS: Record<AspectRatioId, string> = {
  '1:1': '1 / 1',
  '16:9': '16 / 9',
  '9:16': '9 / 16',
  '3:4': '3 / 4',
  '4:3': '4 / 3',
}

export type ExploreFilter = 'all' | 'loras' | 'logos' | 'photo' | 'illustration'

export const EXPLORE_FILTERS: { id: ExploreFilter; label: string }[] = [
  { id: 'all', label: 'All Showcase' },
  { id: 'loras', label: 'Signature Styles' },
  { id: 'logos', label: 'Logos & PNG' },
  { id: 'photo', label: 'Photo & Cinema' },
  { id: 'illustration', label: 'Illustration & 3D' },
]

export interface LightboxItem {
  id: string
  imageUrl: string
  prompt: string
  styleId: string | null
  styleLabel: string
  lora?: string | null
  width: number
  height: number
  aspectRatio: AspectRatioId
  transparent?: boolean
  seed?: number
  elapsedMs?: number
  isCreation?: boolean
  isEdit?: boolean
  title?: string
}

export interface PendingGenerationJob {
  count: 1 | 4 | 8
  aspectRatio: AspectRatioId
  prompt: string
  styleName: string | null
}

export function inferAspectRatio(width?: number, height?: number): AspectRatioId {
  if (!width || !height) return '1:1'
  const r = width / height
  if (r > 1.55) return '16:9'
  if (r > 1.15) return '4:3'
  if (r < 0.65) return '9:16'
  if (r < 0.85) return '3:4'
  return '1:1'
}

export function triggerDownload(url: string, filename: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

export async function copyImageToClipboard(imageUrl: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
    return false
  }
  try {
    const res = await fetch(imageUrl)
    const blob = await res.blob()
    if (blob.type === 'image/png') {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      return true
    }
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    ctx.drawImage(bitmap, 0, 0)
    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!pngBlob) return false
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
    return true
  } catch {
    return false
  }
}
