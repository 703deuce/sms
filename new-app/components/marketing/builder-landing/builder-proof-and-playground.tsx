'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowRight, CheckCircle2, Monitor, MousePointerClick, Smartphone, Sparkles } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { HarborBrowserFrame } from '../shared/harbor-primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type ShowcaseCategory = 'all' | 'saas' | 'website' | 'booking' | 'store' | '3d'

interface ShowcaseApp {
  id: string
  name: string
  subdomain: string
  category: Exclude<ShowcaseCategory, 'all'>
  badge: string
  prompt: string
  accent: string
  isSidebarApp?: boolean
  metrics?: [string, string, string]
}

const SHOWCASE_APPS: ShowcaseApp[] = [
  {
    id: 'fleetpulse',
    name: 'FleetPulse Logistics SaaS',
    subdomain: 'fleetpulse.sites.transovo.ai',
    category: 'saas',
    badge: 'SaaS App · Left Sidebar',
    prompt: 'Build a SaaS logistics operations dashboard with left sidebar, live shipments table, and KPI cards',
    accent: '#1652f0',
    isSidebarApp: true,
    metrics: ['148 Active', '99.2% On-time', '$84.2k'],
  },
  {
    id: 'atelier',
    name: 'Atelier Roasters',
    subdomain: 'atelier.sites.transovo.ai',
    category: 'website',
    badge: 'Website',
    prompt: 'Build an editorial specialty coffee roastery website with origin story, menu, and wholesale form',
    accent: '#b45309',
  },
  {
    id: 'clearline',
    name: 'Clearline Dental Booking',
    subdomain: 'clearline.sites.transovo.ai',
    category: 'booking',
    badge: 'Booking Site',
    prompt: 'Build a modern dental studio website with service grid, provider bios, and online booking',
    accent: '#0284c7',
  },
  {
    id: 'kova',
    name: 'Kova Audio Store',
    subdomain: 'kova-audio.sites.transovo.ai',
    category: 'store',
    badge: 'Online Store',
    prompt: 'Build a minimalist DTC audio storefront with product grid, colorway swatches, and cart drawer',
    accent: '#0f172a',
  },
  {
    id: 'apex-pipeline',
    name: 'Apex Field Pipeline',
    subdomain: 'apex-ops.sites.transovo.ai',
    category: 'saas',
    badge: 'SaaS App · Left Sidebar',
    prompt: 'Build a left-sidebar SaaS revenue pipeline workspace with deal stages and inspection drawer',
    accent: '#2563eb',
    isSidebarApp: true,
    metrics: ['42 Deals', '31% Win', '$412k'],
  },
  {
    id: 'solstice-3d',
    name: 'Solstice 3D Studio',
    subdomain: 'solstice3d.sites.transovo.ai',
    category: '3d',
    badge: '3D Showcase',
    prompt: 'Build an interactive 3D spatial product showcase landing page with camera presets',
    accent: '#4f46e5',
  },
]

const CATEGORIES: { id: ShowcaseCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'saas', label: 'SaaS Apps' },
  { id: 'website', label: 'Websites' },
  { id: 'booking', label: 'Booking' },
  { id: 'store', label: 'Online Stores' },
  { id: '3d', label: '3D' },
]

const PLAYGROUND_PRESETS = {
  saas: {
    label: 'Logistics SaaS',
    url: 'fleetpulse.sites.transovo.ai',
    defaultHeading: 'Live Fleet Dispatch',
    sub: '148 shipments tracked across 6 hubs',
    type: 'saas',
  },
  website: {
    label: 'Roastery Website',
    url: 'atelier.sites.transovo.ai',
    defaultHeading: 'Small-Batch Single Origin',
    sub: 'Roasted every Tuesday in Portland · Wholesale & subscriptions',
    type: 'website',
  },
  booking: {
    label: 'Dental Booking',
    url: 'clearline.sites.transovo.ai',
    defaultHeading: 'Modern Preventive Care',
    sub: 'Transparent pricing · Same-week appointments available',
    type: 'booking',
  },
} as const

type PlaygroundKey = keyof typeof PLAYGROUND_PRESETS

function MiniAppPreview({ app }: { app: ShowcaseApp }) {
  if (app.isSidebarApp) {
    return (
      <div className="flex h-[168px] bg-[#f8fbff]">
        {/* Persistent left sidebar — ALWAYS visible on mobile & desktop */}
        <div className="flex w-20 shrink-0 flex-col justify-between border-r border-[#e2ebf5] bg-white p-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ backgroundColor: app.accent }} />
              <span className="truncate text-[9px] font-bold text-[#0b1f33]">Workspace</span>
            </div>
            {['Overview', 'Live Ops', 'Reports', 'Settings'].map((nav, i) => (
              <div
                key={nav}
                className={cn(
                  'rounded px-1.5 py-0.5 text-[8px] font-medium',
                  i === 0 ? 'bg-[#eef4ff] text-[#0f3fc4]' : 'text-slate-500',
                )}
              >
                {nav}
              </div>
            ))}
          </div>
          <div className="rounded bg-emerald-50 px-1.5 py-0.5 text-[8px] font-semibold text-emerald-700">
            ● Live
          </div>
        </div>
        <div className="flex-1 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-[#0b1f33]">{app.name}</span>
            <span className="rounded-full bg-[#eef4ff] px-2 py-0.5 text-[8px] font-semibold text-[#0f3fc4]">
              Pass 1 Verified
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {(app.metrics ?? ['98%', '24/7', 'Live']).map((m) => (
              <div key={m} className="rounded-lg border border-[#e5edf7] bg-white p-1.5">
                <div className="text-[9px] font-bold text-[#0b1f33]">{m}</div>
                <div className="mt-1 h-1 w-8 rounded-full bg-[#dbeafe]" />
              </div>
            ))}
          </div>
          <div className="mt-2 space-y-1.5 rounded-lg border border-[#e5edf7] bg-white p-2">
            {[72, 56, 84].map((w, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2">
                <div className="h-1.5 rounded-full bg-slate-200" style={{ width: w + '%' }} />
                <span className="size-1.5 rounded-full bg-emerald-500" />
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-[168px] flex-col justify-between bg-gradient-to-br from-[#f8fbff] via-white to-[#eef4ff]/60 p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold text-[#0b1f33]">{app.name}</span>
        <div className="flex gap-1.5 text-[8px] text-slate-500">
          <span>Work</span>
          <span>Pricing</span>
          <span className="rounded-full px-2 py-0.5 font-semibold text-white" style={{ backgroundColor: app.accent }}>
            Start
          </span>
        </div>
      </div>
      <div className="my-2 grid grid-cols-12 items-center gap-2">
        <div className="col-span-7 space-y-1.5">
          <div className="h-2.5 w-4/5 rounded-full bg-[#0b1f33]/85" />
          <div className="h-2 w-full rounded-full bg-slate-300/80" />
          <div className="h-2 w-2/3 rounded-full bg-slate-200" />
        </div>
        <div
          className="col-span-5 flex h-16 items-center justify-center rounded-xl border border-white/70 shadow-xs"
          style={{
            background: 'linear-gradient(135deg, ' + app.accent + '22, ' + app.accent + '55)',
          }}
        >
          <span className="rounded-full bg-white/90 px-2 py-0.5 text-[8px] font-semibold text-[#0b1f33]">
            {app.badge}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {['Responsive', 'Verified links', 'Live URL'].map((t) => (
          <div key={t} className="rounded-md border border-[#e5edf7] bg-white px-2 py-1 text-[8px] font-medium text-slate-600">
            {t}
          </div>
        ))}
      </div>
    </div>
  )
}

export function BuilderProofAndPlayground() {
  const [category, setCategory] = useState<ShowcaseCategory>('all')
  const [preset, setPreset] = useState<PlaygroundKey>('saas')
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop')
  const [customTitle, setCustomTitle] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [accentIdx, setAccentIdx] = useState(0)
  const [comparePct, setComparePct] = useState(54)

  const ACCENTS = ['#1652f0', '#0d9488', '#4f46e5']
  const currentAccent = ACCENTS[accentIdx % ACCENTS.length]
  const activePreset = PLAYGROUND_PRESETS[preset]
  // "Try Visual Edit" is a real in-place edit of the playground headline (the section's own promise: "click to
  // edit live — before you even open the workspace"), not a canned text swap.
  const startTitleEdit = () => {
    setTitleDraft(customTitle ?? activePreset.defaultHeading)
    setEditingTitle(true)
  }
  const commitTitleEdit = () => {
    const t = titleDraft.trim()
    setCustomTitle(t && t !== activePreset.defaultHeading ? t : null)
    setEditingTitle(false)
  }
  const visibleApps =
    category === 'all' ? SHOWCASE_APPS : SHOWCASE_APPS.filter((a) => a.category === category)

  return (
    <>
      {/* Filterable 6-Card Real-Craft Visual Proof Strip */}
      <section id="showcase" className="border-b border-border/70 bg-muted/45 py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">BUILT WITH TRANSOVO BUILDER</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
                Real websites &amp; left-sidebar SaaS apps — live on *.sites.transovo.ai
              </h2>
            </div>

            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter showcase by category">
              {CATEGORIES.map((c) => (
                <Button variant="default" size="sm"
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={category === c.id}
                  onClick={() => setCategory(c.id)}
                  className={cn(
                    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-3.5 text-xs font-medium transition-all sm:min-h-[36px]',
                    category === c.id
                      ? 'bg-primary text-white shadow-xs'
                      : 'border border-[#dce6f4] bg-white text-[#334155] hover:bg-[#eef4ff]',
                  )}
                >
                  {c.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleApps.map((app) => (
              <HarborBrowserFrame key={app.id} url={app.subdomain} badge={app.badge}>
                <MiniAppPreview app={app} />
                <div className="flex items-center justify-between gap-3 border-t border-[#e5edf7] bg-white px-4 py-3">
                  <p className="truncate text-xs text-muted-foreground">{app.prompt}</p>
                  <Link
                    href={
                      '/app/agent-lab/builder?' +
                      new URLSearchParams({
                        prompt: app.prompt,
                        type: app.category,
                        src: 'lp-builder-showcase',
                      }).toString()
                    }
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full bg-[#eef4ff] px-3 text-xs font-semibold text-[#0f3fc4] transition-colors hover:bg-primary hover:text-white sm:min-h-[34px]"
                  >
                    Build similar
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
              </HarborBrowserFrame>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Live Preview Playground (LND-BLD-009) */}
      <section className="border-b border-border/70 bg-background py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
                <MousePointerClick className="size-3.5" aria-hidden />
                INTERACTIVE PLAYGROUND
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
                Switch viewports and click to edit live — before you even open the workspace.
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full border border-[#dce6f4] bg-[#f8fbff] p-1" role="tablist">
                {(Object.keys(PLAYGROUND_PRESETS) as PlaygroundKey[]).map((key) => (
                  <Button variant="ghost" size="sm"
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={preset === key}
                    onClick={() => {
                      setPreset(key)
                      setCustomTitle(null)
                      setEditingTitle(false)
                    }}
                    className={cn(
                      'inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-medium transition-all sm:min-h-[34px]',
                      preset === key ? 'bg-white text-[#0b1f33] shadow-xs' : 'text-[#4b5f73] hover:text-[#0b1f33]',
                    )}
                  >
                    {PLAYGROUND_PRESETS[key].label}
                  </Button>
                ))}
              </div>

              <div className="inline-flex rounded-full border border-[#dce6f4] bg-[#f8fbff] p-1" role="group" aria-label="Viewport size">
                <Button variant="ghost" size="sm"
                  type="button"
                  onClick={() => setViewport('desktop')}
                  aria-pressed={viewport === 'desktop'}
                  className={cn(
                    'inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all sm:min-h-[34px]',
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
                    'inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all sm:min-h-[34px]',
                    viewport === 'mobile' ? 'bg-white text-[#0b1f33] shadow-xs' : 'text-[#4b5f73]',
                  )}
                >
                  <Smartphone className="size-3.5" aria-hidden />
                  Mobile
                </Button>
              </div>
            </div>
          </div>

          <div className="mt-8 rounded-3xl border border-[#dce6f4] bg-[#f4f8fe] p-4 sm:p-7">
            <div
              className={cn(
                'mx-auto transition-all duration-300',
                viewport === 'mobile' ? 'max-w-[360px]' : 'max-w-full',
              )}
            >
              <HarborBrowserFrame
                url={activePreset.url}
                actions={
                  <div className="flex items-center gap-1.5">
                    <Button variant="outline" size="sm"
                      type="button"
                      onClick={() => setAccentIdx((v) => v + 1)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[#dce6f4] bg-white px-3 text-xs font-medium text-[#0b1f33] hover:bg-muted sm:min-h-[32px]"
                    >
                      <Sparkles className="size-3 text-primary" aria-hidden />
                      Cycle accent
                    </Button>
                    <Button variant="ghost" size="sm"
                      type="button"
                      aria-pressed={editingTitle}
                      onClick={() => (editingTitle ? commitTitleEdit() : startTitleEdit())}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-[#eef4ff] px-3 text-xs font-semibold text-[#0f3fc4] hover:bg-[#dce8ff] sm:min-h-[32px]"
                    >
                      {editingTitle ? 'Done editing' : 'Try Visual Edit'}
                    </Button>
                  </div>
                }
              >
                <div className="flex min-h-[240px] bg-white">
                  {preset === 'saas' ? (
                    <div className="flex w-24 shrink-0 flex-col justify-between border-r border-[#e5edf7] bg-[#f8fbff] p-3 sm:w-40">
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-[#0b1f33]">FleetPulse</div>
                        {['Overview', 'Shipments', 'Fleet', 'Reports', 'Settings'].map((item, idx) => (
                          <div
                            key={item}
                            className={cn(
                              'rounded-lg px-2 py-1 text-[11px] font-medium',
                              idx === 0 ? 'text-white' : 'text-slate-600',
                            )}
                            style={idx === 0 ? { backgroundColor: currentAccent } : undefined}
                          >
                            {item}
                          </div>
                        ))}
                      </div>
                      <span className="text-[10px] font-medium text-emerald-700">● 99.9% Healthy</span>
                    </div>
                  ) : null}

                  <div className="flex-1 p-5 sm:p-7">
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
                      style={{ backgroundColor: currentAccent }}
                    >
                      {activePreset.label}
                    </span>
                    {editingTitle ? (
                      <Input
                        type="text"
                        value={titleDraft}
                        autoFocus
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        onBlur={commitTitleEdit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitTitleEdit()
                          if (e.key === 'Escape') setEditingTitle(false)
                        }}
                        aria-label="Edit the headline"
                        className="mt-3 w-full rounded-md bg-[#eef4ff]/60 px-1 text-xl font-semibold text-[#0b1f33] outline-none ring-2 ring-[#1652f0]/50 sm:text-2xl"
                      />
                    ) : (
                      <h3 className="mt-3 text-xl font-semibold text-[#0b1f33] sm:text-2xl">
                        {customTitle ?? activePreset.defaultHeading}
                      </h3>
                    )}
                    <p className="mt-1.5 text-sm text-[#4b5f73]">{activePreset.sub}</p>

                    <div className="mt-5 grid gap-3 sm:grid-cols-3">
                      {['Responsive 390px', 'Verified links', 'Live preview'].map((tag) => (
                        <div
                          key={tag}
                          className="flex items-center gap-2 rounded-xl border border-[#e5edf7] bg-[#f8fbff] px-3 py-2.5 text-xs font-medium text-[#0b1f33]"
                        >
                          <CheckCircle2 className="size-4 shrink-0" style={{ color: currentAccent }} aria-hidden />
                          <span>{tag}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </HarborBrowserFrame>
            </div>

            <div className="mt-5 flex justify-center">
              <Link
                href={
                  '/app/agent-lab/builder?' +
                  new URLSearchParams({
                    prompt: 'Build ' + activePreset.label + ' — ' + activePreset.defaultHeading,
                    type: activePreset.type,
                    src: 'lp-builder-playground',
                  }).toString()
                }
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-primary px-6 text-sm font-medium text-white shadow-sm hover:bg-[#0f3fc4]"
              >
                Open this in Builder
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Before / After Craft Slider (LND-BLD-011) */}
      <section className="border-b border-border/70 bg-muted/45 py-16 lg:py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">CRAFT COMPARISON</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#0b1f33] sm:text-4xl">
              Generic AI slop vs. Transovo Design-First Pass 1.
            </h2>
          </div>

          <div className="mt-8 overflow-hidden rounded-3xl border border-[#dce6f4] bg-white p-5 shadow-xs sm:p-6">
            <div className="relative h-[260px] overflow-hidden rounded-2xl border border-[#dce6f4] select-none sm:h-[300px]">
              {/* Right Layer: Transovo Pass 1 */}
              <div className="absolute inset-0 flex bg-[#f8fbff] p-4 sm:p-6">
                <div className="flex w-24 shrink-0 flex-col justify-between rounded-xl border border-[#dce6f4] bg-white p-3 sm:w-36">
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[#0b1f33]">Transovo Pass 1</div>
                    {['Overview', 'Shipments', 'Invoices', 'Settings'].map((item, i) => (
                      <div
                        key={item}
                        className={cn(
                          'rounded-md px-2 py-1 text-[11px] font-medium',
                          i === 0 ? 'bg-[#eef4ff] text-[#0f3fc4]' : 'text-slate-500',
                        )}
                      >
                        {item}
                      </div>
                    ))}
                  </div>
                  <span className="text-[10px] font-semibold text-emerald-700">✓ 0px overflow</span>
                </div>
                <div className="ml-2 min-w-0 flex-1 rounded-xl border border-[#dce6f4] bg-white p-2 sm:ml-3 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-[#0b1f33]">Clean Harbor App Shell</span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      *.sites.transovo.ai
                    </span>
                  </div>
                  {/* Mobile: the mock sidebar leaves too little width for three KPI boxes side by side, so they stack. */}
                  <div className="mt-3 grid grid-cols-1 gap-1.5 min-[480px]:grid-cols-3 sm:gap-2">
                    {['$84.2k', '99.4%', '148'].map((v) => (
                      <div key={v} className="min-w-0 rounded-lg border border-[#e5edf7] bg-[#f8fbff] px-2 py-1 text-center text-xs font-bold whitespace-nowrap text-[#0b1f33] tabular-nums min-[480px]:px-1 min-[480px]:py-2 sm:p-2.5 sm:text-left sm:text-sm">
                        {v}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Left Layer: Typical AI Builder */}
              <div
                className="absolute inset-0 bg-gradient-to-br from-[#1e1b4b] via-[#312e81] to-[#4c1d95] p-5 text-white"
                style={{ clipPath: 'inset(0 ' + (100 - comparePct) + '% 0 0)' }}
              >
                <span className="rounded-full bg-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-100">
                  Typical AI Builder
                </span>
                <p className="mt-4 text-lg font-bold text-purple-100">Generic purple hero glued onto a SaaS app</p>
                <p className="mt-2 max-w-sm text-xs text-purple-200/80">
                  No left sidebar, broken mobile spacing, dead buttons, and 14 credits burned debugging backend errors
                  before you even like the layout.
                </p>
              </div>

              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_10px_rgba(0,0,0,0.45)]"
                style={{ left: comparePct + '%' }}
              />
            </div>

            <div className="mt-4 flex items-center gap-3">
              <span className="text-xs font-medium text-muted-foreground">Typical AI</span>
              <input
                type="range"
                min={10}
                max={90}
                value={comparePct}
                onChange={(e) => setComparePct(Number(e.target.value))}
                aria-label="Compare typical AI builder versus Transovo Design-First Pass 1"
                className="min-h-[44px] w-full cursor-pointer accent-primary"
              />
              <span className="text-xs font-semibold text-primary">Transovo Pass 1</span>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
