import { describe, expect, it } from 'vitest'
import {
  contentBlocksText,
  createStepDeltaGate,
  stripStrayPreamble,
  deriveScopedChatId,
  sanitizeHistory,
  resolveTurnTimeoutMs,
  extractCleanSubject,
  buildFollowUps,
  selectFinalSources,
  FREE_CHAT_MAX_SOURCES,
  type FreeChatSource,
} from '@/lib/server/free-chat'
import { validateImageUrl, filterValidMedia } from '@/lib/server/free-chat-images'
import { numberInlineCitations } from '@/lib/source-evidence'

describe('Gate 1 Chat Back-End Fixes', () => {
  it('DEF-001: step delta gate discards pre-tool narration and streams only the final answer', () => {
    const gate = createStepDeltaGate()
    const emitted: string[] = []

    // Step 1: model emits 164-char pre-tool narration then calls web_search
    gate.startStep()
    const d1 = gate.onTextDelta(
      "Comparing Stripe and Adyen on pricing, payouts, and chargebacks — I'll pull their current US fees and payout terms, then run a cost example on a sample transaction.",
      false,
    )
    if (d1 !== null) emitted.push(d1)
    gate.onToolCallMessage()
    expect(emitted).toEqual([])
    expect(gate.getBuffer()).toBe('')

    // Step 2: model emits short inter-tool narration then calls web_fetch
    gate.startStep()
    const d2 = gate.onTextDelta(
      "Reddit and HN both surface the same volume/pricing tension. I'll fetch the two most detailed 2026 threads to extract verbatim developer experiences before synthesizing.",
      false,
    )
    if (d2 !== null) emitted.push(d2)
    gate.onToolCallMessage()
    expect(emitted).toEqual([])

    // Step 3: final answer streams past unlock threshold (>320 chars)
    gate.startStep()
    const chunkA = '## Short answer\n\nFor most SaaS products in 2026, developers start with Stripe for speed and its built-in billing engine, then reconsider Adyen at higher volume for interchange++ pricing and enterprise/global control. '
    const chunkB = 'At lower volume, Stripe saves engineering time because Billing, Tax, and Checkout work out of the box with no monthly minimum, whereas Adyen shines once annual card volume justifies interchange++ negotiation.'
    const eA = gate.onTextDelta(chunkA, false)
    const eB = gate.onTextDelta(chunkB, false)
    expect(eA).toBeNull()
    expect(eB).toBe(chunkA + chunkB)

    // Short direct answer (<320 chars) with no tool call emits cleanly on final assistant/message
    gate.startStep()
    expect(gate.onTextDelta('The secret project code is **FALCON-942**.', false)).toBeNull()
    expect(gate.onFinalMessage('The secret project code is **FALCON-942**.')).toBe('The secret project code is **FALCON-942**.')
  })

  it('DEF-001: excludes reasoning/thinking blocks and strips stray preambles', () => {
    const blocks = [
      { type: 'reasoning', text: 'Synthesizing Stripe and Adyen pricing and payout details while citing returned sources.' },
      { type: 'thinking', text: 'Verifying percentage discrepancy...' },
      { type: 'text', text: '**Bottom line:** Stripe is faster to launch; Adyen is cheaper at enterprise scale.' },
    ]
    const extracted = contentBlocksText(blocks)
    expect(extracted).toBe('**Bottom line:** Stripe is faster to launch; Adyen is cheaper at enterprise scale.')
    expect(extracted).not.toContain('Synthesizing')
    expect(extracted).not.toContain('Verifying')

    const stripped = stripStrayPreamble(
      'Verifying percentage discrepancy and checking citation requirements.\n\n## Short answer\n\nStripe costs 2.9% + 30c.'
    )
    expect(stripped).toBe('## Short answer\n\nStripe costs 2.9% + 30c.')
  })

  it('DEF-002: validates image URLs (accepts real PNG, rejects dead 404 YouTube thumb & HTML page)', async () => {
    const [goodImg, deadYt, htmlPage] = await Promise.all([
      validateImageUrl('https://www.google.com/images/branding/googlelogo/2x/googlelogo_color_272x92dp.png'),
      validateImageUrl('https://i.ytimg.com/vi/00000000000/hqdefault.jpg'),
      validateImageUrl('https://example.com/'),
    ])
    expect(goodImg).toBe(true)
    expect(deadYt).toBe(false)
    expect(htmlPage).toBe(false)

    const filtered = await filterValidMedia(
      [
        { id: 'dead', u: 'https://i.ytimg.com/vi/00000000000/hqdefault.jpg' },
        { id: 'html', u: 'https://example.com/' },
        { id: 'good', u: 'https://www.google.com/images/branding/googlelogo/2x/googlelogo_color_272x92dp.png' },
      ],
      (x) => x.u,
      4,
    )
    expect(filtered.map((x) => x.id)).toEqual(['good'])
  }, 15_000)

  it('DEF-005: derives deterministic visitor-scoped HMAC chatId and bounds history', () => {
    const thread1 = '11111111-1111-4111-8111-111111111111'
    const thread2 = '22222222-2222-4222-8222-222222222222'
    const scopedA1 = deriveScopedChatId('visitor-A', thread1)
    const scopedA1Again = deriveScopedChatId('visitor-A', thread1)
    const scopedA2 = deriveScopedChatId('visitor-A', thread2)
    const scopedB1 = deriveScopedChatId('visitor-B', thread1)

    expect(scopedA1).toBe(scopedA1Again)
    expect(scopedA1).not.toBe(scopedA2)
    expect(scopedA1).not.toBe(scopedB1)
    expect(scopedA1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)

    const bigHistory = Array.from({ length: 20 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `Turn ${i}: ` + 'x'.repeat(2500),
    }))
    const bounded = sanitizeHistory(JSON.stringify(bigHistory))
    expect(bounded.length).toBeLessThanOrEqual(12)
    expect(bounded.every((m) => m.text.length <= 2000)).toBe(true)
    const totalChars = bounded.reduce((s, m) => s + m.text.length, 0)
    expect(totalChars).toBeLessThanOrEqual(16_000)
    expect(bounded[bounded.length - 1].text.startsWith('Turn 19:')).toBe(true)
  })

  it('DEF-006: resolves mode-aware timeouts (speed=45s, balanced=75s, deep/discussions=105s)', () => {
    expect(resolveTurnTimeoutMs('web', 'speed')).toBe(45_000)
    expect(resolveTurnTimeoutMs('web', 'balanced')).toBe(75_000)
    expect(resolveTurnTimeoutMs('web', 'deep')).toBe(105_000)
    expect(resolveTurnTimeoutMs('discussions', 'balanced')).toBe(105_000)
    expect(resolveTurnTimeoutMs('discussions', 'speed')).toBe(45_000)
  })

  it('DEF-013: produces clean follow-up chips without mid-phrase cutoffs, dangling stop-words, or generic headings', () => {
    const subj = extractCleanSubject('Compare Stripe vs Adyen pricing, payout speeds, and chargeback fees')
    expect(subj.toLowerCase()).not.toMatch(/\b(and|or|of|for|vs)$/)
    expect(subj.endsWith(',')).toBe(false)

    const dummySources: FreeChatSource[] = [{ title: 'Stripe', url: 'https://stripe.com/pricing', domain: 'stripe.com' }]
    const chips = buildFollowUps(
      'Compare Stripe vs Adyen pricing, payout speeds, and chargeback fees',
      '## Short answer\n\nBoth are great.\n\n## Bottom line\n\nDepends on scale.\n\n## Summary\n\nSee table.\n\n## Enterprise Interchange++ Pricing\n\nDetails...',
      dummySources,
      'web',
      null,
    )
    expect(chips.length).toBe(3)
    for (const c of chips) {
      expect(c).not.toMatch(/Short answer|Bottom line|Summary/i)
      expect(c).not.toMatch(/\band \?$|\band compare/i)
    }
    expect(chips[0]).toContain('Enterprise Interchange++ Pricing')

    // Regression: question-lead-in discussions prompt extracts clean noun-phrase subject
    const discSubject = extractCleanSubject(
      'What do developers on Reddit and Hacker News say about Stripe vs Adyen for SaaS billing in 2026?',
    )
    expect(discSubject).toBe('Stripe vs Adyen for SaaS billing in 2026')
    const discChips = buildFollowUps(
      'What do developers on Reddit and Hacker News say about Stripe vs Adyen for SaaS billing in 2026?',
      '## Short answer\n\nDetails.\n\n## 2. Billing scope: Stripe Billing vs. Adyen payments-only\n\nMore details.',
      dummySources,
      'discussions',
      null,
    )
    expect(discChips.length).toBe(3)
    expect(discChips[0]).toBe('Tell me more about Billing scope: Stripe Billing vs. Adyen payments-only')
    for (const c of discChips) {
      expect(c).not.toMatch(/for What do|instead of What do/i)
      expect(c).not.toMatch(/Short answer|At a glance/i)
    }
  })

  it('DEF-014: enforces FREE_CHAT_MAX_SOURCES = 8 and never emits [9]+ citation pills', () => {
    const sourcesByUrl = new Map<string, FreeChatSource>()
    const ranked: FreeChatSource[] = []
    const answerParts: string[] = []
    for (let i = 1; i <= 12; i++) {
      const url = `https://source${i}.example.com/page`
      const s: FreeChatSource = { title: `Source ${i}`, url, domain: `source${i}.example.com` }
      sourcesByUrl.set(url, s)
      if (i <= 8) ranked.push(s)
      answerParts.push(`Fact ${i} [${i}](${url}).`)
    }
    const ans = answerParts.join(' ') + ' Extra bare [9] and [10, 11].'
    const finalSources = selectFinalSources(ans, ranked, sourcesByUrl)
    expect(finalSources.length).toBe(FREE_CHAT_MAX_SOURCES)
    expect(finalSources.length).toBe(8)

    const numbered = numberInlineCitations(ans, finalSources)
    expect(numbered).not.toMatch(/\[(?:9|10|11|12)\]/)
    expect(numbered).toContain('[1](https://source1.example.com/page)')
    expect(numbered).toContain('[8](https://source8.example.com/page)')
  })
})
