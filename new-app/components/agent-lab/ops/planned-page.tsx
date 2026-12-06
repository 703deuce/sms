import Link from 'next/link'
import { ArrowUpRight, Clock } from 'lucide-react'
import { Page, PageHeader } from '@/components/app/page-primitives'
import type { LucideIcon } from 'lucide-react'

export type PlannedLink = { label: string; href: string; hint: string }

/**
 * Placeholder for a menu page that is planned but not built yet (Tony t2724u): title, one line on what it will do,
 * and a "Coming soon / planned" status. It shows no data. `links` points at existing pages that cover part of it today.
 */
export function PlannedPage({
  icon,
  title,
  description,
  links,
}: {
  icon: LucideIcon
  title: string
  description: string
  links?: PlannedLink[]
}) {
  return (
    <Page fluid>
      <PageHeader
        icon={icon}
        title={title}
        description={description}
        breadcrumbs={[{ label: 'Agent Lab', href: '/app/agent-lab' }, { label: title }]}
        eyebrow={
          <span
            data-testid="planned-status"
            className="inline-flex h-5 items-center gap-1 rounded-md bg-primary/15 px-1.5 text-[11px] font-medium leading-none text-primary ring-1 ring-inset ring-primary/30"
          >
            <Clock className="size-3" aria-hidden />
            Coming soon / planned
          </span>
        }
      />
      <div className="rounded-card border border-dashed border-border bg-card p-6 shadow-xs" data-testid="planned-body">
        <p className="text-sm font-medium">Not built yet</p>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          This page is on the plan and has a place in the menu so the team can see what is coming. It does not do anything yet.
        </p>
      </div>
      {links && links.length > 0 && (
        <section aria-label="Available today" className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold">Available today</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="group flex items-start justify-between gap-3 rounded-card border border-border bg-card p-4 shadow-xs transition-colors hover:border-foreground/15"
              >
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-medium">{l.label}</span>
                  <span className="text-xs text-muted-foreground">{l.hint}</span>
                </span>
                <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" aria-hidden />
              </Link>
            ))}
          </div>
        </section>
      )}
    </Page>
  )
}
