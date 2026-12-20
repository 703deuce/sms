'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { ArrowRight, Check, Image as ImageIcon, LayoutPanelLeft, MessageSquareText } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { HarborEyebrow, StickyMobileCta } from '../shared/harbor-primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type HeroMode = 'chat' | 'images' | 'builder'

const MODES: {
  id: HeroMode
  label: string
  badge: string
  placeholder: string
  submitLabel: string
  icon: typeof MessageSquareText
}[] = [
  {
    id: 'chat',
    label: 'Chat',
    badge: 'Free',
    placeholder: 'Ask anything — get cited answers free…',
    submitLabel: 'Ask free',
    icon: MessageSquareText,
  },
  {
    id: 'images',
    label: 'Images',
    badge: 'Free',
    placeholder: 'Describe an image, logo, or transparent PNG to create…',
    submitLabel: 'Create free',
    icon: ImageIcon,
  },
  {
    id: 'builder',
    label: 'Builder',
    badge: 'Free',
    placeholder: 'Describe a website or SaaS web app to build…',
    submitLabel: 'Build free',
    icon: LayoutPanelLeft,
  },
]

const STARTER_CHIPS: { mode: HeroMode; label: string; prompt: string; tag: string }[] = [
  {
    mode: 'chat',
    label: 'Compare Stripe vs Adyen',
    prompt: 'Compare Stripe vs Adyen fees in 2026',
    tag: 'Chat',
  },
  {
    mode: 'images',
    label: 'Minimalist product hero shot',
    prompt: 'Minimalist crystal perfume bottle on warm travertine plinth in golden studio light',
    tag: 'Images',
  },
  {
    mode: 'builder',
    label: 'SaaS pricing dashboard',
    prompt: 'Build a Harbor-light SaaS analytics dashboard with a left sidebar, KPI cards, and pricing table',
    tag: 'Builder',
  },
]

export function HomeHeroComposer() {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<HeroMode>('chat')
  const [text, setText] = useState('')

  const active = MODES.find((m) => m.id === mode) ?? MODES[0]

  const navigateWith = (targetMode: HeroMode, value: string, src: string) => {
    const clean = value.trim()
    if (!clean) {
      inputRef.current?.focus()
      return
    }
    if (targetMode === 'chat') {
      router.push('/chat?' + new URLSearchParams({ q: clean, src }).toString())
      return
    }
    if (targetMode === 'images') {
      router.push('/images?' + new URLSearchParams({ prompt: clean, autorun: '1', src }).toString())
      return
    }
    router.push('/app/agent-lab/builder?' + new URLSearchParams({ prompt: clean, src }).toString())
  }

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % MODES.length : (idx - 1 + MODES.length) % MODES.length
      setMode(MODES[nextIdx].id)
      inputRef.current?.focus()
    }
  }

  return (
    <>
      <section
        id="home-hero-sentinel"
        className="relative overflow-hidden border-b border-border/70 bg-background"
      >
        {/* Soft radial Harbor blue mist — no diagonal ribbon */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_75%_55%_at_50%_-10%,rgba(22,82,240,0.12),rgba(56,189,248,0.06)_48%,transparent_75%)]"
        />

        <div className="relative mx-auto max-w-4xl px-4 pt-10 pb-14 text-center sm:px-8 sm:pt-16 sm:pb-20">
          <HarborEyebrow pulse>Free Chat · Free Images · Builder</HarborEyebrow>

          <h1 className="mx-auto mt-5 max-w-3xl text-[2.3rem] font-light leading-[1.08] tracking-[-0.035em] text-[#0b1f33] sm:text-5xl lg:text-[3.75rem]">
            Ask anything free. <span className="font-medium">Make images. Build sites.</span>
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[#4b5f73] sm:text-lg">
            Start with free, search-backed chat and verified citations — or switch to Images or Builder in one click. No
            sign-up.
          </p>

          {/* Centered Interactive Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              navigateWith(mode, text, 'home-hero')
            }}
            className="mx-auto mt-7 max-w-[760px] rounded-2xl border border-[#d6e2f0] bg-white p-3 text-left shadow-[0_22px_55px_-20px_rgba(11,31,51,0.18)] transition-shadow focus-within:border-primary/50 focus-within:shadow-[0_24px_60px_-18px_rgba(22,82,240,0.22)] sm:p-4"
          >
            {/* Segmented Mode Switcher */}
            <div
              role="tablist"
              aria-label="Choose Transovo product"
              className="grid w-full min-w-0 grid-cols-3 gap-1 rounded-xl bg-[#f4f8fe] p-1"
            >
              {MODES.map((m, idx) => {
                const Icon = m.icon
                const selected = mode === m.id
                return (
                  <Button variant="ghost" size="sm"
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      setMode(m.id)
                      inputRef.current?.focus()
                    }}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={cn(
                      'inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1 rounded-lg px-1 text-xs font-medium whitespace-nowrap transition-all min-[360px]:gap-1.5 sm:min-h-[38px] sm:gap-1.5 sm:px-3.5 sm:text-sm',
                      selected
                        ? 'bg-white text-[#0b1f33] shadow-xs'
                        : 'text-[#4b5f73] hover:text-[#0b1f33]',
                    )}
                  >
                    <Icon className={cn('size-4 shrink-0', selected ? 'text-primary' : 'text-slate-400')} aria-hidden />
                    <span>{m.label}</span>
                    <span
                      className={cn(
                        'hidden shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold min-[360px]:inline-flex',
                        selected ? 'bg-[#eef4ff] text-[#0f3fc4]' : 'bg-white/70 text-slate-500',
                      )}
                    >
                      {m.badge}
                    </span>
                  </Button>
                )
              })}
            </div>

            {/* Input + Submit Row */}
            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <label htmlFor="home-hero-input" className="sr-only">
                {active.placeholder}
              </label>
              <Input
                ref={inputRef}
                id="home-hero-input"
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={active.placeholder}
                className="min-h-[48px] flex-1 rounded-xl border border-transparent bg-transparent px-3 text-base text-[#0b1f33] placeholder:text-slate-400 focus:outline-none border-0 shadow-none focus-visible:ring-0"
              />
              <Button variant="default"
                type="submit"
                className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md active:translate-y-px"
              >
                <span>{active.submitLabel}</span>
                <ArrowRight className="size-4" aria-hidden />
              </Button>
            </div>
          </form>

          {/* 3 Starter Chips (1 per product) */}
          <div className="mx-auto mt-4 flex max-w-[760px] flex-wrap items-center justify-center gap-2">
            {STARTER_CHIPS.map((chip) => (
              <Button variant="outline" size="sm"
                key={chip.label}
                type="button"
                onClick={() => {
                  setMode(chip.mode)
                  setText(chip.prompt)
                  navigateWith(chip.mode, chip.prompt, 'home-hero-chip')
                }}
                className="group inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#dce6f4] bg-white px-4 text-xs font-medium text-[#334155] shadow-2xs transition-all hover:border-primary/40 hover:bg-[#f8fbff] hover:text-[#0b1f33] sm:text-[13px]"
              >
                <span className="rounded-full bg-[#eef4ff] px-2 py-0.5 text-[10px] font-semibold text-[#0f3fc4]">
                  {chip.tag}
                </span>
                <span>{chip.label}</span>
                <ArrowRight
                  className="size-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden
                />
              </Button>
            ))}
          </div>

          {/* Quiet Trust Line */}
          <ul className="mx-auto mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs font-medium text-[#4b5f73] sm:text-sm">
            {['Free forever', 'No sign-up', 'Cited sources'].map((item) => (
              <li key={item} className="inline-flex items-center gap-1.5">
                <Check className="size-4 text-emerald-600" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <StickyMobileCta
        heroSentinelId="home-hero-sentinel"
        label="Ask anything free"
        onClick={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' })
          setTimeout(() => inputRef.current?.focus(), 250)
        }}
      />
    </>
  )
}
