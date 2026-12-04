import { describe, expect, it, beforeAll } from 'vitest'
import { harnessItems, mediaKind } from '@/lib/server/agent-lab-harness'
import { pathFromToken } from '@/lib/server/agent-lab-files'

const ID = '8a376282-1111-4222-8333-444455556666'

describe('deliverables/presented -> a files item (no reply-text scanning)', () => {
  beforeAll(() => {
    process.env.AGENT_LAB_TOKEN = 'test-token-for-file-links'
  })
  it('turns the agent\'s present call into cards with opaque links', () => {
    const items = harnessItems(
      [{ type: 'deliverables/presented', seq: 5, time: 1796400000000, data: { turn: 1, callId: 'c1', files: [
        { path: `/opt/agent/workspace/jobs/${ID}/out/preview/clip.mp4`, description: '5 second preview' },
        { path: `/opt/agent/workspace/jobs/${ID}/out/still.png` },
        { path: `/opt/agent/workspace/jobs/${ID}/out/notes.md`, description: 'Notes' },
      ] } }],
    )
    expect(items).toHaveLength(1)
    const it0 = items[0] as any
    expect(it0.type).toBe('files')
    expect(it0.files.map((f: any) => f.kind)).toEqual(['video', 'image', 'other'])
    expect(it0.files[0].description).toBe('5 second preview')
    // links carry no folder or chat id, and open the same file
    for (const f of it0.files) expect(f.url).not.toContain(ID)
    const tok = new URL(it0.files[0].url, 'http://x').searchParams.get('f')
    expect(pathFromToken(tok)).toBe(`/workspace/jobs/${ID}/out/preview/clip.mp4`)
    expect(it0.files[0].downloadUrl).toContain('download=1')
  })
  it('ignores a presented file that is outside any job folder', () => {
    expect(harnessItems([{ type: 'deliverables/presented', seq: 6, time: 1796400000000, data: { files: [{ path: '/etc/passwd' }] } }])).toHaveLength(0)
  })
  it('names a kind from the extension only', () => {
    expect(mediaKind('A.MP4')).toBe('video')
    expect(mediaKind('x.webp')).toBe('image')
    expect(mediaKind('x.wav')).toBe('audio')
    expect(mediaKind('x.srt')).toBe('other')
    expect(mediaKind('noext')).toBe('other')
  })
})
