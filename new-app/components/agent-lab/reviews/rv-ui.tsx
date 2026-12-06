'use client'

/**
 * Reviews UI kit. HeroBand / GradientIcon / HeroTabs follow the Agent restyle (agent-restyle-build agent-hero.tsx): the reference-video
 * study applied the way the marketing home does it — one diagonal Harbor band per page (the signature moment), gradient icon tiles,
 * light display title, ruled statistic strip, underline tabs. Kept local to Reviews so the two branches merge cleanly.
 */
import type { LucideIcon } from 'lucide-react'
import { Star } from 'lucide-react'
import { cn } from '@/lib/utils'

export function HeroBand({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      <div className="rv-hero-band absolute inset-0">
        <div className="rv-hero-band-fill absolute -inset-[30%]" />
      </div>
      <style>{`
        .rv-hero-band { clip-path: polygon(62% 0, 100% 0, 100% 62%, 78% 100%, 70% 100%); opacity: 0.9; }
        @media (max-width: 767px) { .rv-hero-band { clip-path: polygon(56% 0, 100% 0, 100% 26%); opacity: 0.9; } }
        .rv-hero-band-fill {
          background:
            radial-gradient(28% 38% at 30% 42%, #1e3a8a 0%, transparent 72%),
            radial-gradient(30% 40% at 52% 30%, #2563eb 0%, transparent 72%),
            radial-gradient(28% 36% at 64% 52%, #38bdf8 0%, transparent 72%),
            radial-gradient(26% 34% at 78% 34%, #2dd4bf 0%, transparent 72%),
            radial-gradient(30% 40% at 86% 58%, #a7f3d0 0%, transparent 72%),
            linear-gradient(120deg, #3b82f6, #38bdf8 55%, #5eead4);
          animation: rv-hero-drift 18s cubic-bezier(0.45, 0, 0.55, 1) infinite alternate;
          will-change: transform;
        }
        @keyframes rv-hero-drift {
          0% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); }
          50% { transform: translate3d(-5%, 4%, 0) rotate(4deg) scale(1.06); }
          100% { transform: translate3d(4%, -3%, 0) rotate(-3deg) scale(1.02); }
        }
        @media (prefers-reduced-motion: reduce) { .rv-hero-band-fill { animation: none; } }
      `}</style>
    </div>
  )
}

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

export type HeroTab<T extends string = string> = { value: T; label: string; count?: number; icon?: LucideIcon }

export function HeroTabs<T extends string>({ tabs, value, onChange }: { tabs: HeroTab<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" aria-label="Sections" className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
      {tabs.map((t, i) => {
        const on = t.value === value
        const Icon = t.icon
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
              const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
              onChange(next.value)
              ;(e.currentTarget.parentElement?.children[tabs.indexOf(next)] as HTMLElement | undefined)?.focus()
            }}
            className={cn(
              'flex shrink-0 items-center gap-2 border-b-2 px-3 pt-2 pb-3 text-sm font-medium whitespace-nowrap transition-colors duration-300 max-md:min-h-11',
              on ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {Icon ? <Icon className="size-4" aria-hidden /> : null}
            {t.label}
            {typeof t.count === 'number' && t.count > 0 ? (
              <span className={cn('rounded-md px-1.5 py-0.5 text-[11px] tabular-nums', on ? 'bg-accent text-accent-foreground' : 'bg-secondary text-muted-foreground')}>{t.count}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

/** Hero for the Reviews page: band, gradient icon + kicker, display title, description, actions, stat strip, tabs. */
export function ReviewsHero({ icon, title, description, actions, stats, tabs }: {
  icon: LucideIcon; title: string; description?: React.ReactNode; actions?: React.ReactNode; stats?: React.ReactNode; tabs?: React.ReactNode
}) {
  return (
    <section className="relative overflow-hidden rounded-xl border border-border bg-card">
      <HeroBand />
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[70%] bg-gradient-to-r from-card via-card/95 to-transparent max-md:hidden" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-card via-card/85 to-transparent" />
      <div className="relative px-5 pt-7 sm:px-10 sm:pt-9">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
          <div className="min-w-0 max-w-2xl">
            <div className="flex items-center gap-2.5">
              <GradientIcon icon={icon} size="sm" />
              <span className="text-xs font-medium text-primary">Customers</span>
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

/** Ruled statistic strip (style frame 2): big light numbers separated by hairlines. */
export function StatStrip({ items }: { items: { label: string; value: React.ReactNode; hint?: React.ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 border-t border-border sm:grid-cols-4">
      {items.map((s, i) => (
        <div key={s.label} className={cn('py-4 pr-4', i > 0 && 'sm:border-l sm:border-border sm:pl-5', i % 2 === 1 && 'max-sm:border-l max-sm:border-border max-sm:pl-4', i >= 2 && 'max-sm:border-t max-sm:border-border')}>
          <dd className="text-2xl font-light tracking-[-0.02em] text-foreground tabular-nums sm:text-[1.75rem]">{s.value}</dd>
          <dt className="mt-1 text-[13px] text-muted-foreground">{s.label}</dt>
          {s.hint ? <div className="mt-0.5 text-xs text-muted-foreground">{s.hint}</div> : null}
        </div>
      ))}
    </dl>
  )
}

/** Full-width rich card: header with gradient icon, title, description, actions; body. */
export function RvCard({ icon, title, description, actions, children, className, bodyClassName, flush }: {
  icon?: LucideIcon; title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode
  className?: string; bodyClassName?: string; flush?: boolean
}) {
  return (
    <section className={cn('overflow-hidden rounded-xl border border-border bg-card', className)}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-gradient-to-b from-surface-raised to-card px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {icon ? <GradientIcon icon={icon} size="sm" /> : null}
          <div className="min-w-0">
            <h2 className="text-section-title text-foreground">{title}</h2>
            {description ? <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      <div className={cn(!flush && 'p-5 sm:p-6', bodyClassName)}>{children}</div>
    </section>
  )
}

export function Stars({ value, size = 'sm', className }: { value: number | null | undefined; size?: 'xs' | 'sm' | 'md'; className?: string }) {
  const v = value ?? 0
  const sz = size === 'xs' ? 'size-3' : size === 'md' ? 'size-5' : 'size-3.5'
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)} aria-label={value ? `${v} out of 5 stars` : 'No rating'}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn(sz, i <= Math.round(v) ? 'fill-warning text-warning' : 'fill-muted text-muted')} aria-hidden strokeWidth={1.5} />
      ))}
    </span>
  )
}

const SOURCE: Record<string, { label: string; mark: string }> = {
  google: { label: 'Google', mark: 'G' }, facebook: { label: 'Facebook', mark: 'f' }, yelp: { label: 'Yelp', mark: 'y' },
  tripadvisor: { label: 'Tripadvisor', mark: 'T' }, trustpilot: { label: 'Trustpilot', mark: 'T' }, bbb: { label: 'BBB', mark: 'B' },
  angi: { label: 'Angi', mark: 'A' }, nextdoor: { label: 'Nextdoor', mark: 'N' }, houzz: { label: 'Houzz', mark: 'h' },
  thumbtack: { label: 'Thumbtack', mark: 'T' }, first_party: { label: 'Your page', mark: '★' }, custom: { label: 'Other', mark: '•' },
}
export const sourceLabel = (s: string) => SOURCE[s]?.label ?? s

export function SourceMark({ source, className }: { source: string; className?: string }) {
  const s = SOURCE[source] ?? { label: source, mark: source.slice(0, 1).toUpperCase() }
  return (
    <span title={s.label} className={cn('grid size-6 shrink-0 place-items-center rounded-md border border-border bg-card text-[11px] font-semibold text-foreground shadow-xs', source === 'first_party' && 'bg-brand-gradient text-white border-transparent', className)}>
      {s.mark}
    </span>
  )
}

export function ago(iso?: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const s = (Date.now() - d.getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

export function when(iso?: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function Pill({ tone = 'default', children }: { tone?: 'default' | 'success' | 'warning' | 'danger' | 'primary'; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
      tone === 'default' && 'bg-secondary text-muted-foreground', tone === 'success' && 'bg-success/10 text-success', tone === 'warning' && 'bg-warning/10 text-warning',
      tone === 'danger' && 'bg-destructive/10 text-destructive', tone === 'primary' && 'bg-accent text-accent-foreground')}>
      {children}
    </span>
  )
}
