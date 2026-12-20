'use client'

import { useState } from 'react'
import { ArrowUpRight, Box, Sparkles } from 'lucide-react'
import { THREE_D_SHOWCASE_CARDS, type ThreeDShowcaseCard } from '@/lib/agent-lab/builder-ux'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

function Interactive3DCard({
  card,
  onSelect,
}: {
  card: ThreeDShowcaseCard
  onSelect: (prompt: string) => void
}) {
  const [finishIdx, setFinishIdx] = useState(0)
  const [tilt, setTilt] = useState<{ rx: number; ry: number; gx: number; gy: number }>({
    rx: 0,
    ry: 0,
    gx: 50,
    gy: 35,
  })
  const finish = card.finishes[finishIdx] ?? card.finishes[0]

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    setTilt({
      rx: (0.5 - py) * 12,
      ry: (px - 0.5) * 14,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
    })
  }

  const resetTilt = () => setTilt({ rx: 0, ry: 0, gx: 50, gy: 35 })

  return (
    <div
      data-testid={`builder-3d-card-${card.id}`}
      onPointerMove={onPointerMove}
      onPointerLeave={resetTilt}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs transition-all duration-300 hover:border-blue-300 hover:shadow-[0_18px_40px_-20px_rgba(37,99,235,0.28)]"
    >
      {/* Interactive 3D Perspective Stage */}
      <Button variant="ghost"
        type="button"
        onClick={() => onSelect(card.prompt)}
        aria-label={`Preview ${card.title} prompt`}
        className="relative block aspect-[16/9] w-full overflow-hidden border-b border-slate-200/80 bg-gradient-to-br from-slate-50 via-white to-blue-50/70 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 max-md:min-h-[180px] whitespace-normal"
        style={{ perspective: '900px' }}
      >
        {/* Dynamic Studio Specular Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            background: `radial-gradient(240px circle at ${tilt.gx}% ${tilt.gy}%, ${finish.glow}, transparent 72%)`,
          }}
        />

        {/* Subtle Harbor Studio Floor Grid */}
        <svg
          aria-hidden="true"
          viewBox="0 0 400 225"
          className="absolute inset-0 h-full w-full opacity-55"
          preserveAspectRatio="none"
        >
          <defs>
            <pattern id={`grid-${card.id}`} width="28" height="28" patternUnits="userSpaceOnUse">
              <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#CBD5E1" strokeWidth="0.6" />
            </pattern>
          </defs>
          <rect width="400" height="225" fill={`url(#grid-${card.id})`} />
        </svg>

        {/* 3D Tilting Scene */}
        <div
          className="relative flex h-full w-full items-center justify-center p-5 transition-transform duration-200 ease-out"
          style={{
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
            transformStyle: 'preserve-3d',
          }}
        >
          {card.id === '3d-product-stage' ? (
            <svg viewBox="0 0 320 170" className="h-full max-h-[156px] w-auto drop-shadow-[0_14px_24px_rgba(15,23,42,0.12)]" aria-hidden="true">
              {/* Studio Pedestal Shadow */}
              <ellipse cx="160" cy="146" rx="74" ry="12" fill="rgba(15,23,42,0.10)" />
              {/* Orbit Rings */}
              <ellipse cx="160" cy="86" rx="108" ry="30" fill="none" stroke={finish.accent} strokeOpacity="0.28" strokeWidth="1.5" strokeDasharray="4 4" />
              <ellipse cx="160" cy="86" rx="82" ry="20" fill="none" stroke={finish.accent} strokeOpacity="0.45" strokeWidth="1.2" transform="rotate(-14 160 86)" />
              {/* 3D Studio Headphone / Acoustic Orb */}
              <defs>
                <radialGradient id={`orb-${card.id}`} cx="35%" cy="30%" r="65%">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="45%" stopColor={finish.accent} stopOpacity="0.82" />
                  <stop offset="100%" stopColor="#0F172A" stopOpacity="0.92" />
                </radialGradient>
              </defs>
              <path d="M 114 88 C 114 48, 206 48, 206 88" fill="none" stroke="#1E293B" strokeWidth="10" strokeLinecap="round" />
              <path d="M 118 86 C 118 53, 202 53, 202 86" fill="none" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" />
              <rect x="100" y="76" width="24" height="44" rx="12" fill={`url(#orb-${card.id})`} />
              <rect x="196" y="76" width="24" height="44" rx="12" fill={`url(#orb-${card.id})`} />
              <circle cx="160" cy="90" r="22" fill={`url(#orb-${card.id})`} opacity="0.92" />
              <circle cx="153" cy="82" r="5" fill="#FFFFFF" fillOpacity="0.7" />
              {/* Floating Orbit Node */}
              <circle cx="252" cy="74" r="5" fill={finish.accent} />
              <circle cx="72" cy="98" r="3.5" fill={finish.accent} fillOpacity="0.6" />
            </svg>
          ) : (
            <svg viewBox="0 0 320 170" className="h-full max-h-[156px] w-auto drop-shadow-[0_14px_24px_rgba(15,23,42,0.10)]" aria-hidden="true">
              {/* Isometric Base Plate */}
              <polygon points="160,152 268,116 160,80 52,116" fill="#E2E8F0" fillOpacity="0.7" stroke="#CBD5E1" strokeWidth="1" />
              {/* Middle Glass Layer */}
              <polygon points="160,126 258,93 160,60 62,93" fill="#FFFFFF" fillOpacity="0.92" stroke={finish.accent} strokeOpacity="0.4" strokeWidth="1.2" />
              {/* Isometric 3D Data Bars */}
              <polygon points="122,95 138,100 138,68 122,63" fill={finish.accent} fillOpacity="0.85" />
              <polygon points="138,100 152,95 152,63 138,68" fill={finish.accent} fillOpacity="0.55" />
              <polygon points="154,104 170,109 170,56 154,51" fill={finish.accent} />
              <polygon points="170,109 184,104 184,51 170,56" fill={finish.accent} fillOpacity="0.65" />
              <polygon points="186,98 202,103 202,74 186,69" fill="#0F172A" fillOpacity="0.75" />
              <polygon points="202,103 216,98 216,69 202,74" fill="#0F172A" fillOpacity="0.45" />
              {/* Floating Top Glass HUD Card */}
              <rect x="196" y="22" width="84" height="32" rx="8" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1" />
              <circle cx="210" cy="38" r="5" fill={finish.accent} />
              <rect x="221" y="32" width="44" height="4.5" rx="2" fill="#0F172A" fillOpacity="0.75" />
              <rect x="221" y="40" width="28" height="3.5" rx="1.5" fill="#94A3B8" />
            </svg>
          )}
        </div>

        {/* Top-left Tag + Top-right Interactive Hint */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 shadow-2xs ring-1 ring-slate-200/80">
          <Box className="size-3 text-blue-600" />
          <span>{card.tag}</span>
        </div>
        <div className="pointer-events-none absolute top-2.5 right-2.5 rounded-full bg-blue-600/90 px-2 py-0.5 text-[10px] font-semibold text-white shadow-2xs">
          WebGL 3D
        </div>
      </Button>

      {/* Card Body + Interactive Finish Switcher */}
      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{card.title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{card.subtitle}</p>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <div className="flex items-center gap-1" role="group" aria-label={`${card.title} finish options`}>
            <span className="mr-1 text-[11px] font-medium text-slate-500">Finish:</span>
            {card.finishes.map((f, idx) => (
              <Button variant="ghost" size="icon-xs"
                key={f.id}
                type="button"
                aria-label={`Switch finish to ${f.label}`}
                aria-pressed={idx === finishIdx}
                onClick={() => setFinishIdx(idx)}
                className={cn(
                  'inline-flex size-7 items-center justify-center rounded-full border transition-all max-md:size-11',
                  idx === finishIdx
                    ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-100'
                    : 'border-transparent hover:border-slate-200',
                )}
              >
                <span
                  className="size-3.5 rounded-full shadow-2xs"
                  style={{ backgroundColor: f.accent }}
                />
              </Button>
            ))}
          </div>

          <Button variant="ghost" size="sm"
            type="button"
            onClick={() => onSelect(card.prompt)}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-blue-200 bg-blue-50/70 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 max-md:min-h-11"
          >
            <span>Try 3D site</span>
            <ArrowUpRight className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}

export function ThreeDShowcaseSection({ onSelectPrompt }: { onSelectPrompt: (prompt: string) => void }) {
  return (
    <section
      data-testid="builder-3d-showcase"
      aria-label="3D and WebGL Ready Showcase"
      className="mx-auto w-full max-w-5xl px-4 pb-6"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="builder-3d-badge"
            className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 shadow-2xs"
          >
            <Sparkles className="size-3 text-blue-600" />
            3D &amp; WebGL Ready
          </span>
          <h2 className="text-sm font-semibold text-slate-900">Interactive 3D websites &amp; web apps</h2>
        </div>
        <p className="text-xs text-slate-500">
          Hover or tap finishes to preview — built with real-time WebGL &amp; studio lighting.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {THREE_D_SHOWCASE_CARDS.map((card) => (
          <Interactive3DCard key={card.id} card={card} onSelect={onSelectPrompt} />
        ))}
      </div>
    </section>
  )
}
