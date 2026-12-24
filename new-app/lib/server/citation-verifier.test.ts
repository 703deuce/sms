import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addPassage, normalizeEvidenceUrl, type StrictCitationSource } from '@/lib/source-evidence'
import {
  VERIFIER_BATCH_SIZE,
  VERIFIER_MAX_COMPLETION_TOKENS,
  callMuseEmberCitationVerifier,
  splitVerifierBatches,
  verifyFreeChatCitations,
  type VerifierBatchInput,
} from '@/lib/server/citation-verifier'

type CapturedBatch = {
  model: string
  max_tokens: number
  input: VerifierBatchInput
}

function buildInput(claimCount: number, sourceCount: number): VerifierBatchInput {
  const sources: VerifierBatchInput['sources'] = {}
  for (let s = 1; s <= sourceCount; s++) {
    sources[`s${s}`] = {
      title: `Source ${s}`,
      url: `https://src${s}.example/page`,
      passage: `Source ${s} states fact number ${s} clearly in this sentence.`,
    }
  }
  const claims = Array.from({ length: claimCount }, (_, i) => ({
    id: i,
    sourceKey: `s${(i % sourceCount) + 1}`,
    claim: `Claim ${i} about source ${(i % sourceCount) + 1}`,
  }))
  return { sources, claims }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function completion(content: string, finishReason = 'stop') {
  return jsonResponse({ choices: [{ finish_reason: finishReason, message: { content } }] })
}

function verifiedResultsFor(batch: VerifierBatchInput): string {
  return JSON.stringify({
    results: batch.claims.map((c) => ({
      id: c.id,
      verified: true,
      verbatimQuote: batch.sources[c.sourceKey]?.passage ?? '',
    })),
  })
}

const originalFetch = globalThis.fetch
const savedEnv: Record<string, string | undefined> = {}

beforeEach(() => {
  for (const k of ['MUSE_EMBER_API_KEY', 'AGENT_LAB_URL', 'AGENT_LAB_TOKEN']) savedEnv[k] = process.env[k]
  process.env.MUSE_EMBER_API_KEY = 'test-key'
  delete process.env.AGENT_LAB_URL
  delete process.env.AGENT_LAB_TOKEN
})

afterEach(() => {
  globalThis.fetch = originalFetch
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  vi.restoreAllMocks()
})

describe('citation verifier chunking (P0 large Deep turn, 42 occurrences)', () => {
  it('uses a batch size of 12 and a large Muse completion token cap', () => {
    expect(VERIFIER_BATCH_SIZE).toBe(12)
    expect(VERIFIER_MAX_COMPLETION_TOKENS).toBeGreaterThanOrEqual(16_384)
  })

  it('splitVerifierBatches splits 42 claims into batches of <=12, each with only its referenced sources', () => {
    const input = buildInput(42, 10)
    const batches = splitVerifierBatches(input)
    expect(batches.map((b) => b.claims.length)).toEqual([12, 12, 12, 6])
    const ids = batches.flatMap((b) => b.claims.map((c) => c.id))
    expect(ids).toEqual(Array.from({ length: 42 }, (_, i) => i))
    for (const b of batches) {
      const referenced = new Set(b.claims.map((c) => c.sourceKey))
      expect(new Set(Object.keys(b.sources))).toEqual(referenced)
    }
  })

  it('sends 42 claims as 4 parallel Muse Ember 1.1 requests of <=12 claims and merges all verified decisions', async () => {
    const input = buildInput(42, 10)
    const captured: CapturedBatch[] = []
    let inFlight = 0
    let maxInFlight = 0
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        model: string
        max_tokens: number
        messages: Array<{ role: string; content: string }>
      }
      const batch = JSON.parse(body.messages[1].content) as VerifierBatchInput
      captured.push({ model: body.model, max_tokens: body.max_tokens, input: batch })
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((r) => setTimeout(r, 20))
      inFlight--
      return completion(verifiedResultsFor(batch))
    }) as unknown as typeof fetch

    const out = await callMuseEmberCitationVerifier(input)

    expect(captured).toHaveLength(4)
    expect(maxInFlight).toBe(4)
    for (const c of captured) {
      expect(c.model).toBe('muse-ember-1.1')
      expect(c.max_tokens).toBe(VERIFIER_MAX_COMPLETION_TOKENS)
      expect(c.input.claims.length).toBeLessThanOrEqual(12)
      const referenced = new Set(c.input.claims.map((cl) => cl.sourceKey))
      expect(new Set(Object.keys(c.input.sources))).toEqual(referenced)
    }
    expect(captured.map((c) => c.input.claims.length).sort((a, b) => b - a)).toEqual([12, 12, 12, 6])
    expect(out.size).toBe(42)
    for (let i = 0; i < 42; i++) expect(out.get(i)?.verified).toBe(true)
  })

  it('keeps a single request for <=12 claims (small turns unchanged)', async () => {
    const input = buildInput(9, 3)
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      return completion(verifiedResultsFor(JSON.parse(body.messages[1].content) as VerifierBatchInput))
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch
    const out = await callMuseEmberCitationVerifier(input)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(out.size).toBe(9)
  })

  it('logs finish_reason="length" + truncated JSON non-silently and preserves verified claims from the other batches', async () => {
    const input = buildInput(42, 10)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const batch = JSON.parse(body.messages[1].content) as VerifierBatchInput
      if (batch.claims.length > 1 && batch.claims.some((c) => c.id === 12)) {
        // Simulate the live Turn 3 failure: output cut off at max_tokens mid-array.
        const full = verifiedResultsFor(batch)
        return completion(full.slice(0, Math.floor(full.length * 0.6)), 'length')
      }
      return completion(verifiedResultsFor(batch))
    }) as unknown as typeof fetch

    const out = await callMuseEmberCitationVerifier(input)

    const warnings = warn.mock.calls.map((args) => args.map(String).join(' '))
    expect(warnings.some((w) => w.includes('finish_reason') || w.includes('"length"'))).toBe(true)
    expect(warnings.some((w) => w.includes('truncated by max_tokens'))).toBe(true)
    expect(warnings.some((w) => w.includes('JSON parse failed'))).toBe(true)

    // Batch 2 (ids 12..23) splits into two halves after truncated JSON; all claims should verify.
    expect(out.size).toBe(42)
    for (let i = 0; i < 42; i++) expect(out.get(i)?.verified).toBe(true)
    expect(warnings.some((w) => w.includes('recovering from truncated'))).toBe(true)
  })

  it('recovers when finish_reason=length returns zero content (reasoning-only completion)', async () => {
    const input = buildInput(12, 4)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let calls = 0
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const batch = JSON.parse(body.messages[1].content) as VerifierBatchInput
      calls++
      if (batch.claims.length > 1) {
        return completion('', 'length')
      }
      return completion(verifiedResultsFor(batch))
    }) as unknown as typeof fetch

    const out = await callMuseEmberCitationVerifier(input)
    expect(calls).toBeGreaterThan(1)
    expect(out.size).toBe(12)
    for (let i = 0; i < 12; i++) expect(out.get(i)?.verified).toBe(true)
    const warnings = warn.mock.calls.map((args) => args.map(String).join(' '))
    expect(warnings.some((w) => w.includes('contentChars: 0') || w.includes('empty content'))).toBe(true)
  })

  it('preserves other batches when one batch gets HTTP 500 or throws', async () => {
    const input = buildInput(42, 10)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const batch = JSON.parse(body.messages[1].content) as VerifierBatchInput
      if (batch.claims.some((c) => c.id === 0)) return jsonResponse({ error: 'boom' }, 500)
      if (batch.claims.some((c) => c.id === 36)) throw new Error('network down')
      return completion(verifiedResultsFor(batch))
    }) as unknown as typeof fetch

    const out = await callMuseEmberCitationVerifier(input)
    // ids 0..11 (HTTP 500) and 36..41 (network error) drop fail-closed; ids 12..35 survive.
    expect(out.size).toBe(24)
    for (let i = 0; i < 42; i++) {
      if (i < 12 || i >= 36) expect(out.has(i)).toBe(false)
      else expect(out.get(i)?.verified).toBe(true)
    }
  })

  it('ignores stray ids that do not belong to the responding batch', async () => {
    const input = buildInput(24, 4)
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const batch = JSON.parse(body.messages[1].content) as VerifierBatchInput
      if (batch.claims[0].id === 12) {
        return completion(
          JSON.stringify({
            results: [
              ...batch.claims.map((c) => ({ id: c.id, verified: true, verbatimQuote: 'q' })),
              { id: 3, verified: false, verbatimQuote: '' },
            ],
          }),
        )
      }
      return completion(verifiedResultsFor(batch))
    }) as unknown as typeof fetch
    const out = await callMuseEmberCitationVerifier(input)
    expect(out.get(3)?.verified).toBe(true)
    expect(out.size).toBe(24)
  })

  it('end-to-end: a 42-occurrence Deep answer keeps its verified citations and sources', async () => {
    const n = 42
    const lines: string[] = []
    const passages = new Map<string, string[]>()
    const sources: StrictCitationSource[] = []
    for (let i = 0; i < n; i++) {
      const url = `https://luggage${i % 7}.example/review-${i}`
      lines.push(`Carry-on model ${i} weighs ${i + 5} pounds [1](${url}).`)
      addPassage(
        passages,
        normalizeEvidenceUrl(url),
        `Independent testing found that carry-on model ${i} weighs ${i + 5} pounds when fully packed for travel.`,
      )
      sources.push({ title: `Review ${i}`, url })
    }
    let calls = 0
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      calls++
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const batch = JSON.parse(body.messages[1].content) as VerifierBatchInput
      expect(batch.claims.length).toBeLessThanOrEqual(12)
      return completion(
        JSON.stringify({
          results: batch.claims.map((c) => {
            const m = /model (\d+) weighs (\d+) pounds/.exec(c.claim)
            const idx = m ? Number(m[1]) : -1
            return {
              id: c.id,
              verified: true,
              verbatimQuote: `Independent testing found that carry-on model ${idx} weighs ${idx + 5} pounds when fully packed for travel.`,
            }
          }),
        }),
      )
    }) as unknown as typeof fetch
    vi.spyOn(console, 'info').mockImplementation(() => {})

    const res = await verifyFreeChatCitations({
      answer: lines.join('\n\n'),
      candidateSources: sources,
      rawPassagesByUrl: passages,
      maxSources: 50,
      maxPerDomain: 50,
      skipBackfill: true,
    })
    expect(calls).toBe(4)
    expect(Object.keys(res.citations)).toHaveLength(42)
    expect(res.sources.length).toBe(42)
    expect((res.text.match(/#cite-c\d+/g) ?? []).length).toBe(42)
  })
})
