"use client"

import { cn } from "@/lib/utils"
import { payStatus } from "@/lib/payments/format"

export { BillingPage as PayPage, Empty, ErrorLine, StatBand, AgentMark, inputCls, areaCls } from "@/components/agent-lab/billing/ui"

const GOOD = new Set(["succeeded", "paid", "won", "approved"])
const BAD = new Set(["failed", "disputed", "charged_back", "needs_response", "warning_needs_response", "lost", "rejected"])
const LIVE = new Set(["pending", "open", "pending_approval", "under_review", "in_transit"])

export function PayStatusPill({ status }: { status: string }) {
  const tone = GOOD.has(status) ? "bg-success/10 text-success" : BAD.has(status) ? "bg-destructive/10 text-destructive" : LIVE.has(status) ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"
  return <span className={cn("inline-flex h-5 items-center whitespace-nowrap rounded-full px-2 text-[11px] font-medium", tone)}>{payStatus(status)}</span>
}

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint ? <span className="text-meta text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

/** A ruled label/value row used by detail sheets. */
export function Row({ label, children, muted }: { label: string; children: React.ReactNode; muted?: boolean }) {
  return (
    <div className="flex min-h-10 items-start justify-between gap-6 border-b border-border py-2 text-sm last:border-b-0">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 text-right tabular-nums", muted && "text-muted-foreground")}>{children}</dd>
    </div>
  )
}
