'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { BookOpen, CalendarClock, Headphones, MessageSquare, Phone, type LucideIcon } from 'lucide-react'
import { Page, PageHeader } from '@/components/app/page-primitives'
import { cn } from '@/lib/utils'
import { useReceptionistConfig } from './shared'

const TABS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/app/agent-lab/receptionist', label: 'Overview', icon: Headphones },
  { href: '/app/agent-lab/receptionist/greeting', label: 'Greeting & hours', icon: CalendarClock },
  { href: '/app/agent-lab/receptionist/knowledge', label: 'Knowledge & booking', icon: BookOpen },
  { href: '/app/agent-lab/receptionist/follow-up', label: 'Follow-up', icon: MessageSquare },
  { href: '/app/agent-lab/receptionist/calls', label: 'Calls', icon: Phone },
]

/**
 * Slim draft banner under the tabs on every receptionist page: edits on
 * these pages save to a draft and callers keep hearing the live setup
 * until the draft is published from the Overview review.
 */
function DraftBanner() {
  const { hasDraft, discardDraft, saving } = useReceptionistConfig()
  const [confirming, setConfirming] = useState(false)
  if (!hasDraft) return null
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5">
      <p className="text-sm font-medium">You have changes that aren’t live yet.</p>
      <p className="text-sm text-muted-foreground">Callers still hear the current live setup until you publish.</p>
      <span className="ml-auto flex items-center gap-2">
        <Link href="/app/agent-lab/receptionist#review" className="rounded-md bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground hover:opacity-90">
          Review &amp; make live
        </Link>
        {confirming ? (
          <>
            <button type="button" className="rounded-md border border-border px-3 py-1.5 text-[13px] text-destructive" disabled={saving} onClick={() => { setConfirming(false); discardDraft() }}>
              Discard for good
            </button>
            <button type="button" className="rounded-md px-2 py-1.5 text-[13px] text-muted-foreground" onClick={() => setConfirming(false)}>
              Keep
            </button>
          </>
        ) : (
          <button type="button" className="rounded-md border border-border px-3 py-1.5 text-[13px]" onClick={() => setConfirming(true)}>
            Discard
          </button>
        )}
      </span>
    </div>
  )
}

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
      <DraftBanner />
      <div className="mt-8">{children}</div>
    </Page>
  )
}

export function Card({ title, hint, children, className, id }: { title?: string; hint?: string; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn('rounded-xl border border-border bg-card p-6 sm:p-8', className)}>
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
