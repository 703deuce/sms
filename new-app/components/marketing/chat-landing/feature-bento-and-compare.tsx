'use client'

import Link from 'next/link'
import { useState } from 'react'
import {
  ArrowRight,
  Calculator,
  Check,
  Clock,
  FileUp,
  Globe,
  Infinity as InfinityIcon,
  Minus,
  Sparkles,
  X,
} from 'lucide-react'
import { cn } from '../../../lib/utils'
import { hrefs } from '../links'
import { Button } from '@/components/ui/button'

const FOCUS_PREVIEW = {
  web: {
    label: 'Web',
    desc: 'Live web pages, official docs, pricing pages, and breaking news with direct passage quotes.',
    sources: ['stripe.com/pricing', 'sec.gov/edgar', 'developer.mozilla.org'],
  },
  discussions: {
    label: 'Discussions',
    desc: 'Real practitioner threads from Reddit, Hacker News, and developer forums without SEO spam.',
    sources: ['reddit.com/r/mac', 'news.ycombinator.com', 'lobste.rs'],
  },
  academic: {
    label: 'Academic',
    desc: 'Peer-reviewed papers, preprints, and primary benchmarks with section-level quotes.',
    sources: ['arxiv.org/abs/2604', 'nature.com/articles', 'acm.org/doi'],
  },
  videos: {
    label: 'Videos',
    desc: 'Spoken YouTube transcripts indexed by exact timestamp so you can jump to the moment.',
    sources: ['YouTube ▶ 04:18', 'YouTube ▶ 12:40', 'YouTube ▶ 28:05'],
  },
  site: {
    label: 'Specific Site',
    desc: 'Constrain search to a single domain — docs, handbooks, or legal pages — in one click.',
    sources: ['site:nextjs.org/docs', 'site:irs.gov', 'site:stripe.com'],
  },
} as const

type PreviewKey = keyof typeof FOCUS_PREVIEW

const COMPARISON_ROWS = [
  {
    feature: 'Use immediately with no sign-up',
    transovo: { ok: true, label: 'Yes' },
    chatgpt: { ok: 'partial', label: 'Limited' },
    perplexity: { ok: 'partial', label: 'Modal overlay' },
    claude: { ok: false, label: 'Login required' },
  },
  {
    feature: 'Upload PDFs, images, audio & video without login',
    transovo: { ok: true, label: 'Yes' },
    chatgpt: { ok: false, label: 'Login required' },
    perplexity: { ok: false, label: 'Login required' },
    claude: { ok: false, label: 'Login required' },
  },
  {
    feature: 'Highlighted SOURCE PASSAGE proof per [1]',
    transovo: { ok: true, label: 'Yes' },
    chatgpt: { ok: false, label: 'Link only' },
    perplexity: { ok: false, label: 'Link only' },
    claude: { ok: false, label: 'Link only' },
  },
  {
    feature: 'Search Focus (Reddit, Academic, Videos, Site)',
    transovo: { ok: true, label: '5 modes free' },
    chatgpt: { ok: false, label: 'Web only' },
    perplexity: { ok: 'partial', label: 'Limited' },
    claude: { ok: false, label: 'Web only' },
  },
  {
    feature: 'Server-side exact calculator + live clock',
    transovo: { ok: true, label: 'Built-in' },
    chatgpt: { ok: 'partial', label: 'Requires login' },
    perplexity: { ok: false, label: 'No' },
    claude: { ok: false, label: 'No' },
  },
  {
    feature: 'Daily message caps / cooldown timers',
    transovo: { ok: true, label: 'Unlimited' },
    chatgpt: { ok: false, label: 'Rate-capped' },
    perplexity: { ok: false, label: 'Deep search capped' },
    claude: { ok: false, label: 'Tightly capped' },
  },
] as const

function CellBadge({ status }: { status: { ok: boolean | string; label: string } }) {
  if (status.ok === true) {
    return (
      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
        <Check className="size-4 shrink-0" aria-hidden />
        {status.label}
      </span>
    )
  }
  if (status.ok === 'partial') {
    return (
      <span className="inline-flex items-center gap-1.5 text-amber-700">
        <Minus className="size-4 shrink-0" aria-hidden />
        {status.label}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-slate-500">
      <X className="size-4 shrink-0 text-slate-400" aria-hidden />
      {status.label}
    </span>
  )
}

export function ChatFeatureBentoAndCompare() {
  const [focusTab, setFocusTab] = useState<PreviewKey>('web')
  const activePreview = FOCUS_PREVIEW[focusTab]

  return (
    <>
      <section className="border-b border-border/70 bg-muted/50 py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">BUILT FOR DAILY RESEARCH</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Everything you actually need — unlocked from message one.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 lg:grid-cols-12">
            <div className="rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs lg:col-span-7 sm:p-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Globe className="size-4" aria-hidden />
                <span>5 SEARCH FOCUS MODES + DEEP RESEARCH</span>
              </div>
              <h3 className="mt-3 text-xl font-semibold text-[#0b1f33]">
                Point search at the web, Reddit, papers, YouTube, or one site.
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Run fast Standard fan-out for instant answers or switch to Deep mode for multi-round cited briefs.
              </p>

              <div className="mt-5 flex flex-wrap gap-1.5" role="tablist" aria-label="Focus mode preview">
                {(Object.keys(FOCUS_PREVIEW) as PreviewKey[]).map((key) => (
                  <Button variant="default" size="sm"
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={focusTab === key}
                    onClick={() => setFocusTab(key)}
                    className={cn(
                      'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-3.5 text-xs font-medium transition-all sm:min-h-[36px]',
                      focusTab === key
                        ? 'bg-primary text-white shadow-xs'
                        : 'border border-[#dce6f4] bg-[#f8fbff] text-[#334155] hover:bg-[#eef4ff]',
                    )}
                  >
                    {FOCUS_PREVIEW[key].label}
                  </Button>
                ))}
              </div>

              <div className="mt-4 rounded-2xl border border-[#e5edf7] bg-[#f8fbff] p-4">
                <p className="text-xs leading-relaxed text-[#334155] sm:text-sm">{activePreview.desc}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {activePreview.sources.map((src) => (
                    <span
                      key={src}
                      className="rounded-full border border-[#d6e2f0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0f3fc4]"
                    >
                      {src}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs lg:col-span-5 sm:p-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <FileUp className="size-4" aria-hidden />
                <span>NO LOGIN WALL FOR FILES</span>
              </div>
              <h3 className="mt-3 text-xl font-semibold text-[#0b1f33]">Upload anything — free.</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Unlike ChatGPT Free, you don&rsquo;t need an account to drop in a PDF, screenshot, spreadsheet, or audio
                clip.
              </p>

              <div className="mt-5 rounded-2xl border border-dashed border-[#b8cef2] bg-[#f8fbff] p-5 text-center">
                <p className="text-xs font-medium text-[#334155]">Drop files right into the composer</p>
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {['PNG', 'JPG', 'PDF', 'MP4', 'WAV', 'MP3', 'CSV', 'TXT'].map((ext) => (
                    <span
                      key={ext}
                      className="rounded-lg border border-[#dce6f4] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0b1f33] shadow-2xs"
                    >
                      {ext}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs lg:col-span-5 sm:p-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Calculator className="size-4" aria-hidden />
                <span>EXACT COMPUTATION</span>
              </div>
              <h3 className="mt-3 text-xl font-semibold text-[#0b1f33]">Zero mental math &amp; live clock.</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Numbers run through a real server-side calculator and every answer knows the exact current date and
                time.
              </p>

              <div className="mt-5 space-y-2.5 rounded-2xl border border-[#e5edf7] bg-[#f8fbff] p-4">
                <div className="flex items-center justify-between text-xs text-[#4b5f73]">
                  <span className="font-mono">$450k · 6.35% · 30yr</span>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                    Exact
                  </span>
                </div>
                <div className="text-2xl font-semibold tracking-tight text-[#0b1f33]">$2,800.18 / mo</div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock className="size-3.5 text-primary" aria-hidden />
                  <span>Live clock &amp; web dates — never stuck on stale cutoffs</span>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-[#dce6f4] bg-white p-6 shadow-xs lg:col-span-7 sm:p-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <InfinityIcon className="size-4" aria-hidden />
                <span>ZERO MESSAGE METERS</span>
              </div>
              <h3 className="mt-3 text-xl font-semibold text-[#0b1f33]">
                Unlimited free. No &ldquo;come back in 4 hours&rdquo; paywalls.
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4b5f73]">
                Free Chat is our open front door. Ask ten questions or two hundred — you will never hit a countdown
                timer or credit meter.
              </p>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-rose-200/70 bg-rose-50/40 p-4">
                  <p className="text-[11px] font-semibold text-rose-700 uppercase">Typical AI chat</p>
                  <p className="mt-1.5 text-sm font-medium text-[#334155]">
                    &ldquo;You&rsquo;ve reached your free limit. Come back in 4 hours.&rdquo;
                  </p>
                </div>
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4">
                  <p className="text-[11px] font-semibold text-emerald-700 uppercase">Transovo Free Chat</p>
                  <p className="mt-1.5 text-sm font-semibold text-[#0b1f33]">
                    Unlimited questions, uploads, and verified citations — $0 forever.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-border/70 bg-background py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">HONEST COMPARISON</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Why people switch their daily search &amp; chat to Transovo.
            </h2>
          </div>

          <div className="mt-8 hidden overflow-hidden rounded-3xl border border-[#dce6f4] bg-white shadow-xs md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#e5edf7] bg-[#f8fbff]">
                  <th className="px-6 py-4 font-semibold text-[#0b1f33]">Capability</th>
                  <th className="bg-[#eef4ff]/70 px-5 py-4 font-semibold text-[#0f3fc4]">Transovo Free Chat</th>
                  <th className="px-5 py-4 font-medium text-[#4b5f73]">ChatGPT Free</th>
                  <th className="px-5 py-4 font-medium text-[#4b5f73]">Perplexity Free</th>
                  <th className="px-5 py-4 font-medium text-[#4b5f73]">Claude Free</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef3fa]">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature} className="hover:bg-[#fbfdff]">
                    <td className="px-6 py-4 font-medium text-[#0b1f33]">{row.feature}</td>
                    <td className="bg-[#eef4ff]/35 px-5 py-4">
                      <CellBadge status={row.transovo} />
                    </td>
                    <td className="px-5 py-4">
                      <CellBadge status={row.chatgpt} />
                    </td>
                    <td className="px-5 py-4">
                      <CellBadge status={row.perplexity} />
                    </td>
                    <td className="px-5 py-4">
                      <CellBadge status={row.claude} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 space-y-3 md:hidden">
            {COMPARISON_ROWS.map((row) => (
              <div key={row.feature} className="rounded-2xl border border-[#dce6f4] bg-white p-4 shadow-2xs">
                <p className="text-sm font-semibold text-[#0b1f33]">{row.feature}</p>
                <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-[#eef4ff]/70 p-2.5">
                    <p className="text-[10px] font-semibold text-[#0f3fc4] uppercase">Transovo</p>
                    <div className="mt-1">
                      <CellBadge status={row.transovo} />
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f8fbff] p-2.5">
                    <p className="text-[10px] font-medium text-slate-500 uppercase">ChatGPT Free</p>
                    <div className="mt-1">
                      <CellBadge status={row.chatgpt} />
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f8fbff] p-2.5">
                    <p className="text-[10px] font-medium text-slate-500 uppercase">Perplexity Free</p>
                    <div className="mt-1">
                      <CellBadge status={row.perplexity} />
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f8fbff] p-2.5">
                    <p className="text-[10px] font-medium text-slate-500 uppercase">Claude Free</p>
                    <div className="mt-1">
                      <CellBadge status={row.claude} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-[#071a33] py-16 text-white lg:py-24">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_65%_50%_at_50%_0%,rgba(22,82,240,0.28),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-sky-300 uppercase">
              WHEN ANSWERS AREN&rsquo;T ENOUGH
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-white sm:text-4xl">
              Chat gives you the answer. Transovo Agent does the work.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-300">
              Keep using Free Chat unlimited forever. When you want AI with its own Linux computer, browser, and
              terminal to research, build files, and execute workflows end-to-end, upgrade to Transovo Agent.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <div className="flex flex-col justify-between rounded-3xl border border-white/15 bg-white/[0.06] p-6 backdrop-blur-sm sm:p-8">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xl font-semibold text-white">Free Chat</h3>
                  <span className="rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                    Always Free
                  </span>
                </div>
                <p className="mt-4 text-3xl font-semibold tracking-tight text-white">
                  $0 <span className="text-sm font-normal text-slate-300">/ forever</span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-slate-200">
                  {[
                    'Unlimited live search-backed chat',
                    'Verified [1] citations with highlighted passages',
                    'Free PDF, image, audio & video uploads',
                    'Exact calculator + 5 Search Focus modes & Deep research',
                  ].map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" aria-hidden />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={hrefs.chat}
                className="mt-7 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#0f3fc4]"
              >
                Start Chatting Free
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>

            <div className="flex flex-col justify-between rounded-3xl border border-sky-400/35 bg-gradient-to-b from-white/[0.1] to-white/[0.04] p-6 backdrop-blur-sm sm:p-8">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-xl font-semibold text-white">
                    <Sparkles className="size-4 text-sky-300" aria-hidden />
                    Transovo Agent
                  </h3>
                  <span className="rounded-full border border-sky-300/30 bg-sky-400/15 px-3 py-1 text-xs font-medium text-sky-200">
                    Placeholder pricing
                  </span>
                </div>
                <p className="mt-4 text-3xl font-semibold tracking-tight text-white">
                  $29 <span className="text-sm font-normal text-slate-300">/ mo (Placeholder)</span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-slate-200">
                  {[
                    'Everything in Free Chat, unlimited',
                    'Dedicated Linux computer, browser & terminal execution',
                    'Parallel subagents & finished PDF, CSV, and code deliverables',
                    'Seamless handoff with Images Studio & Builder',
                  ].map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-sky-300" aria-hidden />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={hrefs.app}
                className="mt-7 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 text-sm font-medium text-white transition-colors hover:bg-white/20"
              >
                Explore Transovo Agent
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
