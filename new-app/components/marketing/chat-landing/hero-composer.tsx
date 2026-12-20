'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ArrowRight, Check, Globe, GraduationCap, MessageSquareText, Play, Sparkles } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { HarborEyebrow } from '../shared/harbor-primitives'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

type FocusMode = 'web' | 'discussions' | 'academic' | 'videos'
type DepthMode = 'standard' | 'deep'

const FOCUS_OPTIONS: { id: FocusMode; label: string; icon: typeof Globe }[] = [
  { id: 'web', label: 'Web', icon: Globe },
  { id: 'discussions', label: 'Discussions', icon: MessageSquareText },
  { id: 'academic', label: 'Academic', icon: GraduationCap },
  { id: 'videos', label: 'Videos', icon: Play },
]

const EXAMPLE_PROMPTS: { label: string; q: string; focus: FocusMode; depth: DepthMode }[] = [
  {
    label: 'Compare Stripe vs Adyen fees in 2026',
    q: 'Compare Stripe vs Adyen fees in 2026',
    focus: 'web',
    depth: 'standard',
  },
  {
    label: 'Summarize top Reddit takes on M4 Mac Mini',
    q: 'Summarize top Reddit takes on M4 Mac Mini',
    focus: 'discussions',
    depth: 'standard',
  },
  {
    label: 'Find key timestamps from latest AI keynote',
    q: 'Find key timestamps from latest AI keynote',
    focus: 'videos',
    depth: 'standard',
  },
  {
    label: 'Calculate payment on $450k at 6.35% for 30 yrs',
    q: 'Calculate monthly payment on $450,000 at 6.35% for 30 years',
    focus: 'web',
    depth: 'standard',
  },
]

const TRUST_ITEMS = [
  'No sign-up required',
  'Upload PDFs, images, audio & video free',
  'Highlighted source proof',
  'Unlimited messages',
] as const

export function ChatLandingHero() {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [focus, setFocus] = useState<FocusMode>('web')
  const [depth, setDepth] = useState<DepthMode>('standard')

  const launch = (text?: string, overrideFocus?: FocusMode, overrideDepth?: DepthMode) => {
    const q = (text ?? query).trim()
    const f = overrideFocus ?? focus
    const d = overrideDepth ?? depth
    if (!q) {
      router.push('/chat?src=lp-chat-hero')
      return
    }
    const params = new URLSearchParams({
      q,
      focus: f,
      depth: d,
      src: 'lp-chat-hero',
    })
    router.push('/chat?' + params.toString())
  }

  return (
    <section
      id="chat-hero-sentinel"
      className="relative overflow-hidden border-b border-border/70 bg-background"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_75%_55%_at_50%_-10%,rgba(22,82,240,0.12),rgba(56,189,248,0.06)_48%,transparent_75%)]"
      />

      <div className="relative mx-auto max-w-4xl px-4 pt-12 pb-16 text-center sm:px-8 sm:pt-16 sm:pb-20">
        <HarborEyebrow pulse>
          Free forever · No sign-up · Unlimited cited answers
        </HarborEyebrow>

        <h1 className="mx-auto mt-6 max-w-3xl text-[2.15rem] font-semibold leading-[1.08] tracking-[-0.03em] text-[#0b1f33] sm:text-5xl lg:text-[3.4rem]">
          Ask anything. Verify every source in one click.
        </h1>

        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[#4b5f73] sm:text-lg">
          Live web search, exact highlighted source passages, YouTube transcript quotes, file uploads, and real math —
          100% free with no account or message limits.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            launch()
          }}
          className="mx-auto mt-8 max-w-[760px] rounded-2xl border border-[#d6e2f0] bg-white p-3 text-left shadow-[0_20px_50px_-18px_rgba(11,31,51,0.16)] transition-shadow focus-within:border-primary/50 focus-within:shadow-[0_24px_60px_-18px_rgba(22,82,240,0.2)] sm:p-4"
        >
          <label htmlFor="free-chat-hero-input" className="sr-only">
            Ask Transovo Free Chat anything
          </label>
          <Textarea
            id="free-chat-hero-input"
            rows={2}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                launch()
              }
            }}
            placeholder="Ask anything — compare pricing, check today's news, analyze a PDF or YouTube video…"
            className="w-full resize-none border-0 bg-transparent px-2 py-1.5 text-base text-[#0b1f33] placeholder:text-slate-400 focus:outline-none sm:text-[1.05rem] border-0 bg-transparent shadow-none focus-visible:ring-0"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#eef3fa] pt-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Search focus mode">
              {FOCUS_OPTIONS.map((opt) => {
                const Icon = opt.icon
                const active = focus === opt.id
                return (
                  <Button variant="ghost" size="sm"
                    key={opt.id}
                    type="button"
                    onClick={() => setFocus(opt.id)}
                    aria-pressed={active}
                    className={cn(
                      'inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all sm:min-h-[36px]',
                      active
                        ? 'bg-[#eef4ff] text-[#0f3fc4] ring-1 ring-[#c7dcff]'
                        : 'text-[#4b5f73] hover:bg-muted hover:text-[#0b1f33]',
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden />
                    {opt.label}
                  </Button>
                )
              })}
            </div>

            <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
              <div
                className="inline-flex items-center rounded-full border border-[#dce6f4] bg-[#f8fbff] p-0.5"
                role="group"
                aria-label="Research depth"
              >
                {(['standard', 'deep'] as const).map((mode) => (
                  <Button variant="ghost" size="sm"
                    key={mode}
                    type="button"
                    onClick={() => setDepth(mode)}
                    aria-pressed={depth === mode}
                    className={cn(
                      'inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 text-xs font-medium capitalize transition-all sm:min-h-[34px]',
                      depth === mode
                        ? 'bg-white text-[#0b1f33] shadow-xs'
                        : 'text-[#4b5f73] hover:text-[#0b1f33]',
                    )}
                  >
                    {mode === 'deep' ? <Sparkles className="size-3 text-primary" aria-hidden /> : null}
                    {mode}
                  </Button>
                ))}
              </div>

              <Button variant="default"
                type="submit"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md active:translate-y-px"
              >
                <span>Ask Free</span>
                <ArrowRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        </form>

        <div className="mx-auto mt-5 grid max-w-[760px] grid-cols-1 gap-2 sm:grid-cols-2">
          {EXAMPLE_PROMPTS.map((item) => {
            const href =
              '/chat?' +
              new URLSearchParams({
                q: item.q,
                focus: item.focus,
                depth: item.depth,
                src: 'lp-chat-chip',
              }).toString()
            return (
              <Link
                key={item.label}
                href={href}
                className="group flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[#e2ebf5] bg-white/90 px-3.5 py-2 text-left text-xs font-medium text-[#334155] shadow-2xs transition-all hover:border-primary/40 hover:bg-[#f8fbff] hover:text-[#0b1f33] sm:text-[13px]"
              >
                <span className="truncate">{item.label}</span>
                <ArrowRight
                  className="size-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden
                />
              </Link>
            )
          })}
        </div>

        <ul className="mx-auto mt-7 flex max-w-3xl flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-[#4b5f73] sm:text-sm">
          {TRUST_ITEMS.map((item) => (
            <li key={item} className="inline-flex items-center gap-1.5">
              <Check className="size-4 text-emerald-600" aria-hidden />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
