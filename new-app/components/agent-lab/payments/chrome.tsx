"use client"

import type { LucideIcon } from "lucide-react"
import { Banknote, CreditCard, Landmark, Wallet } from "lucide-react"
import { IconTile } from "@/components/app/page-primitives"
import { HeroHeader, HeroSurface } from "@/components/app/hero-header"
import { cn } from "@/lib/utils"

/** Payments opens like the dashboard: Harbor gradient wash hero, kicker with icon, light display title (REA study look). */
export function PayHero(props: { icon: LucideIcon; kicker: string; title: string; description?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode }) {
  return <HeroHeader {...props} />
}

export type IconStat = { label: string; value: React.ReactNode; hint?: React.ReactNode; icon: LucideIcon; tone?: "primary" | "default" | "success" | "warning" | "danger" }

/** Hero statistic row with an icon tile per figure; the first tile carries the one Harbor gradient signature. */
export function IconStats({ items }: { items: IconStat[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-border pt-5 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
      {items.map((s, i) => (
        <div key={s.label} className={cn("flex items-start gap-3", i > 0 && "lg:border-l lg:border-border lg:pl-6")}>
          <IconTile icon={s.icon} tone={s.tone ?? (i === 0 ? "primary" : "default")} />
          <div className="min-w-0">
            <dd className="text-[1.75rem] leading-8 font-light tracking-[-0.03em] tabular-nums text-foreground">{s.value}</dd>
            <dt className="text-[13px] text-muted-foreground">{s.label}</dt>
            {s.hint ? <dd className="text-xs text-muted-foreground">{s.hint}</dd> : null}
          </div>
        </div>
      ))}
    </dl>
  )
}

export function MethodTile({ method }: { method: string }) {
  const Icon = method === "ach" ? Landmark : method === "cash" ? Banknote : method === "check" ? Wallet : CreditCard
  return <IconTile icon={Icon} size="sm" />
}

/** Rounded card around a table, same surface as the dashboard panels. */
export function TableCard({ children }: { children: React.ReactNode }) {
  return <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-xs [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">{children}</div>
}

export { HeroSurface }
