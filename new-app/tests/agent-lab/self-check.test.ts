import { describe, expect, it } from 'vitest'
import { latestShots, shotCaption } from '@/components/agent-lab/builder/self-check'

describe('self-check shots (item 12)', () => {
  it('captions from the file name', () => {
    expect(shotCaption('03-phone-menu-open.png')).toBe('Phone menu open')
    expect(shotCaption('home_desktop.jpg')).toBe('Home desktop')
    expect(shotCaption('01.png')).toBe('Screenshot')
  })
  it('keeps only the latest check, in the order taken', () => {
    const shots = [
      { path: 'p', name: '10-footer.png', at: 200, bytes: 1 },
      { path: 'p', name: '02-menu.png', at: 201, bytes: 1 },
      { path: 'p', name: '01-old.png', at: 50, bytes: 1 },
    ]
    expect(latestShots(shots, 100_000).map((s) => s.name)).toEqual(['02-menu.png', '10-footer.png'])
  })
})
