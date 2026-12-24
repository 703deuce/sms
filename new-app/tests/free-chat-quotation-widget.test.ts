import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveInstantWidget } from '@/lib/server/free-chat-widgets'

describe('quotation instant widget', () => {
  const fetchMock = vi.fn()

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
    delete process.env.MUSE_EMBER_API_KEY
  })

  it('uses Muse classify + Muse pick (no regex fallback) and rejects unrelated candidates', async () => {
    process.env.MUSE_EMBER_API_KEY = 'test-key'
    vi.stubGlobal('fetch', fetchMock)

    const classifyBody = JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ wantsQuotation: true, author: 'Winston Churchill', topic: 'success' }) } }],
    })
    const pickBody = JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ index: 1 }) } }],
    })
    const zen = (q: string, a: string) => JSON.stringify([{ q, a }])

    fetchMock
      .mockResolvedValueOnce(new Response(classifyBody, { status: 200 }))
      .mockResolvedValueOnce(new Response(zen('Unrelated gardening tip.', 'Winston Churchill'), { status: 200 }))
      .mockResolvedValueOnce(new Response(zen('Success is not final.', 'Winston Churchill'), { status: 200 }))
      .mockResolvedValueOnce(new Response(zen('Third quote.', 'Winston Churchill'), { status: 200 }))
      .mockResolvedValueOnce(new Response(pickBody, { status: 200 }))

    const w = await resolveInstantWidget('Share a Churchill quote about success')
    expect(w?.kind).toBe('quotation')
    if (w?.kind === 'quotation') {
      expect(w.text).toContain('Success is not final')
      expect(w.author).toContain('Churchill')
    }
    const museCalls = fetchMock.mock.calls.filter((c) => String(c[0]).includes('/v1/chat/completions'))
    expect(museCalls.length).toBe(2)
  })

  it('returns null when Muse classifier fails (no regex fallback)', async () => {
    process.env.MUSE_EMBER_API_KEY = 'test-key'
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValueOnce(new Response('', { status: 503 }))
    const w = await resolveInstantWidget('give me an inspirational quote')
    expect(w).toBeNull()
  })
})