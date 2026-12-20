// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import {
  DesktopResearchRail,
  MobileResearchBar,
  MobileSourcesCard,
  MOBILE_SOURCES_OPEN_EVENT,
  mobileSourcesCardSummary,
  pickDefaultExpandedSource,
  type MobileSourcesOpenDetail,
} from '@/components/free-chat/research-rail'
import type { SourceEvidenceItem } from '@/lib/source-evidence'

afterEach(() => cleanup())

// Sony WH-1000XM5 / Bose QC Ultra UI fixture (aligned: every [n] sits beside the claim whose
// highlighted SOURCE PASSAGE its source card shows).
const sonyExcerpt = 'In lab tests, the Sony WH-1000XM5 charges faster on the dock. Its battery delivers 30 hours with ANC on.'
const sources: SourceEvidenceItem[] = [
  { title: 'Headphone Lab Overview (No Excerpt)', url: 'https://example.com/overview', domain: 'example.com' },
  {
    title: 'Sony WH-1000XM5 vs Bose QC Ultra 2026 Review',
    url: 'https://soundguys.com/sony-vs-bose-2026',
    domain: 'soundguys.com',
    excerpt: sonyExcerpt,
    highlight: 'Its battery delivers 30 hours with ANC on.',
    verified: true,
  },
  {
    title: 'MKBHD: Sony XM5 vs Bose QC Ultra Deep Dive',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=252s',
    domain: 'youtube.com',
    sourceType: 'youtube_transcript',
    excerpt: 'At four minutes twelve, the Bose QC Ultra clamping force is noticeably lighter on long flights.',
    highlight: 'Bose QC Ultra clamping force is noticeably lighter on long flights.',
    verified: true,
  },
]

function rail(list: SourceEvidenceItem[], messageId = 'm1') {
  return render(
    <DesktopResearchRail
      messageId={messageId}
      sources={list}
      images={[]}
      videos={[]}
      collapsed={false}
      onCollapsedChange={() => {}}
      focusedSourceNumber={null}
      focusTick={0}
    />,
  )
}

const expanded = (c: HTMLElement, scope = '[data-research-rail="desktop"]') =>
  [...c.querySelectorAll(scope + ' [data-rail-source]')]
    .filter((e) => e.getAttribute('data-rail-expanded') === 'true')
    .map((e) => e.getAttribute('data-rail-source'))

describe('desktop Sources rail auto-expand', () => {
  it('picks the first verified source, skipping an un-excerpted #1', () => {
    expect([...pickDefaultExpandedSource(sources)]).toEqual([2])
  })

  it('falls back to the first source with an excerpt when none are verified', () => {
    const list: SourceEvidenceItem[] = [
      { title: 'A', url: 'https://a.com', domain: 'a.com' },
      { title: 'B', url: 'https://b.com', domain: 'b.com', excerpt: 'Plain preview text.' },
      { title: 'C', url: 'https://c.com', domain: 'c.com', excerpt: 'Other preview.' },
    ]
    expect([...pickDefaultExpandedSource(list)]).toEqual([2])
    const { container } = rail(list)
    expect(expanded(container)).toEqual(['2'])
  })

  it('auto-expands the first verified source card on load showing SOURCE PASSAGE + Verified quote', () => {
    const { container } = rail(sources)
    expect(expanded(container)).toEqual(['2'])
    const card = container.querySelector('[data-rail-source="2"]')!
    expect(card.textContent).toContain('Source passage')
    expect(card.textContent).toContain('Its battery delivers 30 hours with ANC on.')
    expect(card.textContent).toContain('Verified quote')
    expect(container.textContent).not.toContain('Click to expand')
  })

  it('click toggles the auto-expanded card closed and open, and other cards open too', () => {
    const { container } = rail(sources)
    const btn = (n: string) => container.querySelector('[data-rail-source="' + n + '"] button')!
    fireEvent.click(btn('2'))
    expect(expanded(container)).toEqual([])
    fireEvent.click(btn('2'))
    expect(expanded(container)).toEqual(['2'])
    fireEvent.click(btn('3'))
    expect(expanded(container).sort()).toEqual(['2', '3'])
    fireEvent.click(btn('3'))
    expect(expanded(container)).toEqual(['2'])
  })

  it('resets to the smart default when a new researched answer arrives', () => {
    const view = rail(sources, 'm1')
    fireEvent.click(view.container.querySelector('[data-rail-source="2"] button')!)
    expect(expanded(view.container)).toEqual([])
    view.rerender(
      <DesktopResearchRail
        messageId="m2"
        sources={sources}
        images={[]}
        videos={[]}
        collapsed={false}
        onCollapsedChange={() => {}}
        focusedSourceNumber={null}
        focusTick={0}
      />,
    )
    expect(expanded(view.container)).toEqual(['2'])
  })
})

describe('mobile Sources card + sheet', () => {
  it('builds clear dynamic copy with verified counts and fallback', () => {
    expect(mobileSourcesCardSummary(sources).label).toBe('2 verified sources · Tap to inspect exact quotes')
    expect(mobileSourcesCardSummary([sources[1]]).label).toBe('1 verified source · Tap to inspect exact quotes')
    const unverified: SourceEvidenceItem[] = [
      { title: 'A', url: 'https://a.com', domain: 'a.com', excerpt: 'Preview A' },
      { title: 'B', url: 'https://b.com', domain: 'b.com' },
    ]
    expect(mobileSourcesCardSummary(unverified).label).toBe('2 sources · Tap to inspect quotes')
    expect(mobileSourcesCardSummary(sources).preview).toBe('Its battery delivers 30 hours with ANC on.')
  })

  it('renders a full-width tappable card with favicons, copy, quote preview and chevron', () => {
    const { container } = render(<MobileSourcesCard messageId="m1" sources={sources} />)
    const card = container.querySelector('[data-mobile-sources-card="true"]') as HTMLButtonElement
    expect(card).toBeTruthy()
    expect(card.className).toContain('w-full')
    expect(card.textContent).toContain('2 verified sources · Tap to inspect exact quotes')
    expect(card.querySelector('[data-mobile-sources-preview="true"]')!.textContent).toContain(
      'Its battery delivers 30 hours with ANC on.',
    )
  })

  it('opens the sheet with the first verified source expanded when the card is tapped', () => {
    const view = render(
      <>
        <MobileResearchBar messageId="m1" sources={sources} images={[]} videos={[]} />
        <MobileSourcesCard messageId="m1" sources={sources} />
      </>,
    )
    expect(view.container.querySelector('[data-mobile-sources-trigger="true"]')).toBeTruthy()
    // The old small Sources pill is gone from the top tab row.
    expect(view.container.querySelector('[data-testid="mobile-answer-tabs"] [data-mobile-sources-trigger]')).toBeNull()
    fireEvent.click(view.container.querySelector('[data-mobile-sources-card="true"]')!)
    const sheet = document.querySelector('[data-mobile-sources-sheet="true"]')!
    expect(sheet).toBeTruthy()
    expect(expanded(sheet as HTMLElement, '')).toEqual(['2'])
    expect(sheet.textContent).toContain('Verified quote')
    // toggle inside the sheet
    fireEvent.click(sheet.querySelector('[data-rail-source="2"] button')!)
    expect(expanded(sheet as HTMLElement, '')).toEqual([])
    fireEvent.click(sheet.querySelector('[data-rail-source="3"] button')!)
    expect(expanded(sheet as HTMLElement, '')).toEqual(['3'])
  })

  it('opens the sheet with the tapped [n] source expanded and its citation passage', () => {
    render(<MobileResearchBar messageId="m1" sources={sources} images={[]} videos={[]} />)
    const override: SourceEvidenceItem = {
      ...sources[1],
      excerpt: 'Retail street price sits at $349 for the Sony WH-1000XM5 in Q1 2026.',
      highlight: '$349 for the Sony WH-1000XM5',
    }
    const detail: MobileSourcesOpenDetail = { messageId: 'm1', sourceNumber: 2, override }
    fireEvent(window, new CustomEvent(MOBILE_SOURCES_OPEN_EVENT, { detail }))
    const sheet = document.querySelector('[data-mobile-sources-sheet="true"]')!
    expect(expanded(sheet as HTMLElement, '')).toEqual(['2'])
    expect(sheet.querySelector('[data-rail-source="2"]')!.textContent).toContain('$349 for the Sony WH-1000XM5')

    fireEvent.click(document.querySelector('[aria-label="Close sheet"]')!)
    const yt: MobileSourcesOpenDetail = { messageId: 'm1', sourceNumber: 3 }
    fireEvent(window, new CustomEvent(MOBILE_SOURCES_OPEN_EVENT, { detail: yt }))
    const sheet2 = document.querySelector('[data-mobile-sources-sheet="true"]')!
    expect(expanded(sheet2 as HTMLElement, '')).toEqual(['3'])
  })

  it('ignores open requests for a different message', () => {
    render(<MobileResearchBar messageId="m1" sources={sources} images={[]} videos={[]} />)
    const detail: MobileSourcesOpenDetail = { messageId: 'other', sourceNumber: 3 }
    fireEvent(window, new CustomEvent(MOBILE_SOURCES_OPEN_EVENT, { detail }))
    expect(document.querySelector('[data-mobile-sources-sheet="true"]')).toBeNull()
  })
})
