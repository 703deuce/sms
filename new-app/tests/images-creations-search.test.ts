import { describe, expect, it } from 'vitest'
import { creationCardBadgeLabel, creationMatchesCreationsQuery } from '@/lib/images-creation-badge'

describe('My Creations search badge parity', () => {
  const studioOnly = {
    prompt: 'a lighthouse at dusk',
    styleId: 'unknown-style-id',
    styleLabel: 'Studio Creation',
    isEdit: false,
    transparent: false,
  }

  const edited = {
    prompt: 'remove background',
    styleId: 'missing-style',
    styleLabel: 'Edited Image',
    isEdit: true,
    transparent: false,
  }

  it('shows Studio on the card when there is no style name', () => {
    expect(creationCardBadgeLabel(studioOnly)).toBe('Studio')
  })

  it('matches Studio from the visible badge, not only styleLabel', () => {
    expect(creationMatchesCreationsQuery(studioOnly, 'Studio')).toBe(true)
    expect(creationMatchesCreationsQuery(studioOnly, 'studio')).toBe(true)
  })

  it('matches Edited from the visible badge', () => {
    expect(creationCardBadgeLabel(edited)).toBe('Edited')
    expect(creationMatchesCreationsQuery(edited, 'Edited')).toBe(true)
    expect(creationMatchesCreationsQuery(edited, 'edited')).toBe(true)
  })

  it('does not match unrelated queries', () => {
    expect(creationMatchesCreationsQuery(studioOnly, 'Edited')).toBe(false)
  })
})