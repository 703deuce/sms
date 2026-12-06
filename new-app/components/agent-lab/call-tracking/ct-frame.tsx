'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChartNoAxesColumn, ClipboardList, Code2, Cog, Hash, PhoneIncoming, Target, type LucideIcon } from 'lucide-react'
import { Page, PageHeader } from '@/components/app/page-primitives'
import { cn } from '@/lib/utils'

const ROOT = '/app/agent-lab/call-tracking'
const TABS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: ROOT, label: 'Overview', icon: ChartNoAxesColumn },
  { href: `${ROOT}/calls`, label: 'Calls', icon: PhoneIncoming },
  { href: `${ROOT}/forms`, label: 'Forms', icon: ClipboardList },
  { href: `${ROOT}/numbers`, label: 'Numbers', icon: Hash },
  { href: `${ROOT}/install`, label: 'Install', icon: Code2 },
  { href: `${ROOT}/conversions`, label: 'Conversions', icon: Target },
  { href: `${ROOT}/settings`, label: 'Settings', icon: Cog },
]

export function CtFrame({ title, subtitle, actions, children }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname() ?? ''
  const active = TABS.filter((t) => (t.href === ROOT ? path === t.href : path === t.href || path.startsWith(`${t.href}/`))).sort((a, b) => b.href.length - a.href.length)[0]?.href
  return (
    <Page fluid className="gap-0 pb-16">
      <PageHeader title={title} description={subtitle} actions={actions} />
      <nav aria-label="Call tracking sections" className="mt-4 flex items-center gap-1 overflow-x-auto border-b border-border">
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
