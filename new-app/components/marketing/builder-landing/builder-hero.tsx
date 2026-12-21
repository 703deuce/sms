'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ArrowRight, Check, RefreshCw, Sparkles, Zap } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { sendFunnelEvent } from '@/lib/marketing-funnel'
import { HarborEyebrow } from '../shared/harbor-primitives'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

type ProjectType = 'website' | 'saas' | 'booking' | 'store' | '3d'
type BuildMode = 'plan' | 'fast'

const PROJECT_TYPES: {
  id: ProjectType
  label: string
  placeholder: string
  chips: { label: string; prompt: string }[]
}[] = [
  {
    id: 'saas',
    label: 'SaaS App',
    placeholder:
      'Build a SaaS operations dashboard for a logistics team with a left sidebar, live shipments table, and KPI cards…',
    chips: [
      {
        label: 'Logistics SaaS dashboard (left sidebar)',
        prompt: 'Build a SaaS operations dashboard for a logistics team with a left sidebar, KPI cards, and shipments table',
      },
      {
        label: 'Field sales pipeline web app',
        prompt: 'Build a left-sidebar SaaS pipeline web app with deal stages, activity drawer, and team filters',
      },
      {
        label: 'Subscription analytics console',
        prompt: 'Build a clean Harbor-light SaaS analytics dashboard with left sidebar navigation, MRR charts, and cohort table',
      },
      {
        label: 'Client portal & project tracker',
        prompt: 'Build a client project portal web app with left sidebar, milestone progress, and file deliverables',
      },
    ],
  },
  {
    id: 'website',
    label: 'Website',
    placeholder:
      'Build an editorial website for a boutique coffee roastery with menu, origin story, and wholesale inquiry…',
    chips: [
      {
        label: 'Boutique coffee roastery website',
        prompt: 'Build an editorial website for a boutique coffee roastery with menu, story, and wholesale inquiry',
      },
      {
        label: 'Architecture studio portfolio',
        prompt: 'Build a minimalist architecture studio website with featured projects, studio ethos, and contact page',
      },
      {
        label: 'B2B product launch landing page',
        prompt: 'Build a high-craft B2B SaaS launch website with interactive feature showcase, comparison, and pricing',
      },
      {
        label: 'Local plumbing & emergency service site',
        prompt: 'Build a trustworthy local plumbing website with service areas, upfront pricing, and instant quote request',
      },
    ],
  },
  {
    id: 'booking',
    label: 'Booking Site',
    placeholder:
      'Build a modern dental studio website with service grid, provider bios, and interactive appointment booking…',
    chips: [
      {
        label: 'Clearline dental studio & booking',
        prompt: 'Build a modern dental studio website with service cards, provider bios, and appointment booking flow',
      },
      {
        label: 'Boutique fitness studio class booking',
        prompt: 'Build a boutique pilates studio site with class schedule, instructor profiles, and booking checkout',
      },
      {
        label: 'Private chef & event inquiry site',
        prompt: 'Build a private chef website with seasonal tasting menus, gallery, and date availability booking',
      },
      {
        label: 'Auto detailing package scheduler',
        prompt: 'Build a mobile auto detailing website with package comparison and online time-slot booking',
      },
    ],
  },
  {
    id: 'store',
    label: 'Online Store',
    placeholder:
      'Build a minimalist DTC audio storefront with product grid, color swatches, and slide-out cart drawer…',
    chips: [
      {
        label: 'Minimalist DTC audio storefront',
        prompt: 'Build a minimalist DTC audio online store with product grid, specs, and slide-out cart drawer',
      },
      {
        label: 'Artisan ceramics shop & lookbook',
        prompt: 'Build a warm editorial ceramics online store with collection filters and cart summary',
      },
      {
        label: 'Specialty matcha subscription store',
        prompt: 'Build a clean matcha DTC store with bundle builder, tasting notes, and subscription toggle',
      },
      {
        label: 'Everyday carry backpack store',
        prompt: 'Build a high-craft carry goods storefront with comparison matrix, reviews, and cart drawer',
      },
    ],
  },
  {
    id: '3d',
    label: '3D Showcase',
    placeholder:
      'Build an interactive 3D product showcase landing page with smooth camera presets and feature callouts…',
    chips: [
      {
        label: 'Interactive 3D product launch site',
        prompt: 'Build an interactive 3D WebGL hardware showcase website with feature callouts and preorder CTA',
      },
      {
        label: '3D architectural villa walkthrough',
        prompt: 'Build an interactive 3D architectural studio showcase with material presets and inquiry form',
      },
      {
        label: 'Spatial creative agency portfolio',
        prompt: 'Build an interactive 3D creative studio website with smooth hero scene and case study grid',
      },
      {
        label: 'Interactive 3D sneaker drop page',
        prompt: 'Build a 3D sneaker launch showcase with colorway switcher, sizing selector, and waitlist',
      },
    ],
  },
]

export function BuilderLandingHero() {
  const router = useRouter()
  const [projectType, setProjectType] = useState<ProjectType>('saas')
  const [mode, setMode] = useState<BuildMode>('plan')
  const [prompt, setPrompt] = useState('')
  const [shuffleOffset, setShuffleOffset] = useState(0)

  useEffect(() => {
    sendFunnelEvent({ event: 'builder_lp_view', page: '/builder', src: 'builder-hero' })
  }, [])

  const currentType = PROJECT_TYPES.find((t) => t.id === projectType) ?? PROJECT_TYPES[0]
  const orderedChips = currentType.chips.map((_, i, arr) => arr[(i + shuffleOffset) % arr.length])

  const launch = (overridePrompt?: string) => {
    const text = (overridePrompt ?? prompt).trim()
    const params = new URLSearchParams({
      mode,
      type: projectType,
      src: 'lp-builder-hero',
    })
    if (text) params.set('prompt', text)
    sendFunnelEvent({ event: 'builder_lp_prompt_submit', page: '/builder', src: 'builder-hero', mode: mode === 'plan' ? 'plan' : 'fast' })
    router.push('/app/agent-lab/builder?' + params.toString())
  }

  return (
    <section
      id="builder-hero-sentinel"
      className="relative overflow-hidden border-b border-border/70 bg-background"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_75%_55%_at_50%_-10%,rgba(22,82,240,0.12),rgba(14,165,233,0.05)_48%,transparent_75%)]"
      />

      <div className="relative mx-auto max-w-4xl px-4 pt-12 pb-14 text-center sm:px-8 sm:pt-16 sm:pb-16">
        <HarborEyebrow pulse>
          Transovo Builder · Live preview on *.sites.transovo.ai
        </HarborEyebrow>

        <h1 className="mx-auto mt-5 max-w-3xl text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.03em] text-[#0b1f33] sm:text-5xl lg:text-[3.4rem]">
          Design &amp; ship real websites and SaaS apps from a prompt.
        </h1>

        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[#4b5f73] sm:text-lg">
          Get a responsive website or true left-sidebar SaaS web app on a live URL in minutes — zero credit-burning
          debug loops. Love the design? Wire built-in DB, APIs, and auth in one click.
        </p>

        {/* Project-Type Pills */}
        <div
          className="mt-7 flex flex-wrap items-center justify-center gap-1.5"
          role="tablist"
          aria-label="Choose project type"
        >
          {PROJECT_TYPES.map((t) => (
            <Button variant="outline" size="sm"
              key={t.id}
              type="button"
              role="tab"
              aria-selected={projectType === t.id}
              onClick={() => {
                setProjectType(t.id)
                setShuffleOffset(0)
              }}
              className={cn(
                'inline-flex min-h-[44px] items-center rounded-full px-4 text-xs font-medium transition-all sm:min-h-[38px] sm:text-sm',
                projectType === t.id
                  ? 'bg-[#0b1f33] text-white shadow-xs'
                  : 'border border-[#dce6f4] bg-white text-[#334155] hover:bg-[#eef4ff] hover:text-[#0b1f33]',
              )}
            >
              {t.label}
            </Button>
          ))}
        </div>

        {/* Interactive Prompt Box */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            launch()
          }}
          className="mx-auto mt-4 max-w-[760px] rounded-2xl border border-[#d6e2f0] bg-white p-3 text-left shadow-[0_20px_50px_-18px_rgba(11,31,51,0.16)] transition-shadow focus-within:border-primary/50 focus-within:shadow-[0_24px_60px_-18px_rgba(22,82,240,0.2)] sm:p-4"
        >
          <label htmlFor="builder-hero-prompt" className="sr-only">
            Describe the website or SaaS web app you want to build
          </label>
          <Textarea
            id="builder-hero-prompt"
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault()
                launch()
              }
            }}
            placeholder={currentType.placeholder}
            className="w-full resize-none border-0 bg-transparent px-2 py-1.5 text-base text-[#0b1f33] placeholder:text-slate-400 focus:outline-none sm:text-[1.03rem] border-0 bg-transparent shadow-none focus-visible:ring-0"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#eef3fa] pt-3">
            <div
              className="inline-flex items-center rounded-full border border-[#dce6f4] bg-[#f8fbff] p-0.5"
              role="group"
              aria-label="Build mode"
            >
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => setMode('plan')}
                aria-pressed={mode === 'plan'}
                className={cn(
                  'inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all sm:min-h-[34px]',
                  mode === 'plan'
                    ? 'bg-white text-[#0b1f33] shadow-xs'
                    : 'text-[#4b5f73] hover:text-[#0b1f33]',
                )}
              >
                <Sparkles className="size-3.5 text-primary" aria-hidden />
                Plan first
              </Button>
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => setMode('fast')}
                aria-pressed={mode === 'fast'}
                className={cn(
                  'inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all sm:min-h-[34px]',
                  mode === 'fast'
                    ? 'bg-white text-[#0b1f33] shadow-xs'
                    : 'text-[#4b5f73] hover:text-[#0b1f33]',
                )}
              >
                <Zap className="size-3.5 text-amber-500" aria-hidden />
                Build fast
              </Button>
            </div>

            <Button variant="default"
              type="submit"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md sm:w-auto"
            >
              <span>Start building</span>
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          </div>
        </form>

        {/* 4 Concrete Starter Chips + Shuffle */}
        <div className="mx-auto mt-4 max-w-[760px]">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {orderedChips.map((chip) => {
              const href =
                '/app/agent-lab/builder?' +
                new URLSearchParams({
                  prompt: chip.prompt,
                  mode,
                  type: projectType,
                  src: 'lp-builder-chip',
                }).toString()
              return (
                <Link
                  key={chip.label}
                  href={href}
                  className="group flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[#e2ebf5] bg-white/95 px-3.5 py-2 text-left text-xs font-medium text-[#334155] shadow-2xs transition-all hover:border-primary/40 hover:bg-[#f8fbff] hover:text-[#0b1f33]"
                >
                  <span className="truncate">{chip.label}</span>
                  <ArrowRight
                    className="size-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden
                  />
                </Link>
              )
            })}
          </div>
          <div className="mt-2.5 flex justify-end">
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => setShuffleOffset((v) => (v + 1) % currentType.chips.length)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[#4b5f73] transition-colors hover:bg-muted hover:text-[#0b1f33] sm:min-h-[34px]"
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Shuffle ideas
            </Button>
          </div>
        </div>

        {/* Zero-Friction Trust Line */}
        <ul className="mx-auto mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-[#4b5f73] sm:text-sm">
          {[
            'No login required to try',
            'Instant *.sites.transovo.ai preview',
            '1-click live publish & clean ZIP export',
          ].map((item) => (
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
