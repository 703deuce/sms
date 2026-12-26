/**
 * Agent section hero (Agent restyle, Dec 6 2026). Applies the reference-video study (Stripe scroll study, REA) the way the
 * marketing home does: one crisp diagonal Harbor colour band cut across the top right, drifting slowly (the page's one signature
 * moment, S2/S8), a gradient icon tile, light display title (S3), the ruled statistic strip (style frame 2) and page tabs.
 * Pure CSS motion on a transformed layer; reduced motion respected.
 */
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** The Harbor band from the home ribbon, scaled to an app hero (clipped to the card's top-right corner). */
export function HeroBand({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      <div className="tv-hero-band absolute inset-0">
        <div className="tv-hero-band-fill absolute -inset-[30%]" />
      </div>
      <style>{`
        .tv-hero-band { clip-path: polygon(62% 0, 100% 0, 100% 62%, 78% 100%, 70% 100%); opacity: 0.9; }
        @media (max-width: 767px) { .tv-hero-band { clip-path: polygon(55% 0, 100% 0, 100% 34%); opacity: 0.75; } }
        .tv-hero-band-fill {
          background:
            radial-gradient(28% 38% at 30% 42%, #1e3a8a 0%, transparent 72%),
            radial-gradient(30% 40% at 52% 30%, #2563eb 0%, transparent 72%),
            radial-gradient(28% 36% at 64% 52%, #38bdf8 0%, transparent 72%),
            radial-gradient(26% 34% at 78% 34%, #2dd4bf 0%, transparent 72%),
            radial-gradient(30% 40% at 86% 58%, #a7f3d0 0%, transparent 72%),
            linear-gradient(120deg, #3b82f6, #38bdf8 55%, #5eead4);
          animation: tv-hero-drift 18s cubic-bezier(0.45, 0, 0.55, 1) infinite alternate;
          will-change: transform;
        }
        @keyframes tv-hero-drift {
          0% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); }
          50% { transform: translate3d(-5%, 4%, 0) rotate(4deg) scale(1.06); }
          100% { transform: translate3d(4%, -3%, 0) rotate(-3deg) scale(1.02); }
        }
        @media (prefers-reduced-motion: reduce) { .tv-hero-band-fill { animation: none; } }
      `}</style>
    </div>
  )
}

/** Icon on the Harbor gradient (the icon system's "signature" tile: hero and capability groups only). */
export function GradientIcon({ icon: Icon, size = 'md', className }: { icon: LucideIcon; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center bg-brand-gradient text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_6px_16px_-6px_rgb(37_99_235/0.55)]',
        size === 'sm' && 'size-7 rounded-md',
        size === 'md' && 'size-9 rounded-lg',
        size === 'lg' && 'size-11 rounded-xl',
        className,
      )}
    >
      <Icon className={size === 'lg' ? 'size-5' : 'size-4'} aria-hidden strokeWidth={1.75} />
    </span>
  )
}

/** Quiet icon tile (accent wash), the dashboard shortcut tile's icon. */
export function SoftIcon({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span className={cn('grid size-8 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground', className)}>
      <Icon className="size-4" aria-hidden strokeWidth={1.75} />
    </span>
  )
}

export { HeroTabs, type HeroTab } from './hero-tabs'

/** The Agent section page hero: band, gradient icon + kicker, display title, description, actions, stats, tabs. */
export function AgentHero({
  icon,
  kicker = 'Agent',
  title,
  description,
  actions,
  stats,
  tabs,
}: {
  icon?: LucideIcon
  kicker?: React.ReactNode
  title: string
  description?: React.ReactNode
  actions?: React.ReactNode
  stats?: React.ReactNode
  tabs?: React.ReactNode
}) {
  return (
    <section data-harbor="hero" className="relative overflow-hidden rounded-xl border border-border bg-card">
      <HeroBand />
      {/* white veil keeps text crisp where the band meets the copy */}
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[70%] bg-gradient-to-r from-card via-card/95 to-transparent max-md:w-full max-md:bg-gradient-to-b max-md:via-card/80" />
      {/* fade the band out toward the stats and tabs, like the home ribbon fades into the page */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-card via-card/85 to-transparent" />
      <div className="relative px-5 pt-7 sm:px-10 sm:pt-9">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
          <div className="min-w-0 max-w-2xl">
            <div className="flex items-center gap-2.5">
              {icon ? <GradientIcon icon={icon} size="sm" /> : null}
              <span className="text-xs font-medium text-primary">{kicker}</span>
            </div>
            <h1 className="mt-3 text-3xl font-light tracking-[-0.02em] text-foreground sm:text-[2.5rem] sm:leading-[1.1]">{title}</h1>
            {description ? <p className="mt-2.5 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="relative flex flex-wrap items-center gap-2 rounded-lg sm:bg-card/70 sm:p-1 sm:backdrop-blur">{actions}</div> : null}
        </div>
        {stats ? <div className="mt-8">{stats}</div> : null}
        {tabs ? <div className={cn('mt-6 border-t border-border', !stats && 'mt-8')}>{tabs}</div> : <div className="h-8" />}
      </div>
    </section>
  )
}
