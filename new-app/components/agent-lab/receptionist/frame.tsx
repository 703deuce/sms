'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BookOpen, CalendarClock, Headphones, MessageSquare, Phone, type LucideIcon } from 'lucide-react'
import { Page, PageHeader } from '@/components/app/page-primitives'
import { cn } from '@/lib/utils'

const TABS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/app/agent-lab/receptionist', label: 'Overview', icon: Headphones },
  { href: '/app/agent-lab/receptionist/greeting', label: 'Greeting & hours', icon: CalendarClock },
  { href: '/app/agent-lab/receptionist/knowledge', label: 'Knowledge & booking', icon: BookOpen },
  { href: '/app/agent-lab/receptionist/follow-up', label: 'Follow-up', icon: MessageSquare },
  { href: '/app/agent-lab/receptionist/calls', label: 'Calls', icon: Phone },
]

export function ReceptionistFrame({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  const path = usePathname() ?? ''
  const active = TABS.filter((t) => (t.href === '/app/agent-lab/receptionist' ? path === t.href : path === t.href || path.startsWith(`${t.href}/`))).sort(
    (a, b) => b.href.length - a.href.length,
  )[0]?.href
  return (
    <Page fluid className="gap-0 pb-16">
      <PageHeader title={title} description={subtitle} actions={actions} />
      <nav aria-label="Receptionist sections" className="mt-4 flex items-center gap-1 overflow-x-auto border-b border-border">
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
      <div className="mt-8">{children}</div>
    </Page>
  )
}

export function Card({ title, hint, children, className }: { title?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border border-border bg-card p-6 sm:p-8', className)}>
      {title && <h2 className="text-xl font-light tracking-[-0.02em] sm:text-[1.35rem]">{title}</h2>}
      {hint && <p className="mt-1 text-[15px] text-muted-foreground">{hint}</p>}
      <div className={cn(title || hint ? 'mt-6' : '', 'space-y-5')}>{children}</div>
    </section>
  )
}

export function FieldRow({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div>
        <p className="text-[15px] font-medium">{label}</p>
        {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

export function Cards({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-6 xl:grid-cols-2">{children}</div>
}
