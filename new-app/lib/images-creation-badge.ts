import { getStyleById } from '@/lib/image-styles'
import type { StoredCreation } from '@/lib/image-gallery-db'

/** Visible badge on My Creations masonry cards (must stay in sync with masonry-cards.tsx). */
export function creationCardBadgeLabel(item: Pick<StoredCreation, 'isEdit' | 'styleId'>): string {
  const style = getStyleById(item.styleId)
  return item.isEdit ? 'Edited' : style?.name ?? 'Studio'
}

export function creationMatchesCreationsQuery(
  item: Pick<StoredCreation, 'prompt' | 'styleId' | 'styleLabel' | 'isEdit' | 'transparent'>,
  query: string,
): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const badge = creationCardBadgeLabel(item).toLowerCase()
  const styleName = getStyleById(item.styleId)?.name.toLowerCase() ?? ''
  const styleLabel = item.styleLabel?.toLowerCase() ?? ''
  return (
    item.prompt.toLowerCase().includes(q) ||
    badge.includes(q) ||
    styleName.includes(q) ||
    styleLabel.includes(q)
  )
}