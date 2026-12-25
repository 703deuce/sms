import { describe, expect, it } from 'vitest'
import { normalizeStockPhotoPayload } from '@/lib/server/builder-stock-photos'

describe('normalizeStockPhotoPayload', () => {
  it('maps launcher results[] into photos[] shape', () => {
    const photos = normalizeStockPhotoPayload({
      results: [
        {
          id: 'abc',
          title: 'Cafe',
          url: 'https://example.com/a.jpg',
          thumbnail_url: 'https://example.com/t.jpg',
          creator_name: 'Jane',
          provider: 'Openverse',
        },
      ],
    })
    expect(photos).toHaveLength(1)
    expect(photos[0]).toMatchObject({
      id: 'abc',
      title: 'Cafe',
      url: 'https://example.com/a.jpg',
      thumbnail: 'https://example.com/t.jpg',
      creator: 'Jane',
      source: 'Openverse',
    })
  })
})