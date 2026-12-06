"use client"

import { Page } from "@/components/app/page-primitives"
import { EmptyState } from "@/components/app/page-primitives"
import { cn } from "@/lib/utils"
import { statusLabel } from "@/lib/billing/format"
import type { LucideIcon } from "lucide-react"

export function BillingPage({ children, className }: { children: React.ReactNode; className?: string }) {
  return <Page fluid className={className}>{children}</Page>
}

export function StatusPill({ status, pastDue }: { status: string; pastDue?: boolean }) {
  const s = pastDue && (status === "open" || status === "partially_paid") ? "past due" : status
  const tone =
    s === "paid" || s === "accepted" || s === "converted" ? "bg-success/10 text-success" :
    s === "void" || s === "declined" || s === "expired" || s === "uncollectible" || s === "past due" ? "bg-destructive/10 text-destructive" :
    s === "partially_paid" || s === "viewed" || s === "sent" || s === "open" ? "bg-accent text-accent-foreground" :
    "bg-muted text-muted-foreground"
  return <span className={cn("inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium capitalize", tone)}>{statusLabel(s)}</span>
}

export function AgentMark({ by }: { by?: string }) {
  if (by !== "agent") return null
  return <span className="text-meta text-muted-foreground">by the agent</span>
}

export function ErrorLine({ children }: { children?: React.ReactNode }) {
  if (!children) return null
  return <p className="text-sm text-destructive">{children}</p>
}

export function Empty({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: React.ReactNode }) {
  return <EmptyState icon={Icon} title={title} description={description} action={action} />
}

export const inputCls =
  "h-9 w-full rounded-[var(--radius-control)] border border-border bg-background px-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"

export const areaCls =
  "min-h-[80px] w-full rounded-[var(--radius-control)] border border-border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"

export function StatBand({ items, signature }: { items: { label: string; value: string }[]; signature?: boolean }) {
  return (
    <div className="mb-6">
      {signature ? <div className="mb-4 h-0.5 w-16 bg-brand-gradient" /> : null}
      <div className="grid grid-cols-2 gap-x-8 gap-y-3 border-b border-border pb-5 sm:grid-cols-4">
        {items.map((it) => (
          <div key={it.label}>
            <div className="text-meta text-muted-foreground">{it.label}</div>
            <div className="font-light text-[1.75rem] leading-8 tracking-tight tabular-nums text-foreground">{it.value}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
