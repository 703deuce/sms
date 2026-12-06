'use client'

import { cn } from '@/lib/utils'
import type { ScoreBand } from '@/lib/customers/types'

export function bandLabel(band: ScoreBand | string | null): string {
  if (band === 'hot') return 'Hot'
  if (band === 'warm') return 'Warm'
  if (band === 'cold') return 'Cold'
  return 'Unscored'
}

export function bandClass(band: ScoreBand | string | null): string {
  if (band === 'hot') return 'bg-success/10 text-success'
  if (band === 'warm') return 'bg-warning/10 text-warning'
  if (band === 'cold') return 'bg-muted text-muted-foreground'
  return 'bg-muted text-muted-foreground'
}

/** Lead score chip: number + band. Shown on the contact record, on deals, on Reports. */
export function ScoreBadge({ score, band, className }: { score: number | null | undefined; band: ScoreBand | string | null | undefined; className?: string }) {
  if (score === null || score === undefined) {
    return (
      <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium', bandClass(null), className)}>
        Unscored
      </span>
    )
  }
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium tabular-nums', bandClass(band ?? null), className)} title={`Lead score ${score}/100 — ${bandLabel(band ?? null)}`}>
      <span className="font-semibold">{score}</span>
      {bandLabel(band ?? null)}
    </span>
  )
}
