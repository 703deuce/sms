'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BarChart3, Bot, Building2, CheckSquare, Filter, KanbanSquare, ListChecks, Repeat, Settings, SlidersHorizontal, Users, type LucideIcon } from 'lucide-react'
import { EmptyState, Page, PageHeader } from '@/components/app/page-primitives'
import { buttonVariants } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { initials, LIFECYCLE_LABEL } from '@/lib/customers/format'

/*
 * CRM building blocks on the dashboard's own parts (DESIGN-RULES.md §2): Page, PageHeader, EmptyState, Sheet,
 * ToggleGroup, buttonVariants and globals.css tokens only. Study rules: S1 tokens, S3 type tokens, S4 radii,
 * S5 shadows only on floating sheets, S6 ruled lists, S8 0.3s ease-out-soft, S9 spacing.
 */

const TABS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/app/agent-lab/contacts', label: 'Contacts', icon: Users },
  { href: '/app/agent-lab/contacts/lists', label: 'Lists', icon: ListChecks },
  { href: '/app/agent-lab/contacts/segments', label: 'Segments', icon: Filter },
  { href: '/app/agent-lab/companies', label: 'Companies', icon: Building2 },
  { href: '/app/agent-lab/deals', label: 'Deals', icon: KanbanSquare },
  { href: '/app/agent-lab/tasks', label: 'Tasks', icon: CheckSquare },
  { href: '/app/agent-lab/reports', label: 'Reports', icon: BarChart3 },
  { href: '/app/agent-lab/sequences', label: 'Sequences', icon: Repeat },
]

/** The shared app page shell (grid-fade wash, fluid container), same as the dashboard. */
export function CrmPage({ children }: { children: React.ReactNode }) {
  return (
    <Page fluid className="gap-0 pb-16">
      {children}
    </Page>
  )
}

/** Every CRM list screen: PageHeader (title, one-line description, one primary action), then ruled section tabs. */
export function CrmFrame({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
  wide?: boolean
}) {
  const path = usePathname() ?? ''
  const active = TABS.filter((t) => path === t.href || path.startsWith(`${t.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.href
  return (
    <CrmPage>
      <PageHeader title={title} description={subtitle} actions={actions} />
      <nav aria-label="Customer sections" className="mt-4 flex items-center gap-1 overflow-x-auto border-b border-border">
        {TABS.map((t) => {
          const on = active === t.href
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={on ? 'page' : undefined}
              className={cn(
                '-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors duration-300 ease-(--ease-out-soft) max-md:min-h-11',
                on ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              <t.icon className={cn('size-4', on ? 'text-primary' : 'text-muted-foreground')} />
              {t.label}
            </Link>
          )
        })}
        <Link
          href="/app/agent-lab/contacts/fields"
          aria-current={path.endsWith('/fields') ? 'page' : undefined}
          className={cn(
            '-mb-px ml-auto flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm transition-colors duration-300 ease-(--ease-out-soft) max-md:min-h-11',
            path.endsWith('/fields') ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          <SlidersHorizontal className="size-3.5" />
          Fields
        </Link>
        <Link
          href="/app/agent-lab/contacts/settings"
          aria-current={path.endsWith('/settings') ? 'page' : undefined}
          className={cn(
            '-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm transition-colors duration-300 ease-(--ease-out-soft) max-md:min-h-11',
            path.endsWith('/settings') ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          <Settings className="size-3.5" />
          Settings
        </Link>
      </nav>
      <div className="mt-8">{children}</div>
    </CrmPage>
  )
}

const HUES = [
  'bg-accent text-accent-foreground',
  'bg-success/10 text-success',
  'bg-chart-4/15 text-chart-2',
  'bg-chart-5/15 text-success',
  'bg-primary/10 text-primary',
  'bg-secondary text-foreground/70',
]
function hue(seed: string) {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return HUES[h % HUES.length]
}

export function Avatar({ name, seed, size = 32, square }: { name: string | null; seed: string; size?: number; square?: boolean }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.36)) }}
      className={cn('grid shrink-0 place-items-center font-semibold tracking-tight', square ? 'rounded-md' : 'rounded-full', hue(seed))}
    >
      {initials(name)}
    </span>
  )
}

const LC_DOT: Record<string, string> = {
  lead: 'bg-chart-4',
  prospect: 'bg-primary',
  customer: 'bg-success',
  past: 'bg-muted-foreground/50',
  other: 'bg-border',
}
export function LifecyclePill({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-foreground/85">
      <span className={cn('size-1.5 rounded-full', LC_DOT[value] ?? LC_DOT.other)} />
      {LIFECYCLE_LABEL[value] ?? value}
    </span>
  )
}

export function Tag({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex h-[22px] items-center rounded-sm border border-border bg-surface-raised px-1.5 text-meta text-muted-foreground">{children}</span>
}

export function AgentMark({ label = 'Agent' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-meta font-medium text-primary">
      <Bot className="size-3.5" />
      {label}
    </span>
  )
}

/** The dashboard's EmptyState: one sentence, one action. */
export function Empty({ icon, title, body, action }: { icon: LucideIcon; title: string; body: string; action?: React.ReactNode; compact?: boolean }) {
  return <EmptyState icon={icon} title={title} description={body} action={action} />
}

export function ErrorLine({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-y border-destructive/20 bg-destructive/5 px-4 py-3 text-sm">
      <span className="text-foreground">{message}</span>
      {onRetry ? (
        <button type="button" onClick={onRetry} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          Try again
        </button>
      ) : null}
    </div>
  )
}

/** Loading rows in the final table shape (S8 shimmer token). */
export function RowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="divide-y divide-border border-y border-border">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-12 items-center gap-4 px-2">
          <div className="skeleton-shimmer size-8 rounded-full" />
          <div className="skeleton-shimmer h-3 w-48 rounded" />
          <div className="skeleton-shimmer ml-auto h-3 w-24 rounded" />
        </div>
      ))}
    </div>
  )
}

/** Right sheet for create/edit/detail: the UI kit's Sheet (Esc, focus trap, shadow-lg) at a set width. */
export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 480,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: React.ReactNode
  footer?: React.ReactNode
  width?: number
}) {
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" style={{ width: `min(100vw, ${width}px)`, maxWidth: 'none' }} className="gap-0 bg-card p-0">
        <div className="px-6 pb-5 pt-6 pr-12">
          <SheetTitle className="text-page-title tracking-tight">{title}</SheetTitle>
          {description ? <SheetDescription className="mt-1">{description}</SheetDescription> : null}
        </div>
        <div className="flex-1 overflow-y-auto px-6 pb-6">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-border px-6 py-4">{footer}</div> : null}
      </SheetContent>
    </Sheet>
  )
}

export function FieldLabel({ htmlFor, children, hint }: { htmlFor?: string; children: React.ReactNode; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between text-[13px] font-medium text-foreground/85">
      {children}
      {hint ? <span className="text-meta font-normal text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

/** Same classes as components/ui/input.tsx (h-9 like the dashboard controls), for native inputs and selects. */
export const inputCls =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-transparent px-3 text-sm text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 max-md:h-11'

/** Saved views and view switches: the UI kit's ToggleGroup (outline, joined). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; icon?: LucideIcon; count?: number }[]
  label: string
}) {
  return (
    <ToggleGroup
      aria-label={label}
      variant="outline"
      size="sm"
      spacing={0}
      value={[value]}
      onValueChange={(v: unknown[]) => {
        const next = v[0] as T | undefined
        if (next) onChange(next)
      }}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} aria-label={o.label} className="gap-1.5 px-3 aria-pressed:bg-accent aria-pressed:text-accent-foreground max-md:h-11">
          {o.icon ? <o.icon className="size-3.5" /> : null}
          {o.label}
          {typeof o.count === 'number' ? <span className="tabular-nums opacity-70">{o.count}</span> : null}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

/**
 * Stat band from the study's statistic row (style frame 2): numbers set light, label under, ruled above and below.
 * The short Harbor line on the top rule is the page's one gradient signature (S2).
 */
export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="min-w-0 py-6 pr-6">
      <p className="text-[2rem] font-light leading-none tabular-nums tracking-[-0.02em] text-foreground">{value}</p>
      <p className="mt-2.5 text-sm text-foreground/85">{label}</p>
      {hint ? <p className="mt-0.5 text-meta text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

export function StatRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mb-8 grid grid-cols-2 border-y border-border md:grid-cols-4">
      <span aria-hidden className="absolute -top-px left-0 h-px w-40 bg-brand-gradient" />
      {children}
    </div>
  )
}
