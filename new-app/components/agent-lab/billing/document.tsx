"use client"

import { isHarborAccent, money, prettyTerms, shortDate, statusLabel } from "@/lib/billing/format"
import type { Branding, Estimate, Invoice, Line } from "@/lib/billing/types"
import { StatusPill } from "./ui"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { FileText } from "lucide-react"

export type DocKind = "estimate" | "invoice"

export function optionGroups(lines: Line[]): string[] {
  const s = new Set<string>()
  for (const l of lines) if (l.option_group) s.add(l.option_group)
  return [...s]
}

export function Document({
  kind,
  doc,
  branding,
  interactive,
  chosen,
  onChoose,
  onToggleOptional,
  primary,
  className,
}: {
  kind: DocKind
  doc: Partial<Estimate & Invoice> & { lines: Line[]; number: string; status: string; currency: string; total_cents: number }
  branding?: Branding | null
  interactive?: boolean
  chosen?: string | null
  onChoose?: (g: string) => void
  onToggleOptional?: (id: string, selected: boolean) => void
  primary?: React.ReactNode
  className?: string
}) {
  const brand = branding ?? doc.branding
  const accent = brand?.accent && !isHarborAccent(brand.accent) ? brand.accent : null
  const groups = optionGroups(doc.lines)
  const picked = chosen ?? doc.chosen_option_group ?? (groups[0] ?? null)
  const visible = doc.lines.filter((l) => {
    if (!l.name?.trim()) return false
    if (l.option_group && l.option_group !== picked) return false
    return true
  })
  const amount = kind === "invoice" ? (doc.amount_due_cents ?? doc.total_cents) : doc.total_cents
  const amountLabel = kind === "invoice" ? (doc.status === "paid" ? "Paid" : "Amount due") : "Total"
  const due = kind === "invoice" ? doc.due_date : doc.expires_at
  const dueLabel = kind === "invoice" ? "Due" : "Expires"
  const depositDue = kind === "estimate" && (doc.deposit_cents ?? 0) > 0 && (doc.amount_paid_cents ?? 0) < (doc.deposit_cents ?? 0)
    ? (doc.deposit_cents ?? 0) - (doc.amount_paid_cents ?? 0)
    : 0

  return (
    <article
      className={cn("overflow-hidden rounded-[var(--radius-card)] border border-border bg-background", className)}
      style={accent ? ({ ["--doc-accent" as string]: accent } as React.CSSProperties) : undefined}
    >
      <div className={cn("h-2", accent ? "bg-[var(--doc-accent)]" : "bg-brand-gradient")} />
      <div className="px-6 py-7 sm:px-10 sm:py-9">
        <header className="flex items-start justify-between gap-4">
          <div>
            <div className="text-section-title text-foreground">{brand?.business_name || "Your business"}</div>
          </div>
          <div className="text-right">
            <div className="text-meta text-muted-foreground">{kind === "estimate" ? "Estimate" : "Invoice"}</div>
            <div className="text-section-title tabular-nums">{doc.number}</div>
            <div className="mt-1"><StatusPill status={doc.status} pastDue={kind === "invoice" && !!due && new Date(due) < new Date() && (doc.amount_due_cents ?? 0) > 0} /></div>
          </div>
        </header>

        <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="text-meta text-muted-foreground">{amountLabel}</div>
            <div className="font-light text-[40px] leading-none tracking-[-0.02em] tabular-nums text-foreground">
              {money(amount, doc.currency)}
            </div>
            {depositDue > 0 ? (
              <div className="mt-2 text-sm text-muted-foreground">Deposit due {money(depositDue, doc.currency)}</div>
            ) : null}
          </div>
          <div className="flex flex-col items-start gap-3 sm:items-end">
            {due ? (
              <div className="text-right">
                <div className="text-meta text-muted-foreground">{dueLabel}</div>
                <div className="text-sm font-medium">{shortDate(due)}</div>
              </div>
            ) : null}
            {primary}
          </div>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2">
          <div>
            <div className="text-meta text-muted-foreground">Billed to</div>
            <div className="mt-1 font-medium">{doc.contact?.name || doc.contact?.phone || "—"}</div>
            <div className="text-meta text-muted-foreground">{[doc.contact?.email, doc.contact?.phone].filter(Boolean).join("  ")}</div>
          </div>
          <div>
            <div className="text-meta text-muted-foreground">From</div>
            <div className="mt-1 font-medium">{brand?.business_name || "Your business"}</div>
            <div className="whitespace-pre-line text-meta text-muted-foreground">{[brand?.business_address, brand?.business_email, brand?.business_phone].filter(Boolean).join("\n")}</div>
          </div>
        </div>
        <div className="mt-3 text-meta text-muted-foreground">Issued {shortDate(doc.issue_date || doc.created_at)}</div>

        {groups.length > 0 ? (
          <div className="mt-8">
            <div className="text-meta text-muted-foreground">Choose a package</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {groups.map((g) => (
                <button
                  key={g}
                  type="button"
                  disabled={!interactive}
                  onClick={() => onChoose?.(g)}
                  aria-pressed={picked === g}
                  className={cn(
                    "h-11 min-w-20 rounded-[var(--radius-control)] border px-3 text-sm capitalize transition-colors duration-300 ease-out-soft",
                    picked === g ? "border-primary bg-accent text-accent-foreground" : "border-border text-foreground hover:bg-muted/50",
                    !interactive && "cursor-default",
                  )}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="mt-8">
          <div className="text-meta text-muted-foreground">Items</div>
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {visible.map((l) => (
              <li key={l.id || l.name} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium">
                    {l.name}
                    {l.optional ? <span className="text-meta font-normal text-muted-foreground">optional</span> : null}
                  </div>
                  {l.description ? <div className="text-meta text-muted-foreground">{l.description}</div> : null}
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  {interactive && l.optional ? (
                    <Switch checked={!!l.selected} onCheckedChange={(v) => l.id && onToggleOptional?.(l.id, v)} aria-label={`Add ${l.name}`} />
                  ) : null}
                  <div className="text-right">
                    <div className="text-meta tabular-nums text-muted-foreground">
                      {l.quantity_milli / 1000} × {money(l.unit_price_cents, doc.currency)}
                    </div>
                    <div className="tabular-nums">{money(l.amount_cents, doc.currency)}</div>
                  </div>
                </div>
              </li>
            ))}
            {visible.length === 0 ? (
              <li className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <FileText className="size-4" /> No items yet
              </li>
            ) : null}
          </ul>
        </div>

        <div className="mt-6 ml-auto w-full max-w-xs space-y-2 text-sm">
          <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span className="tabular-nums">{money(doc.subtotal_cents, doc.currency)}</span></div>
          {(doc.discount_cents ?? 0) > 0 ? <div className="flex justify-between text-muted-foreground"><span>Discount</span><span className="tabular-nums">-{money(doc.discount_cents, doc.currency)}</span></div> : null}
          {(doc.tax_cents ?? 0) > 0 ? <div className="flex justify-between text-muted-foreground"><span>Tax</span><span className="tabular-nums">{money(doc.tax_cents, doc.currency)}</span></div> : null}
          {kind === "invoice" && (doc.amount_paid_cents ?? 0) > 0 ? <div className="flex justify-between text-muted-foreground"><span>Paid</span><span className="tabular-nums">-{money(doc.amount_paid_cents, doc.currency)}</span></div> : null}
          <div className="flex justify-between border-t border-border pt-2 text-section-title"><span>Total</span><span className="tabular-nums">{money(doc.total_cents, doc.currency)}</span></div>
        </div>

        {doc.notes ? (
          <div className="mt-10">
            <div className="text-meta text-muted-foreground">Notes</div>
            <p className="mt-1 whitespace-pre-line text-sm">{doc.notes}</p>
          </div>
        ) : null}
        {doc.terms ? (
          <div className="mt-6">
            <div className="text-meta text-muted-foreground">Terms</div>
            <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{prettyTerms(doc.terms)}</p>
          </div>
        ) : doc.footer ? (
          <div className="mt-6">
            <div className="text-meta text-muted-foreground">Notes</div>
            <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{doc.footer}</p>
          </div>
        ) : null}
        {brand?.footer && kind === "invoice" && !doc.footer ? (
          <p className="mt-8 text-meta text-muted-foreground">{brand.footer}</p>
        ) : null}
      </div>
    </article>
  )
}

export { Button }
export function PayOrAcceptBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-4 py-3 backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-lg items-center justify-between gap-3">{children}</div>
    </div>
  )
}
