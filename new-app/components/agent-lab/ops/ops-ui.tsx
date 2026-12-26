'use client'

import Link from 'next/link'
import { AgentScopeSwitcher, useAgentScope } from './agent-scope'
import { agentHref } from '@/lib/agent-lab/team'
import { useState } from 'react'
import { Bell, CheckCheck, MessageSquare, type LucideIcon } from 'lucide-react'
import { Page } from '@/components/app/page-primitives'
import { AgentHero, GradientIcon } from './agent-hero'
import { StatusBadge } from '@/components/app/status'
import { buttonVariants } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { displayName, formatWhen, type Tone } from '@/lib/agent-lab/ops'
import { cn } from '@/lib/utils'
import { usePolled } from './use-ops-data'
import { Button } from '@/components/ui/button'

type Note = { id: number; kind: string; title: string; body: string; createdAt: string; read: boolean }

/** Bell with the runner's notifications (finished runs, reminders, failures). Marks all read when opened. */
export function NotificationsBell() {
  const { data, reload } = usePolled<{ items: Note[]; unread: number }>('/api/agent-lab/notifications')
  const [open, setOpen] = useState(false)
  const unread = data?.unread ?? 0
  const items = data?.items ?? []
  return (
    <Popover
      open={open}
      onOpenChange={(next: boolean) => {
        setOpen(next)
        if (next && unread > 0) {
          void fetch('/api/agent-lab/notifications', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } }).then(reload)
        }
      }}
    >
      <PopoverTrigger
        className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'relative')}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      >
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
          <span className="text-sm font-semibold">Notifications</span>
          {items.length > 0 && <CheckCheck className="size-4 text-muted-foreground" aria-hidden />}
        </div>
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p>
        ) : (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto">
            {items.slice(0, 20).map((n) => (
              <li key={n.id} className="px-3 py-2.5">
                <p className={cn('text-sm', !n.read && 'font-medium')}>{displayName(n.title)}</p>
                {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>}
                <p className="mt-1 text-[11px] text-muted-foreground">{formatWhen(n.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}

/**
 * Starts a NEW chat with the agent this page is about (?new=1 opens an empty thread, not the agent's existing chat): the agent picked in the header's scope switcher, else the customer's own
 * agent (the default one, never the operator's Admin agent; the same pick the Your-agent page makes on the server). A bare
 * /app/agent-lab opened whatever the chat page defaults to, which on an operator account was the Admin agent (retest Dec 8).
 */
export function ChatButton({ label = 'Chat with your agent' }: { label?: string }) {
  const { current, agents } = useAgentScope()
  const own = agents.filter((a) => a.id !== 'admin')
  const target = current ?? own.find((a) => a.is_default) ?? own[0] ?? null
  return (
    <Link href={target ? agentHref(target.id) + '&new=1' : '/app/agent-lab'} className={cn(buttonVariants({ variant: 'default' }), 'gap-2')}>
      <MessageSquare className="size-4" />
      {label}
    </Link>
  )
}

/**
 * Frame for every Agent Lab work page (Agent restyle, Dec 6 2026): the AgentHero (Harbor band, gradient icon, display title,
 * ruled stats, section tabs) then the page body with the dashboard's 32px section rhythm.
 */
export function OpsPage({
  icon,
  title,
  description,
  actions,
  children,
  agentScoped,
  stats,
  tabs,
  kicker,
}: {
  icon: LucideIcon
  title: string
  description: string
  actions?: React.ReactNode
  children: React.ReactNode
  /** Show the agent switcher in the header (pages whose data is per agent). */
  agentScoped?: boolean
  /** KpiGrid shown as the hero's ruled statistic strip. */
  stats?: React.ReactNode
  /** HeroTabs shown at the foot of the hero. */
  tabs?: React.ReactNode
  kicker?: React.ReactNode
}) {
  return (
    <Page fluid>
      <AgentHero
        icon={icon}
        kicker={kicker ?? 'Agent'}
        title={title}
        description={description}
        stats={stats}
        tabs={tabs}
        actions={
          <>
            {agentScoped && <AgentScopeSwitcher />}
            {actions}
            <ChatButton />
          </>
        }
      />
      <div className="flex flex-col gap-8">{children}</div>
    </Page>
  )
}

export function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <StatusBadge tone={tone}>{children}</StatusBadge>
}

export function OpsCard({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      data-harbor="ops-card"
      className={cn(
        'rounded-card border border-border bg-card p-5 transition-[border-color,box-shadow] duration-300 hover:border-primary/20',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function SectionHeading({ title, count, action }: { title: string; count?: number; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-section-title font-semibold">
        {title}
        {typeof count === 'number' && (
          <span className="rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-medium text-accent-foreground tabular-nums">{count}</span>
        )}
      </h2>
      {action}
    </div>
  )
}

/** A calm, honest empty state. Never stands in for data we do not have. */
export function OpsEmpty({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center rounded-card border border-border bg-card px-6 py-16 text-center">
      <GradientIcon icon={Icon} size="lg" />
      <h3 className="mt-4 text-sm font-semibold">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  )
}

export function OpsError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
      <span>Couldn&apos;t load this right now. {message}</span>
      {onRetry && (
        <Button variant="custom" type="button" onClick={onRetry} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function OpsLoading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 rounded-card" />
      ))}
    </div>
  )
}
