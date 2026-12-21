'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowUpRight, CheckCircle2, Globe, Play, Sparkles } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { Button } from '@/components/ui/button'

interface WebCitation {
  id: 1 | 2 | 3
  domain: string
  title: string
  url: string
  excerptBefore: string
  highlight: string
  excerptAfter: string
  verifiedAt: string
}

const WEB_CITATIONS: WebCitation[] = [
  {
    id: 1,
    domain: 'stripe.com',
    title: 'Stripe Pricing — Standard Online Card Processing',
    url: 'https://stripe.com/pricing',
    excerptBefore: 'For standard domestic cards on Integrated Checkout, Stripe charges ',
    highlight: '2.9% + $0.30 per successful card charge',
    excerptAfter: ' with no setup fees, monthly fees, or hidden minimum volumes.',
    verifiedAt: 'Verified passage · Direct quote match',
  },
  {
    id: 2,
    domain: 'adyen.com',
    title: 'Adyen Pricing — Interchange++ Processing Model',
    url: 'https://adyen.com/pricing',
    excerptBefore: 'Adyen uses transparent Interchange++ pricing consisting of ',
    highlight: '$0.13 processing fee plus network interchange and payment method fee',
    excerptAfter: ', which typically lowers effective rates at higher enterprise volumes.',
    verifiedAt: 'Verified passage · Direct quote match',
  },
  {
    id: 3,
    domain: 'stripe.com',
    title: 'Stripe International Cards & Currency Conversion',
    url: 'https://stripe.com/pricing#international',
    excerptBefore: 'Cross-border payments incur an additional ',
    highlight: '+1.5% for international cards and +1% if currency conversion is required',
    excerptAfter: ' on top of the standard domestic processing rate.',
    verifiedAt: 'Verified passage · Direct quote match',
  },
]

const YOUTUBE_CITATION = {
  channel: 'AI Systems Keynote · 2026',
  title: 'Reasoning Models, Live Tool Use & Latency Benchmarks',
  timestamp: '04:18 – 04:42',
  duration: '42:15',
  excerptBefore: '“When we moved verification to inline passage grounding, ',
  highlight: 'unsupported claims dropped by 84% while keeping median time-to-first-token under 380 milliseconds',
  excerptAfter: ' across live web and transcript queries.”',
}

export function CitationProofDemo({
  compact = false,
  initialTab = 'web',
}: {
  compact?: boolean
  initialTab?: 'web' | 'youtube'
}) {
  const [tab, setTab] = useState<'web' | 'youtube'>(initialTab)
  const [activeCite, setActiveCite] = useState<1 | 2 | 3>(1)

  const currentWeb = WEB_CITATIONS.find((c) => c.id === activeCite) ?? WEB_CITATIONS[0]

  if (compact) {
    return (
      <div className="rounded-xl border border-[#dce6f4] bg-[#fbfdff] p-3.5 text-left">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e6eef8] pb-2.5">
          <div className="flex items-center gap-1" role="tablist" aria-label="Citation proof mode">
            <Button variant="default" size="sm"
              type="button"
              role="tab"
              aria-selected={tab === 'web'}
              onClick={() => setTab('web')}
              className={cn(
                'inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors sm:min-h-[32px]',
                tab === 'web'
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Globe className="size-3.5" aria-hidden />
              Web [1–3]
            </Button>
            <Button variant="default" size="sm"
              type="button"
              role="tab"
              aria-selected={tab === 'youtube'}
              onClick={() => setTab('youtube')}
              className={cn(
                'inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors sm:min-h-[32px]',
                tab === 'youtube'
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Play className="size-3 fill-current" aria-hidden />
              YouTube 04:18
            </Button>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
            <CheckCircle2 className="size-3.5" aria-hidden />
            Verified
          </span>
        </div>

        {tab === 'web' ? (
          <div className="mt-3 space-y-2.5">
            <p className="text-xs leading-relaxed text-[#1e293b]">
              Stripe charges <strong className="font-semibold">2.9% + $0.30</strong>{' '}
              while Adyen uses <strong className="font-semibold">$0.13 + Interchange++</strong>{' '}
              and cross-border adds <strong className="font-semibold">+1.5%</strong>.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {WEB_CITATIONS.map((c) => (
                <Button variant="default" size="sm"
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCite(c.id)}
                  aria-pressed={activeCite === c.id}
                  className={cn(
                    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-3 text-xs font-semibold transition-all sm:min-h-[32px] sm:min-w-[32px]',
                    activeCite === c.id
                      ? 'bg-primary text-white ring-2 ring-primary/25'
                      : 'bg-[#e8f0ff] text-[#0f3fc4] hover:bg-[#d8e6ff]',
                  )}
                >
                  [{c.id}]
                </Button>
              ))}
            </div>
            <div className="rounded-lg border border-amber-200/80 bg-white p-2.5 shadow-2xs">
              <div className="flex items-center justify-between gap-2 text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                <span>SOURCE PASSAGE · {currentWeb.domain}</span>
                <span className="text-primary">[{currentWeb.id}]</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-700">
                {currentWeb.excerptBefore}
                <mark className="rounded bg-amber-200/90 px-1 py-0.5 font-medium text-[#0b1f33]">
                  {currentWeb.highlight}
                </mark>
                {currentWeb.excerptAfter}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#0b1f33]">
              <span className="truncate">{YOUTUBE_CITATION.title}</span>
              <span className="shrink-0 rounded-full bg-[#eef4ff] px-2 py-0.5 text-[11px] font-semibold text-[#0f3fc4]">
                ▶ {YOUTUBE_CITATION.timestamp}
              </span>
            </div>
            <div className="rounded-lg border border-amber-200/80 bg-white p-2.5 shadow-2xs">
              <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                TRANSCRIPT EXCERPT · {YOUTUBE_CITATION.channel}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-700">
                {YOUTUBE_CITATION.excerptBefore}
                <mark className="rounded bg-amber-200/90 px-1 py-0.5 font-medium text-[#0b1f33]">
                  {YOUTUBE_CITATION.highlight}
                </mark>
                {YOUTUBE_CITATION.excerptAfter}
              </p>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-3xl border border-[#d9e4f2] bg-white shadow-[0_24px_60px_-24px_rgba(11,31,51,0.16)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5edf7] bg-[#f8fbff] px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Citation proof tabs">
          <Button variant="default"
            type="button"
            role="tab"
            aria-selected={tab === 'web'}
            onClick={() => setTab('web')}
            className={cn(
              'inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-medium transition-all',
              tab === 'web'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'border border-[#dce6f4] bg-white text-foreground/80 hover:bg-muted',
            )}
          >
            <Globe className="size-4" aria-hidden />
            Web Research
          </Button>
          <Button variant="default"
            type="button"
            role="tab"
            aria-selected={tab === 'youtube'}
            onClick={() => setTab('youtube')}
            className={cn(
              'inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-medium transition-all',
              tab === 'youtube'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'border border-[#dce6f4] bg-white text-foreground/80 hover:bg-muted',
            )}
          >
            <Play className="size-3.5 fill-current" aria-hidden />
            YouTube ▶ 04:18
          </Button>
        </div>

        <Link
          href={
            tab === 'web'
              ? '/chat?q=Compare%20Stripe%20vs%20Adyen%20fees%20in%202026&focus=web&depth=standard&src=lp-chat-demo'
              : '/chat?q=Find%20key%20timestamps%20on%20inline%20citation%20verification%20benchmarks&focus=videos&src=lp-chat-demo'
          }
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-primary transition-colors hover:bg-[#eef4ff]"
        >
          Try this exact prompt live
          <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      </div>

      {tab === 'web' ? (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="min-w-0 border-b border-[#e5edf7] p-5 break-words sm:p-7 lg:border-r lg:border-b-0">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Sparkles className="size-3.5 text-primary" aria-hidden />
              <span>Prompt: &ldquo;Compare Stripe vs Adyen fees in 2026&rdquo;</span>
            </div>
            <div className="mt-4 space-y-4 text-sm leading-relaxed text-[#0b1f33] sm:text-[0.96rem]">
              <p>
                <strong>Stripe</strong> keeps pricing flat and predictable for startups and SMBs at{' '}
                <strong>2.9% + $0.30 per domestic card charge</strong> with zero monthly platform fee{' '}
                <Button
                  variant="ghost"
                  size="xs"
                  type="button"
                  onClick={() => setActiveCite(1)}
                  aria-pressed={activeCite === 1}
                  aria-label="Inspect source 1"
                  data-testid="demo-inline-cite-1"
                  className={cn(
                    'mx-0.5 inline-flex h-auto min-h-6 items-center rounded-full px-2 py-0.5 text-xs font-semibold transition-all',
                    activeCite === 1
                      ? 'bg-primary text-white ring-2 ring-primary/25 hover:bg-primary hover:text-white'
                      : 'bg-[#e8f0ff] text-[#0f3fc4] hover:bg-[#d8e6ff] hover:text-[#0f3fc4]',
                  )}
                >
                  [1]
                </Button>
                .
              </p>
              <p>
                <strong>Adyen</strong> uses an <strong>Interchange++</strong> structure —{' '}
                <strong>$0.13 processing fee + card network interchange</strong> — which typically beats flat-rate
                pricing once monthly volume scales{' '}
                <Button
                  variant="ghost"
                  size="xs"
                  type="button"
                  onClick={() => setActiveCite(2)}
                  aria-pressed={activeCite === 2}
                  aria-label="Inspect source 2"
                  data-testid="demo-inline-cite-2"
                  className={cn(
                    'mx-0.5 inline-flex h-auto min-h-6 items-center rounded-full px-2 py-0.5 text-xs font-semibold transition-all',
                    activeCite === 2
                      ? 'bg-primary text-white ring-2 ring-primary/25 hover:bg-primary hover:text-white'
                      : 'bg-[#e8f0ff] text-[#0f3fc4] hover:bg-[#d8e6ff] hover:text-[#0f3fc4]',
                  )}
                >
                  [2]
                </Button>
                .
              </p>
              <p>
                For cross-border checkout, factor in Stripe&rsquo;s <strong>+1.5% international card fee</strong> plus{' '}
                <strong>+1% when currency conversion is needed</strong>{' '}
                <Button
                  variant="ghost"
                  size="xs"
                  type="button"
                  onClick={() => setActiveCite(3)}
                  aria-pressed={activeCite === 3}
                  aria-label="Inspect source 3"
                  data-testid="demo-inline-cite-3"
                  className={cn(
                    'mx-0.5 inline-flex h-auto min-h-6 items-center rounded-full px-2 py-0.5 text-xs font-semibold transition-all',
                    activeCite === 3
                      ? 'bg-primary text-white ring-2 ring-primary/25 hover:bg-primary hover:text-white'
                      : 'bg-[#e8f0ff] text-[#0f3fc4] hover:bg-[#d8e6ff] hover:text-[#0f3fc4]',
                  )}
                >
                  [3]
                </Button>
                .
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#eef3fa] pt-4">
              <span className="text-xs font-medium text-muted-foreground">Inspect claim:</span>
              {WEB_CITATIONS.map((c) => (
                <Button variant="outline" size="sm"
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCite(c.id)}
                  aria-pressed={activeCite === c.id}
                  className={cn(
                    'inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-all sm:min-h-[38px]',
                    activeCite === c.id
                      ? 'border-primary bg-[#eef4ff] text-primary shadow-2xs ring-2 ring-primary/15'
                      : 'border-[#dce6f4] bg-white text-foreground/75 hover:bg-muted',
                  )}
                >
                  <span className="font-semibold">[{c.id}]</span>
                  <span>{c.domain}</span>
                </Button>
              ))}
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-between bg-[#f8fbff] p-5 break-words sm:p-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  SOURCE PASSAGE · [{currentWeb.id}]
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
                  <CheckCircle2 className="size-3.5" aria-hidden />
                  Verified quote
                </span>
              </div>

              <div className="mt-4 rounded-2xl border border-[#dce6f4] bg-white p-4 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#eef4ff] text-xs font-bold text-primary uppercase">
                    {currentWeb.domain.slice(0, 1)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0b1f33]">{currentWeb.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{currentWeb.domain}</p>
                  </div>
                </div>

                <blockquote className="mt-4 rounded-xl border border-amber-200/80 bg-[#fffdf5] p-3.5 text-sm leading-relaxed text-[#334155]">
                  {currentWeb.excerptBefore}
                  <mark className="rounded bg-amber-200/95 px-1 py-0.5 font-medium text-[#0b1f33]">
                    {currentWeb.highlight}
                  </mark>
                  {currentWeb.excerptAfter}
                </blockquote>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{currentWeb.verifiedAt}</span>
                  <span className="font-medium text-primary">Jump to highlighted passage ↗</span>
                </div>
              </div>
            </div>

            <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
              Every citation opens the exact sentence on the live page — never a vague homepage link.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="min-w-0 border-b border-[#e5edf7] p-5 break-words sm:p-7 lg:border-r lg:border-b-0">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Play className="size-3.5 text-primary" aria-hidden />
              <span>Prompt: &ldquo;What did the keynote say about inline citation latency?&rdquo;</span>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#0b1f33] sm:text-[0.96rem]">
              <p>
                During the architecture walkthrough, the presenter shared that moving verification directly into inline
                passage grounding cut unsupported claims by <strong>84%</strong> while holding median time-to-first-token
                under <strong>380 ms</strong>{' '}
                <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-white">
                  [1] ▶ 04:18
                </span>
                .
              </p>
              <p className="text-muted-foreground">
                Transovo indexes spoken YouTube transcripts automatically so you can jump straight to the exact
                moment a claim was made.
              </p>
            </div>
          </div>

          <div className="min-w-0 bg-[#f8fbff] p-5 break-words sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                TRANSCRIPT PASSAGE
              </span>
              <span className="rounded-full bg-[#eef4ff] px-2.5 py-1 text-xs font-semibold text-[#0f3fc4]">
                ▶ {YOUTUBE_CITATION.timestamp}
              </span>
            </div>
            <div className="mt-4 rounded-2xl border border-[#dce6f4] bg-white p-4 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#0b1f33] to-[#1652f0] text-white shadow-xs">
                  <Play className="size-5 fill-current" aria-hidden />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#0b1f33]">{YOUTUBE_CITATION.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {YOUTUBE_CITATION.channel} · {YOUTUBE_CITATION.duration}
                  </p>
                </div>
              </div>
              <blockquote className="mt-4 rounded-xl border border-amber-200/80 bg-[#fffdf5] p-3.5 text-sm leading-relaxed text-[#334155]">
                {YOUTUBE_CITATION.excerptBefore}
                <mark className="rounded bg-amber-200/95 px-1 py-0.5 font-medium text-[#0b1f33]">
                  {YOUTUBE_CITATION.highlight}
                </mark>
                {YOUTUBE_CITATION.excerptAfter}
              </blockquote>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
