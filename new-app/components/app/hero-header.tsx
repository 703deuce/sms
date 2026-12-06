import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The dashboard hero surface (AgentDashboard / StartChat): white card, hairline border, and the page's one Harbor gradient wash
 * (DESIGN-RULES S2: colour as light, once per page). Shared so every product page opens the same way the dashboard does.
 */
export function HeroSurface({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('relative overflow-hidden rounded-xl border border-border bg-card', className)}>
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 -right-32 h-80 w-[36rem] rotate-[-12deg] rounded-full bg-brand-gradient opacity-[0.16] blur-3xl dark:opacity-25"
      />
      <div className="relative">{children}</div>
    </div>
  )
}

/** Page hero in the dashboard's type: small primary kicker with icon, light display title (S3), one-line description, actions right. */
export function HeroHeader({
  icon: Icon,
  kicker,
  title,
  description,
  actions,
  children,
}: {
  icon?: LucideIcon
  kicker?: React.ReactNode
  title: string
  description?: React.ReactNode
  actions?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <HeroSurface>
      <div className="px-4 pt-7 pb-6 sm:px-10 sm:pt-9 sm:pb-8">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            {kicker && (
              <p className="flex items-center gap-2 text-xs font-medium text-primary">
                {Icon && <Icon className="size-3.5" aria-hidden />}
                {kicker}
              </p>
            )}
            <h1 className="mt-2 text-3xl font-light tracking-[-0.02em] sm:text-[2.5rem] sm:leading-[1.1]">{title}</h1>
            {description && <p className="mt-2 max-w-2xl text-[15px] text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {children && <div className="mt-7">{children}</div>}
      </div>
    </HeroSurface>
  )
}

/**
 * Stripe-study statistic row (style frame 2: big light numbers over short labels, ruled, no boxes). Lives inside a hero.
 */
export function StatStrip({ items }: { items: { label: string; value: React.ReactNode; hint?: React.ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 border-t border-border sm:grid-cols-3 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
      {items.map((s, i) => (
        <div key={s.label} className={cn('flex flex-col gap-1 pt-5 pr-4', i > 0 && 'lg:border-l lg:border-border lg:pl-6')}>
          <dt className="order-2 text-[13px] text-muted-foreground">{s.label}</dt>
          <dd className="order-1 text-[2rem] leading-none font-light tracking-[-0.03em] tabular-nums text-foreground">{s.value}</dd>
          {s.hint && <dd className="order-3 text-xs text-muted-foreground">{s.hint}</dd>}
        </div>
      ))}
    </dl>
  )
}
