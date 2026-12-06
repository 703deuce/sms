'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { Activity, Lightbulb, ListChecks, Plug, Sparkles, Workflow, Droplets, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type TabKey = 'automations' | 'drips' | 'runs' | 'connections' | 'suggestions' | 'responsibilities'
export const TABS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: 'automations', label: 'Automations', icon: Workflow },
  { key: 'drips', label: 'Drip sequences', icon: Droplets },
  { key: 'runs', label: 'Run history', icon: Activity },
  { key: 'connections', label: 'Connections', icon: Plug },
  { key: 'suggestions', label: 'Suggestions', icon: Lightbulb },
  { key: 'responsibilities', label: 'Responsibilities', icon: ListChecks },
]
export const tabHref = (k: TabKey) => (k === 'automations' ? '/app/agent-lab/automations' : `/app/agent-lab/automations?tab=${k}`)

function TabsInner({ counts }: { counts?: Partial<Record<TabKey, number>> }) {
  const sp = useSearchParams()
  const active = (sp?.get('tab') as TabKey) || 'automations'
  return (
    <nav aria-label="Automation sections" className="flex items-center gap-1 overflow-x-auto border-b border-border">
      {TABS.map((t) => {
        const on = active === t.key
        const n = counts?.[t.key]
        return (
          <Link
            key={t.key}
            href={tabHref(t.key)}
            scroll={false}
            aria-current={on ? 'page' : undefined}
            className={cn(
              '-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors duration-300 ease-(--ease-out-soft) max-md:min-h-11',
              on ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <t.icon className={cn('size-4', on ? 'text-primary' : 'text-muted-foreground')} />
            {t.label}
            {n ? <span className="rounded bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">{n}</span> : null}
          </Link>
        )
      })}
    </nav>
  )
}

export function AutoTabs({ counts }: { counts?: Partial<Record<TabKey, number>> }) {
  return (
    <Suspense fallback={<div className="h-11 border-b border-border" />}>
      <TabsInner counts={counts} />
    </Suspense>
  )
}

export function useActiveTab(): TabKey {
  const sp = useSearchParams()
  const t = sp?.get('tab') as TabKey | null
  return TABS.some((x) => x.key === t) ? (t as TabKey) : 'automations'
}

export { Sparkles }
