'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CalendarDays, CalendarRange, Clock, Cog, Presentation, type LucideIcon } from 'lucide-react'
import { Page, PageHeader } from '@/components/app/page-primitives'
import { cn } from '@/lib/utils'

const TABS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/app/agent-lab/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/app/agent-lab/calendar/booking', label: 'Booking types', icon: CalendarRange },
  { href: '/app/agent-lab/calendar/availability', label: 'Availability', icon: Clock },
  { href: '/app/agent-lab/calendar/meetings', label: 'Meetings', icon: Presentation },
  { href: '/app/agent-lab/calendar/settings', label: 'Settings', icon: Cog },
]

export function CalPage({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <Page fluid className={cn('gap-0 pb-16', className)}>
      {children}
    </Page>
  )
}

export function CalFrame({
  title,
  subtitle,
  actions,
  children,
  flush,
}: {
  title: string
  subtitle?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
  flush?: boolean
}) {
  const path = usePathname() ?? ''
  const active = TABS.filter((t) => (t.href === '/app/agent-lab/calendar' ? path === t.href : path === t.href || path.startsWith(`${t.href}/`))).sort(
    (a, b) => b.href.length - a.href.length,
  )[0]?.href
  return (
    <CalPage>
      <PageHeader title={title} description={subtitle} actions={actions} />
      <nav aria-label="Calendar sections" className="mt-4 flex items-center gap-1 overflow-x-auto border-b border-border">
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
      </nav>
      <div className={cn(flush ? 'mt-0' : 'mt-8')}>{children}</div>
    </CalPage>
  )
}

export const inputCls =
  'h-11 w-full rounded-[var(--radius-control)] border border-border bg-background px-3 text-sm outline-none transition-colors focus:border-primary focus:shadow-glow max-md:h-11'
