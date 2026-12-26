'use client'

import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

export type HeroTab<T extends string = string> = { value: T; label: string; count?: number; icon?: LucideIcon }

/** Underline tabs at the foot of a hero (page sections). Keyboard: arrow keys move between tabs. */
export function HeroTabs<T extends string>({ tabs, value, onChange }: { tabs: HeroTab<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" aria-label="Sections" className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
      {tabs.map((t, i) => {
        const on = t.value === value
        const Icon = t.icon
        return (
          <Button variant="custom"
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
            {typeof t.count === 'number' ? (
              <span className={cn('rounded-md px-1.5 py-0.5 text-[11px] tabular-nums', on ? 'bg-accent text-accent-foreground' : 'bg-secondary text-muted-foreground')}>{t.count}</span>
            ) : null}
          </Button>
        )
      })}
    </div>
  )
}

