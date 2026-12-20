'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowRight, LayoutPanelLeft, Monitor, Smartphone } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { hrefs } from '../links'
import { HarborBrowserFrame, HarborPointList } from '../shared/harbor-primitives'
import { Button } from '@/components/ui/button'

const BULLETS = [
  'Design-first: clean responsive pages and checked links before backend code',
  'SaaS & web apps always get a real left sidebar menu',
  'Hand off to add databases, forms, APIs, and automations when you’re ready',
] as const

const STARTER_CHIPS = [
  {
    label: 'Logistics SaaS dashboard',
    prompt: 'Build a SaaS logistics dashboard with a left sidebar, live shipments table, and KPI cards',
  },
  {
    label: 'Local service & booking site',
    prompt: 'Build a local service & appointment booking website with upfront pricing and calendar slots',
  },
  {
    label: 'Boutique online store',
    prompt: 'Build a minimalist DTC boutique online store with product grid and slide-out cart drawer',
  },
] as const

export function HomeBuilderShowcase() {
  const [tab, setTab] = useState<'saas' | 'website'>('saas')
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop')

  return (
    <section id="builder" className="border-b border-border/70 bg-muted/50 py-16 lg:py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-8 lg:grid-cols-12">
        {/* Copy Column — FIRST on mobile, RIGHT on desktop */}
        <div className="order-1 lg:order-2 lg:col-span-5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
            <LayoutPanelLeft className="size-3.5" aria-hidden />
            TRANSOVO BUILDER
          </p>
          <h2 className="mt-3 text-3xl font-light tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
            Websites and SaaS apps with real craft — <span className="font-medium">live in minutes.</span>
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#4b5f73]">
            Describe what you need and Builder designs clickable websites and real left-sidebar SaaS app shells on a
            live <code className="font-mono text-xs text-[#0b1f33]">*.sites.transovo.ai</code> link. Love it? Hand it
            to Transovo Agent in one click to wire the backend.
          </p>

          <HarborPointList items={BULLETS} className="mt-6" />

          <div className="mt-6 flex flex-wrap gap-2">
            {STARTER_CHIPS.map((chip) => (
              <Link
                key={chip.label}
                href={
                  '/app/agent-lab/builder?' +
                  new URLSearchParams({ prompt: chip.prompt, src: 'home-builder' }).toString()
                }
                className="inline-flex min-h-[44px] items-center rounded-full border border-[#dce6f4] bg-white px-3.5 text-xs font-medium text-[#334155] transition-colors hover:border-primary/40 hover:bg-[#eef4ff] hover:text-[#0f3fc4] sm:min-h-[36px]"
              >
                {chip.label}
              </Link>
            ))}
          </div>

          <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <Link
              href="/app/agent-lab/builder?src=home-builder"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] hover:shadow-md"
            >
              Start building free
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link
              href={hrefs.builder}
              className="inline-flex min-h-[46px] items-center justify-center rounded-full border border-[#dce6f4] bg-white px-5 text-sm font-medium text-[#0b1f33] transition-colors hover:bg-muted"
            >
              Explore Builder
            </Link>
          </div>
        </div>

        {/* Interactive Showcase Frame — SECOND on mobile, LEFT on desktop */}
        <div className="order-2 min-w-0 lg:order-1 lg:col-span-7">
          <div className="rounded-3xl border border-[#dce6f4] bg-white p-3 shadow-[0_20px_50px_-22px_rgba(11,31,51,0.14)] sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div
                className="inline-flex rounded-full border border-[#dce6f4] bg-[#f8fbff] p-0.5"
                role="tablist"
                aria-label="Preview type"
              >
                <Button variant="ghost" size="sm"
                  type="button"
                  role="tab"
                  aria-selected={tab === 'saas'}
                  onClick={() => setTab('saas')}
                  className={cn(
                    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-3.5 text-xs font-medium transition-all sm:min-h-[34px]',
                    tab === 'saas' ? 'bg-white text-[#0b1f33] shadow-xs' : 'text-[#4b5f73] hover:text-[#0b1f33]',
                  )}
                >
                  SaaS App
                </Button>
                <Button variant="ghost" size="sm"
                  type="button"
                  role="tab"
                  aria-selected={tab === 'website'}
                  onClick={() => setTab('website')}
                  className={cn(
                    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-3.5 text-xs font-medium transition-all sm:min-h-[34px]',
                    tab === 'website' ? 'bg-white text-[#0b1f33] shadow-xs' : 'text-[#4b5f73] hover:text-[#0b1f33]',
                  )}
                >
                  Website
                </Button>
              </div>

              <div
                className="inline-flex rounded-full border border-[#dce6f4] bg-[#f8fbff] p-0.5"
                role="group"
                aria-label="Preview viewport"
              >
                <Button variant="ghost" size="sm"
                  type="button"
                  onClick={() => setViewport('desktop')}
                  aria-pressed={viewport === 'desktop'}
                  className={cn(
                    'inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 text-xs font-medium transition-all sm:min-h-[34px]',
                    viewport === 'desktop' ? 'bg-white text-[#0b1f33] shadow-xs' : 'text-[#4b5f73]',
                  )}
                >
                  <Monitor className="size-3.5" aria-hidden />
                  Desktop
                </Button>
                <Button variant="ghost" size="sm"
                  type="button"
                  onClick={() => setViewport('mobile')}
                  aria-pressed={viewport === 'mobile'}
                  className={cn(
                    'inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 text-xs font-medium transition-all sm:min-h-[34px]',
                    viewport === 'mobile' ? 'bg-white text-[#0b1f33] shadow-xs' : 'text-[#4b5f73]',
                  )}
                >
                  <Smartphone className="size-3.5" aria-hidden />
                  Mobile
                </Button>
              </div>
            </div>

            <div className={cn('@container mx-auto transition-all duration-300', viewport === 'mobile' ? 'max-w-[330px]' : 'w-full')}>
              <HarborBrowserFrame
                url={tab === 'saas' ? 'northwind.sites.transovo.ai' : 'atelier.sites.transovo.ai'}
                badge={tab === 'saas' ? 'Left Sidebar' : 'Responsive'}
                badgeClassName="@max-[439px]:!hidden"
              >
                {tab === 'saas' ? (
                  <div className="flex min-h-[250px] min-w-0 bg-[#f8fbff]" data-home-saas-mock>
                    {/* Left sidebar ALWAYS visible even on 390px mobile */}
                    <div className="flex w-[4.75rem] shrink-0 flex-col justify-between border-r border-[#e5edf7] bg-white p-1.5 @min-[440px]:w-36 @min-[440px]:p-3.5">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="size-2.5 rounded-sm bg-primary" aria-hidden />
                          <span className="whitespace-nowrap text-[10px] font-bold text-[#0b1f33] @min-[440px]:text-xs">Northwind</span>
                        </div>
                        {['Overview', 'Shipments', 'Fleet', 'Invoices', 'Settings'].map((item, i) => (
                          <div
                            key={item}
                            className={cn(
                              'whitespace-nowrap rounded-md px-1 py-1 text-[10px] font-medium @min-[440px]:px-2 @min-[440px]:text-xs',
                              i === 0 ? 'bg-[#eef4ff] text-[#0f3fc4]' : 'text-slate-500',
                            )}
                          >
                            {item}
                          </div>
                        ))}
                      </div>
                      <span className="text-[9px] font-semibold text-emerald-700 @min-[440px]:text-[10px]">● Live</span>
                    </div>

                    <div className="min-w-0 flex-1 p-2 @min-[440px]:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0b1f33] @min-[440px]:text-sm">Operations Overview</p>
                          <p className="text-[11px] text-muted-foreground">Live route metrics</p>
                        </div>
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-primary px-2 py-1 text-[10px] font-semibold text-white @min-[440px]:px-2.5">
                          + New Order
                        </span>
                      </div>
                      <div className="mt-4 grid grid-cols-3 gap-1 @min-[440px]:gap-2">
                        {[
                          { label: 'Active', val: '148' },
                          { label: 'On-time', val: '99.2%' },
                          { label: 'Revenue', val: '$84.2k' },
                        ].map((k) => (
                          <div key={k.label} className="min-w-0 rounded-lg border border-[#e5edf7] bg-white p-1.5 @min-[440px]:rounded-xl @min-[440px]:p-2.5">
                            <p className="text-[10px] text-muted-foreground">{k.label}</p>
                            <p className="mt-0.5 whitespace-nowrap text-[11px] font-bold text-[#0b1f33] @min-[440px]:text-sm">{k.val}</p>
                          </div>
                        ))}
                      </div>
                      <div className="mt-3 space-y-2 rounded-xl border border-[#e5edf7] bg-white p-2 @min-[440px]:p-3">
                        {['ORD-4821 · Seattle → Austin', 'ORD-4822 · Denver → Chicago', 'ORD-4823 · Miami → Atlanta'].map(
                          (row) => (
                            <div key={row} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] @min-[440px]:text-[11px]">
                              <span className="whitespace-nowrap font-medium text-[#334155]">{row}</span>
                              <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                In transit
                              </span>
                            </div>
                          ),
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="min-h-[250px] bg-gradient-to-br from-[#f8fbff] via-white to-[#eef4ff]/60 p-4 @min-[440px]:p-6" data-home-website-mock>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[#e5edf7] pb-3">
                      <span className="text-sm font-bold text-[#0b1f33]">Atelier Roasters</span>
                      <div className="flex items-center gap-3 text-xs text-slate-600">
                        <span>Menu</span>
                        <span>Story</span>
                        <span className="rounded-full bg-[#0b1f33] px-3 py-1 font-medium text-white">Order</span>
                      </div>
                    </div>
                    <div className="mt-5 max-w-md">
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        Roasted weekly in Portland
                      </span>
                      <h3 className="mt-3 text-xl font-semibold text-[#0b1f33] @min-[440px]:text-2xl">
                        Single-origin beans shipped 24 hours after roast.
                      </h3>
                      <p className="mt-2 text-xs leading-relaxed text-[#4b5f73] @min-[440px]:text-sm">
                        Explore seasonal lots, wholesale cafe partnerships, and recurring home subscriptions.
                      </p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <span className="rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-white">
                          Shop Seasonal Lots
                        </span>
                        <span className="rounded-full border border-[#dce6f4] bg-white px-4 py-1.5 text-xs font-medium text-[#0b1f33]">
                          Wholesale
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </HarborBrowserFrame>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
