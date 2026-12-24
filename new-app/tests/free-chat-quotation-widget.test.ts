import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveInstantWidget } from '@/lib/server/free-chat-widgets'

describe('quotation instant widget', () => {
  const fetchMock = vi.fn()

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  it('returns a quotation card for "give me a quote" (not a market blockquote path)', async () => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify([{ q: 'Success is not final.', a: 'Winston Churchill' }]), { status: 200 }),
    )
    process.env.MUSE_EMBER_API_KEY = ''
    const w = await resolveInstantWidget('give me an inspirational quote')
    expect(w?.kind).toBe('quotation')
    if (w?.kind === 'quotation') {
      expect(w.text).toContain('Success')
      expect(w.author).toContain('Churchill')
    }
  })
})