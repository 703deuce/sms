'use client'

import type { Deal, Stage, StageHistoryEntry } from '@/lib/customers/types'
import { cn } from '@/lib/utils'

/**
 * The deal's life as a bar: one connected segment per pipeline stage, width by the
 * days the deal actually spent there (from the service's stage_history), the run it
 * completed in the Harbor gradient, its current stage marked with a pulsing dot,
 * and a won/lost terminal state in words. Stages never entered stay quiet.
 */
export function StageProgress({ deal, stages, history }: { deal: Deal; stages: Stage[]; history: StageHistoryEntry[] }) {
  const open = stages.filter((s) => s.kind === 'open')
  const end = deal.closed_at ?? new Date().toISOString()
  const daysIn = new Map<string, number>()
  history.forEach((h, i) => {
    if (!h.stage_id) return
    const until = history[i + 1]?.entered_at ?? end
    const days = Math.max(0, (new Date(until).getTime() - new Date(h.entered_at).getTime()) / 86400000)
    daysIn.set(h.stage_id, (daysIn.get(h.stage_id) ?? 0) + days)
  })
  const terminal = deal.status === 'won' || deal.status === 'lost' ? stages.find((s) => s.kind === deal.status) : null

  return (
    <div>
      <div className="flex items-end gap-1.5" role="img" aria-label={`Stage progress: ${history.map((h) => h.stage_name).join(', ')}`}>
        {open.map((s) => {
          const days = daysIn.get(s.id)
          const visited = days !== undefined
          const isCurrent = deal.status === 'open' && deal.stage_id === s.id
          return (
            <div key={s.id} className="min-w-[72px]" style={{ flexGrow: visited ? Math.max(days, 0.4) : 0.6, flexBasis: 0 }}>
              <div className={cn('relative h-1.5 rounded-full', visited ? (isCurrent ? 'bg-primary' : 'bg-brand-gradient') : 'bg-border')}>
                {isCurrent ? <span className="absolute -top-[3px] right-0 size-3 animate-pulse rounded-full border-2 border-background bg-primary" /> : null}
              </div>
              <p className={cn('mt-2 truncate text-[12px]', isCurrent ? 'font-medium text-foreground' : 'text-muted-foreground')} title={s.name}>
                {s.name}
              </p>
              <p className="text-[11.5px] tabular-nums text-muted-foreground">
                {visited ? (isCurrent ? `${fmtDays(days)} so far` : fmtDays(days)) : '—'}
              </p>
            </div>
          )
        })}
        {terminal ? (
          <div className="min-w-[72px]" style={{ flexGrow: 0.6, flexBasis: 0 }}>
            <div className={cn('h-1.5 rounded-full', deal.status === 'won' ? 'bg-success' : 'bg-muted-foreground/40')} />
            <p className={cn('mt-2 truncate text-[12px] font-medium', deal.status === 'won' ? 'text-success' : 'text-muted-foreground')}>{terminal.name}</p>
            <p className="text-[11.5px] tabular-nums text-muted-foreground">
              {deal.closed_at ? new Date(deal.closed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function fmtDays(d: number): string {
  if (d < 1) return 'today'
  const r = Math.round(d)
  return `${r} day${r === 1 ? '' : 's'}`
}
