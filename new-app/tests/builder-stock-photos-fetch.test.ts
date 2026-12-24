import { afterEach, describe, expect, it, vi } from 'vitest'

const { launcherRawMock } = vi.hoisted(() => ({ launcherRawMock: vi.fn() }))

vi.mock('@/lib/server/agent-lab-harness', () => ({
  launcherRaw: launcherRawMock,
}))

import { fetchBuilderStockPhotos } from '@/lib/server/builder-stock-photos'

describe('fetchBuilderStockPhotos launcher shape', () => {
  afterEach(() => {
    launcherRawMock.mockReset()
  })

  it('normalizes launcher results[] (coffee search) into photos', async () => {
    launcherRawMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              id: 'ov-coffee-1',
              title: 'Coffee cup',
              url: 'https://cdn.example/coffee.jpg',
              thumbnail_url: 'https://cdn.example/coffee-thumb.jpg',
              creator_name: 'Alex',
              provider: 'Openverse',
            },
          ],
        }),
        { status: 200 },
      ),
    )
    const photos = await fetchBuilderStockPhotos('coffee')
    expect(launcherRawMock).toHaveBeenCalledWith('GET', expect.stringContaining('q=coffee'), undefined, 12_000)
    expect(photos).toHaveLength(1)
    expect(photos[0]?.title).toBe('Coffee cup')
    expect(photos[0]?.thumbnail).toContain('thumb')
  })
})