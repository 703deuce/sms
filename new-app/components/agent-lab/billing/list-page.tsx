"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { PageHeader } from "@/components/app/page-primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FileText, Plus, Receipt } from "lucide-react"
import { billing, useBillingLive } from "@/lib/billing/client"
import type { Estimate, Invoice, Stats } from "@/lib/billing/types"
import { money, relativeTime, shortDate } from "@/lib/billing/format"
import { AgentMark, BillingPage, Empty, ErrorLine, StatBand, StatusPill } from "./ui"

type Kind = "estimate" | "invoice"
type Row = Estimate | Invoice

const EST_TABS = [
  { id: "all", label: "All" },
  { id: "draft", label: "Draft" },
  { id: "sent", label: "Sent" },
  { id: "accepted", label: "Accepted" },
  { id: "declined", label: "Declined" },
  { id: "expired", label: "Expired" },
  { id: "archived", label: "Archived" },
]
const INV_TABS = [
  { id: "all", label: "All" },
  { id: "draft", label: "Draft" },
  { id: "open", label: "Open" },
  { id: "paid", label: "Paid" },
  { id: "past_due", label: "Past due" },
  { id: "void", label: "Void" },
  { id: "archived", label: "Archived" },
]

export function ListPage({ kind }: { kind: Kind }) {
  const router = useRouter()
  const [view, setView] = useState("all")
  const [q, setQ] = useState("")
  const [items, setItems] = useState<Row[] | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [focus, setFocus] = useState(0)
  const isEst = kind === "estimate"
  const tabs = isEst ? EST_TABS : INV_TABS
  const href = isEst ? "/app/agent-lab/estimates" : "/app/agent-lab/invoices"

  const load = async () => {
    try {
      const [list, s] = await Promise.all([
        billing<{ items: Row[] }>(`${isEst ? "estimates" : "invoices"}?view=${encodeURIComponent(view)}&q=${encodeURIComponent(q)}`),
        billing<Stats>("stats"),
      ])
      setItems(list.items)
      setStats(s)
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load")
    }
  }

  useEffect(() => { void load() }, [view, q, kind])
  useBillingLive(() => { void load() })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      if (e.key === "j") setFocus((i) => Math.min((items?.length ?? 1) - 1, i + 1))
      if (e.key === "k") setFocus((i) => Math.max(0, i - 1))
      if (e.key === "Enter" && items?.[focus]) router.push(`${href}/${items[focus].id}`)
      if (e.key === "c" || e.key === "C") router.push(`${href}/new`)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [items, focus, href, router])

  const figures = useMemo(() => {
    if (!stats) return []
    return isEst
      ? [
          { label: "Open estimates", value: String(stats.estimates_open) },
          { label: "Drafts", value: String(stats.estimates_draft) },
          { label: "Open invoices", value: String(stats.invoices_open) },
          { label: "Outstanding", value: money(stats.outstanding_cents) },
        ]
      : [
          { label: "Outstanding", value: money(stats.outstanding_cents) },
          { label: "Past due", value: money(stats.past_due_cents) },
          { label: "Paid last 30 days", value: money(stats.paid_30d_cents) },
          { label: "Avg days to pay", value: stats.avg_days_to_pay ? String(stats.avg_days_to_pay) : "—" },
        ]
  }, [stats, isEst])

  return (
    <BillingPage>
      <PageHeader
        title={isEst ? "Estimates" : "Invoices"}
        description={isEst ? "Send a quote the customer can approve, then turn it into an invoice." : "Collect what's owed, record payments, and keep a clear history."}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="max-md:h-11" render={<Link href={`${href}/reports`} />}>{isEst ? "Insights" : "Reports"}</Button>
            <Button variant="outline" size="sm" className="max-md:h-11" render={<Link href="/app/agent-lab/invoices/settings" />}>Settings</Button>
            <Button size="sm" className="max-md:h-11" render={<Link href={`${href}/new`} />}>
              <Plus className="size-4" /> New {isEst ? "estimate" : "invoice"}
            </Button>
          </div>
        }
      />
      <ErrorLine>{err}</ErrorLine>
      {figures.length ? <StatBand items={figures} signature /> : null}

      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 border-b border-border">
          {tabs.map((t) => (
            <button key={t.id} type="button" onClick={() => setView(t.id)}
              className={`h-11 px-3 text-sm transition-colors duration-300 ease-out-soft ${view === t.id ? "border-b-2 border-primary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              {t.label}
            </button>
          ))}
        </div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, number, or title" className="h-11 max-w-xs sm:h-9" />
      </div>

      {items === null ? (
        <div className="skeleton-shimmer h-64 rounded-[var(--radius-panel)]" />
      ) : items.length === 0 ? (
        <Empty icon={isEst ? FileText : Receipt}
          title={q ? `Nothing matches "${q}"` : view === "all" ? (isEst ? "No estimates yet" : "No invoices yet") : `No ${(tabs.find((t) => t.id === view)?.label ?? view).toLowerCase()} ${isEst ? "estimates" : "invoices"}`}
          description={q || view !== "all" ? "Try another tab or clear the search." : isEst ? "Create an estimate, send it, and the customer can approve it from their phone." : "Create an invoice from an accepted estimate, or start one from scratch."}
          action={<Button render={<Link href={`${href}/new`} />}>New {isEst ? "estimate" : "invoice"}</Button>} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="sticky top-0 bg-background text-left text-meta text-muted-foreground">
              <tr className="border-b border-border">
                <th className="h-11 pr-6 font-medium">Number</th>
                <th className="pr-6 font-medium">Customer</th>
                <th className="pr-6 font-medium">Title</th>
                <th className="pr-6 font-medium text-right">Amount</th>
                <th className="pr-6 font-medium">Status</th>
                <th className="font-medium">{isEst ? "Sent" : "Due"}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row, i) => {
                const inv = row as Invoice
                const pastDue = !isEst && inv.status !== "paid" && inv.status !== "void" && !!inv.due_date && new Date(inv.due_date) < new Date() && inv.amount_due_cents > 0
                const amt = isEst ? row.total_cents : inv.amount_due_cents
                return (
                  <tr key={row.id} onClick={() => router.push(`${href}/${row.id}`)}
                    onMouseEnter={() => setFocus(i)}
                    className={`h-12 cursor-pointer border-b border-border transition-colors duration-300 ease-out-soft hover:bg-muted/50 ${i === focus ? "bg-muted/50" : ""}`}>
                    <td className="pr-6 tabular-nums font-medium">{row.number}</td>
                    <td className="pr-6">{row.contact?.name || row.contact?.phone || "—"}</td>
                    <td className="max-w-[16rem] truncate pr-6 text-muted-foreground">{row.title || "—"}</td>
                    <td className="pr-6 text-right tabular-nums">{money(amt, row.currency)}</td>
                    <td className="pr-6"><StatusPill status={row.status} pastDue={pastDue} /> <AgentMark by={row.created_by} /></td>
                    <td className="text-muted-foreground">{isEst ? relativeTime(row.sent_at) || "—" : shortDate(inv.due_date) || "—"}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </BillingPage>
  )
}
