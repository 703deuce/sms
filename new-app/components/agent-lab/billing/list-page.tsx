"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { PageHeader } from "@/components/app/page-primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FileText, Plus, Receipt, Repeat, Wallet } from "lucide-react"
import { billing, billingUpload, useBillingLive } from "@/lib/billing/client"
import type { Estimate, Expense, ExpenseSummary, Invoice, RecurringSchedule, Stats } from "@/lib/billing/types"
import { money, relativeTime, shortDate } from "@/lib/billing/format"
import { AgentMark, BillingPage, Empty, ErrorLine, StatBand, StatusPill, inputCls } from "./ui"
import { ConfirmDialog } from "@/components/app/confirm-dialog"
import { contactLabel } from "@/lib/customers/format"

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
  { id: "recurring", label: "Recurring" },
  { id: "expenses", label: "Expenses" },
]

export function ListPage({ kind }: { kind: Kind }) {
  const router = useRouter()
  const [view, setView] = useState("all")
  const [q, setQ] = useState("")
  const [items, setItems] = useState<Row[] | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [focus, setFocus] = useState(0)
  const [schedules, setSchedules] = useState<RecurringSchedule[] | null>(null)
  const [showRecForm, setShowRecForm] = useState(false)
  const [recTemplates, setRecTemplates] = useState<Invoice[] | null>(null)
  const [recBusy, setRecBusy] = useState(false)
  const [cancelScheduleId, setCancelScheduleId] = useState<string | null>(null)
  const [recForm, setRecForm] = useState({ invoice: "", interval: "month", every: "1", next: "", autoSend: false, endAfter: "", endOn: "" })
  const [expenses, setExpenses] = useState<Expense[] | null>(null)
  const [expSummary, setExpSummary] = useState<ExpenseSummary | null>(null)
  const [showExpForm, setShowExpForm] = useState(false)
  const [expContacts, setExpContacts] = useState<{ id: string; name?: string | null; phone: string }[] | null>(null)
  const [expInvoices, setExpInvoices] = useState<Invoice[] | null>(null)
  const [expBusy, setExpBusy] = useState(false)
  const [expContactFilter, setExpContactFilter] = useState("")
  const [expStatus, setExpStatus] = useState("active")
  const [expExport, setExpExport] = useState<string | null>(null)
  // Connector choices live in context, at the point of the decision: the
  // expense-export destinations below are populated from the Billing
  // connector set's live status and only connected apps are offered.
  // Connecting happens only on the Connections page — no connect actions here.
  const [connectedApps, setConnectedApps] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (kind === "estimate" || view !== "expenses" || connectedApps) return
    void billing<{ integrations: { id: string; status: string }[] }>("integrations")
      .then((r) => setConnectedApps(new Set(r.integrations.filter((i) => i.status === "connected").map((i) => i.id))))
      .catch(() => setConnectedApps(new Set()))
  }, [connectedApps, kind, view])
  const [expExportUrl, setExpExportUrl] = useState<string | null>(null)
  const [expForm, setExpForm] = useState({ amount: "", category: "materials", vendor: "", description: "", date: new Date().toISOString().slice(0, 10), contact: "", deal: "", invoice: "", receipt: "" })
  const [expReceiptBusy, setExpReceiptBusy] = useState(false)
  const [expReceiptName, setExpReceiptName] = useState("")
  const isEst = kind === "estimate"
  const isRecurring = !isEst && view === "recurring"
  const isExpenses = !isEst && view === "expenses"
  const tabs = isEst ? EST_TABS : INV_TABS
  const href = isEst ? "/app/agent-lab/estimates" : "/app/agent-lab/invoices"

  // IV-02: a broad search ("I") answers slower than a narrow one ("INV-0013"), so an older response could land last and
  // overwrite the result. Only the newest request may write the list; the search box is debounced so typing sends one.
  const loadSeq = useRef(0)
  const [qLive, setQLive] = useState(q)
  useEffect(() => { const t = setTimeout(() => setQLive(q), 250); return () => clearTimeout(t) }, [q])
  const load = async () => {
    const seq = ++loadSeq.current
    const stale = () => seq !== loadSeq.current
    try {
      if (isExpenses) {
        const [list, sum] = await Promise.all([
          billing<{ items: Expense[] }>(`expenses?status=${encodeURIComponent(expStatus)}&contact_id=${encodeURIComponent(expContactFilter)}&q=${encodeURIComponent(q)}`),
          billing<ExpenseSummary>(`expenses/summary?contact_id=${encodeURIComponent(expContactFilter)}`),
        ])
        if (stale()) return
        setExpenses(list.items)
        setExpSummary(sum)
        setItems([])
        setErr(null)
        if (expContacts === null) {
          billing<{ items: { id: string; name?: string | null; phone: string }[] }>("contacts?limit=100")
            .then((c) => setExpContacts(c.items))
            .catch(() => setExpContacts([]))
        }
        return
      }
      if (isRecurring) {
        const [list, s] = await Promise.all([
          billing<{ items: RecurringSchedule[] }>("recurring"),
          billing<Stats>("stats"),
        ])
        if (stale()) return
        setSchedules(list.items)
        setItems([])
        setStats(s)
        setErr(null)
        return
      }
      const [list, s] = await Promise.all([
        billing<{ items: Row[] }>(`${isEst ? "estimates" : "invoices"}?view=${encodeURIComponent(view)}&q=${encodeURIComponent(q)}`),
        billing<Stats>("stats"),
      ])
      if (stale()) return
      setItems(list.items)
      setStats(s)
      setErr(null)
    } catch (e) {
      if (stale()) return
      setErr(e instanceof Error ? e.message : "Could not load")
    }
  }

  const openRecForm = async () => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000)
    d.setMinutes(0, 0, 0)
    const pad = (n: number) => String(n).padStart(2, "0")
    setRecForm((f) => ({ ...f, next: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` }))
    setShowRecForm(true)
    try {
      const list = await billing<{ items: Invoice[] }>("invoices?view=open")
      setRecTemplates(list.items)
    } catch { setRecTemplates([]) }
  }

  const createSchedule = async () => {
    if (!recForm.invoice || recBusy) return
    setRecBusy(true)
    try {
      const body: Record<string, unknown> = {
        template_invoice_id: recForm.invoice,
        interval: recForm.interval,
        every_n: Math.max(1, parseInt(recForm.every || "1", 10)),
        auto_send: recForm.autoSend,
      }
      if (recForm.next) body.next_run_at = new Date(recForm.next).toISOString()
      if (recForm.endAfter) body.max_occurrences = Math.max(1, parseInt(recForm.endAfter, 10))
      if (recForm.endOn) body.end_at = new Date(`${recForm.endOn}T23:59:59`).toISOString()
      await billing("recurring", { method: "POST", body })
      setShowRecForm(false)
      setRecForm({ invoice: "", interval: "month", every: "1", next: "", autoSend: false, endAfter: "", endOn: "" })
      await load()
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not create schedule")
    } finally {
      setRecBusy(false)
    }
  }

  const setScheduleStatus = async (id: string, status: string) => {
    if (status === "cancelled") { setCancelScheduleId(id); return }
    try {
      await billing(`recurring/${id}`, { method: "PATCH", body: { status } })
      await load()
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update schedule")
    }
  }

  const openExpForm = async () => {
    setShowExpForm(true)
    try {
      const [contacts, invs] = await Promise.all([
        billing<{ items: { id: string; name?: string | null; phone: string }[] }>("contacts?limit=100"),
        billing<{ items: Invoice[] }>("invoices?view=open"),
      ])
      setExpContacts(contacts.items)
      setExpInvoices(invs.items)
    } catch { setExpContacts([]); setExpInvoices([]) }
  }

  const createExpense = async () => {
    if (!expForm.amount || expBusy) return
    setExpBusy(true)
    try {
      const body: Record<string, unknown> = {
        amount: parseFloat(expForm.amount),
        category: expForm.category,
        expense_date: expForm.date || undefined,
        vendor: expForm.vendor || undefined,
        description: expForm.description || undefined,
        contact_id: expForm.contact || undefined,
        deal_id: expForm.deal || undefined,
        invoice_id: expForm.invoice || undefined,
        receipt_url: expForm.receipt || undefined,
      }
      await billing("expenses", { method: "POST", body })
      setShowExpForm(false)
      setExpReceiptName("")
      setExpForm({ amount: "", category: "materials", vendor: "", description: "", date: new Date().toISOString().slice(0, 10), contact: "", deal: "", invoice: "", receipt: "" })
      await load()
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not record expense")
    } finally {
      setExpBusy(false)
    }
  }

  const setExpenseStatus = async (id: string, status: string) => {
    try {
      if (status === "archived") await billing(`expenses/${id}/archive`, { method: "POST" })
      else await billing(`expenses/${id}`, { method: "PATCH", body: { status } })
      await load()
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update expense")
    }
  }

  const exportExpenses = async (dest: "sheets" | "gmail" | "quickbooks") => {
    setExpExport(null)
    setExpExportUrl(null)
    try {
      const r = await billing<{ status: string; url?: string; error?: string; to?: string }>("expenses/export", {
        method: "POST",
        body: dest === "sheets" ? { destination: "sheets" } : dest === "quickbooks" ? { destination: "quickbooks" } : { destination: "gmail", to: "anthony@transovo.ai" },
      })
      if (r.status === "exported") {
        if (r.url) setExpExportUrl(r.url)
        setExpExport(dest === "sheets" ? "Exported to Google Sheets." : dest === "quickbooks" ? "Posted to QuickBooks." : "Report emailed to anthony@transovo.ai.")
      } else {
        setExpExport(r.error ?? "Export failed.")
      }
    } catch (e) {
      setExpExport(e instanceof Error ? e.message : "Export failed.")
    }
  }

  const shownSchedules = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return schedules ?? []
    return (schedules ?? []).filter((s) => `${s.template_number ?? ""} ${s.contact_name ?? ""}`.toLowerCase().includes(needle))
  }, [schedules, q])

  useEffect(() => { void load() }, [view, qLive, kind, expContactFilter, expStatus])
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
      <ConfirmDialog open={!!cancelScheduleId} title="Cancel this schedule?" description="No more invoices will be generated from it. Invoices already created stay as they are." confirmLabel="Cancel schedule" destructive onClose={() => setCancelScheduleId(null)} onConfirm={() => { const id = cancelScheduleId; setCancelScheduleId(null); if (id) void (async () => { try { await billing(`recurring/${id}`, { method: "PATCH", body: { status: "cancelled" } }); await load() } catch (e) { setErr(e instanceof Error ? e.message : "Could not update schedule") } })() }} />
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

      {isExpenses ? (
        <>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">What each job cost — record it against the customer and the invoice, and the service shows what the job made.</p>
            <div className="flex flex-wrap gap-2">
              {connectedApps?.has("googlesheets") ? <Button size="sm" variant="outline" className="max-md:h-11" onClick={() => void exportExpenses("sheets")}>Export to Sheets</Button> : null}
              {connectedApps?.has("gmail") ? <Button size="sm" variant="outline" className="max-md:h-11" onClick={() => void exportExpenses("gmail")}>Email report</Button> : null}
              {connectedApps?.has("quickbooks") ? <Button size="sm" variant="outline" className="max-md:h-11" onClick={() => void exportExpenses("quickbooks")}>Post to QuickBooks</Button> : null}
              <Button size="sm" className="max-md:h-11" onClick={() => void openExpForm()}>
                <Plus className="size-4" /> New expense
              </Button>
            </div>
          </div>
          {expExport ? (
            <p className="mb-3 text-sm text-muted-foreground">
              {expExport}{" "}
              {expExportUrl ? <a className="underline" href={expExportUrl} target="_blank" rel="noreferrer">Open the sheet</a> : null}
            </p>
          ) : null}
          {expSummary ? (
            <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span>Total <span className="font-medium tabular-nums">{money(expSummary.total_cents)}</span> <span className="text-muted-foreground">({expSummary.count} expense{expSummary.count === 1 ? "" : "s"})</span></span>
              {expSummary.by_category[0] ? <span className="text-muted-foreground">Mostly {expSummary.by_category[0].category} · {money(expSummary.by_category[0].total_cents)}</span> : null}
              {expSummary.revenue_cents !== undefined ? (
                <span>Revenue <span className="font-medium tabular-nums">{money(expSummary.revenue_cents)}</span> · Profit <span className="font-medium tabular-nums">{money(expSummary.profit_cents ?? 0)}</span></span>
              ) : <span className="text-muted-foreground">Pick a customer below to see revenue and profit.</span>}
            </div>
          ) : null}
          <div className="mb-3 flex flex-wrap gap-2">
            <select className={inputCls} value={expContactFilter} onChange={(e) => setExpContactFilter(e.target.value)}>
              <option value="">All customers</option>
              {(expContacts ?? []).map((c) => (
                <option key={c.id} value={c.id}>{contactLabel(c)}</option>
              ))}
            </select>
            <select className={inputCls} value={expStatus} onChange={(e) => setExpStatus(e.target.value)}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          {showExpForm ? (
            <div className="mb-4 rounded-[var(--radius-panel)] border border-border p-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">Amount ($)</span>
                  <input type="number" min={0} step="0.01" placeholder="0.00" className={inputCls} value={expForm.amount} onChange={(e) => setExpForm((f) => ({ ...f, amount: e.target.value }))} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">Category</span>
                  <select className={inputCls} value={expForm.category} onChange={(e) => setExpForm((f) => ({ ...f, category: e.target.value }))}>
                    {["materials", "labor", "subcontractor", "travel", "meals", "supplies", "software", "marketing", "rent", "utilities", "other"].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">Date</span>
                  <input type="date" className={inputCls} value={expForm.date} onChange={(e) => setExpForm((f) => ({ ...f, date: e.target.value }))} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">Vendor</span>
                  <input placeholder="Who was paid" className={inputCls} value={expForm.vendor} onChange={(e) => setExpForm((f) => ({ ...f, vendor: e.target.value }))} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">What was it for</span>
                  <input placeholder="Copper fittings, install labor…" className={inputCls} value={expForm.description} onChange={(e) => setExpForm((f) => ({ ...f, description: e.target.value }))} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">Customer</span>
                  <select className={inputCls} value={expForm.contact} onChange={(e) => setExpForm((f) => ({ ...f, contact: e.target.value }))}>
                    <option value="">{expContacts === null ? "Loading…" : "No customer"}</option>
                    {(expContacts ?? []).map((c) => (
                      <option key={c.id} value={c.id}>{contactLabel(c)}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">Invoice (optional)</span>
                  <select className={inputCls} value={expForm.invoice} onChange={(e) => setExpForm((f) => ({ ...f, invoice: e.target.value }))}>
                    <option value="">{expInvoices === null ? "Loading…" : "No invoice"}</option>
                    {(expInvoices ?? []).map((inv) => (
                      <option key={inv.id} value={inv.id}>{inv.number} — {inv.contact?.name || inv.contact?.phone || ""} · {money(inv.total_cents, inv.currency)}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">Deal ID (optional)</span>
                  <input placeholder="dl_…" className={inputCls} value={expForm.deal} onChange={(e) => setExpForm((f) => ({ ...f, deal: e.target.value }))} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">Receipt (optional)</span>
                  {expForm.receipt ? (
                    <span className="flex items-center gap-2">
                      <a href={expForm.receipt} target="_blank" rel="noreferrer" title="Open receipt">
                        <img src={expForm.receipt} alt="Receipt" className="h-12 w-12 rounded-[var(--radius-control)] border border-border object-cover" />
                      </a>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">{expReceiptName || "Receipt attached"}</span>
                      <button type="button" className="shrink-0 text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => { setExpForm((f) => ({ ...f, receipt: "" })); setExpReceiptName("") }}>Remove</button>
                    </span>
                  ) : (
                    <>
                      <span className="flex gap-2">
                        <Button size="sm" variant="outline" disabled={expReceiptBusy} onClick={() => document.getElementById("exp-receipt-file")?.click()}>
                          {expReceiptBusy ? "Uploading…" : "Upload photo"}
                        </Button>
                        <input
                          id="exp-receipt-file"
                          type="file"
                          accept="image/png,image/jpeg,image/gif"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0]
                            if (!f) return
                            setExpReceiptBusy(true)
                            try {
                              const up = await billingUpload("photo", f)
                              setExpForm((frm) => ({ ...frm, receipt: up.url }))
                              setExpReceiptName(f.name)
                            } catch (err) {
                              setErr(err instanceof Error ? err.message : "Could not upload the receipt photo")
                            } finally {
                              setExpReceiptBusy(false)
                              e.target.value = ""
                            }
                          }}
                        />
                      </span>
                      <input placeholder="…or paste a receipt link https://…" className={`${inputCls} mt-2`} value={expForm.receipt} onChange={(e) => setExpForm((f) => ({ ...f, receipt: e.target.value }))} />
                    </>
                  )}
                </label>
              </div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" disabled={!expForm.amount || expBusy} onClick={() => void createExpense()}>Record expense</Button>
                <Button size="sm" variant="outline" onClick={() => setShowExpForm(false)}>Cancel</Button>
              </div>
            </div>
          ) : null}
          {expenses === null ? (
            <div className="skeleton-shimmer h-64 rounded-[var(--radius-panel)]" />
          ) : expenses.length === 0 ? (
            <Empty icon={Wallet}
              title={q ? `Nothing matches "${q}"` : "No expenses yet"}
              description={q ? "Try another search." : "Record what a job cost and the profit shows up here."}
              action={<Button onClick={() => void openExpForm()}>New expense</Button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="sticky top-0 bg-background text-left text-meta text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="h-11 pr-6 font-medium">Date</th>
                    <th className="pr-6 font-medium">Vendor</th>
                    <th className="pr-6 font-medium">What</th>
                    <th className="pr-6 font-medium">Category</th>
                    <th className="pr-6 font-medium">Customer</th>
                    <th className="pr-6 font-medium">Job</th>
                    <th className="pr-6 text-right font-medium">Amount</th>
                    <th className="font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((e) => (
                    <tr key={e.id} className="h-12 border-b border-border">
                      <td className="pr-6 text-muted-foreground">{shortDate(e.expense_date)}</td>
                      <td className="pr-6 font-medium">{e.vendor || "—"}</td>
                      <td className="max-w-[14rem] truncate pr-6 text-muted-foreground">{e.description || "—"}</td>
                      <td className="pr-6 text-muted-foreground">{e.category}</td>
                      <td className="pr-6">{e.contact_name || "—"}</td>
                      <td className="pr-6">{e.invoice_number ? <Link className="hover:underline" href={`/app/agent-lab/invoices/${e.invoice_id}`}>{e.invoice_number}</Link> : "—"}</td>
                      <td className="pr-6 text-right tabular-nums">{money(e.amount_cents)}</td>
                      <td className="whitespace-nowrap text-right">
                        {e.receipt_url ? <a href={e.receipt_url} target="_blank" rel="noreferrer" className="mr-2 text-muted-foreground underline underline-offset-4 hover:text-foreground">Receipt</a> : null}
                        {e.status === "active" ? (
                          <Button variant="ghost" size="sm" onClick={() => void setExpenseStatus(e.id, "archived")}>Archive</Button>
                        ) : (
                          <Button variant="ghost" size="sm" onClick={() => void setExpenseStatus(e.id, "active")}>Restore</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : isRecurring ? (
        <>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">Bill the same customer on a schedule — a fresh invoice is generated from the template invoice each time, with the same lines and totals.</p>
            <Button size="sm" className="max-md:h-11" onClick={() => void openRecForm()}>
              <Plus className="size-4" /> New schedule
            </Button>
          </div>
          {showRecForm ? (
            <div className="mb-4 rounded-[var(--radius-panel)] border border-border p-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">Template invoice</span>
                  <select className={inputCls} value={recForm.invoice} onChange={(e) => setRecForm((f) => ({ ...f, invoice: e.target.value }))}>
                    <option value="">{recTemplates === null ? "Loading…" : "Choose an open invoice"}</option>
                    {(recTemplates ?? []).map((inv) => (
                      <option key={inv.id} value={inv.id}>{inv.number} — {inv.contact?.name || inv.contact?.phone || ""} · {money(inv.total_cents, inv.currency)}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">Repeats every</span>
                  <span className="flex gap-2">
                    <input type="number" min={1} className={inputCls} value={recForm.every} onChange={(e) => setRecForm((f) => ({ ...f, every: e.target.value }))} />
                    <select className={inputCls} value={recForm.interval} onChange={(e) => setRecForm((f) => ({ ...f, interval: e.target.value }))}>
                      <option value="day">day(s)</option>
                      <option value="week">week(s)</option>
                      <option value="month">month(s)</option>
                      <option value="year">year(s)</option>
                    </select>
                  </span>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">First invoice</span>
                  <input type="datetime-local" className={inputCls} value={recForm.next} onChange={(e) => setRecForm((f) => ({ ...f, next: e.target.value }))} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">End after (invoices, optional)</span>
                  <input type="number" min={1} placeholder="Never" className={inputCls} value={recForm.endAfter} onChange={(e) => setRecForm((f) => ({ ...f, endAfter: e.target.value }))} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">End on (optional)</span>
                  <input type="date" className={inputCls} value={recForm.endOn} onChange={(e) => setRecForm((f) => ({ ...f, endOn: e.target.value }))} />
                </label>
                <label className="flex items-end gap-2 pb-1 text-sm">
                  <input type="checkbox" checked={recForm.autoSend} onChange={(e) => setRecForm((f) => ({ ...f, autoSend: e.target.checked }))} />
                  Send each invoice automatically (email + text)
                </label>
              </div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" disabled={!recForm.invoice || recBusy} onClick={() => void createSchedule()}>Create schedule</Button>
                <Button size="sm" variant="outline" onClick={() => setShowRecForm(false)}>Cancel</Button>
              </div>
            </div>
          ) : null}
          {schedules === null ? (
            <div className="skeleton-shimmer h-64 rounded-[var(--radius-panel)]" />
          ) : shownSchedules.length === 0 ? (
            <Empty icon={Repeat}
              title={q ? `Nothing matches "${q}"` : "No recurring schedules yet"}
              description={q ? "Try another search." : "Pick an open invoice as the template and choose how often it repeats."}
              action={<Button onClick={() => void openRecForm()}>New schedule</Button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="sticky top-0 bg-background text-left text-meta text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="h-11 pr-6 font-medium">Template</th>
                    <th className="pr-6 font-medium">Customer</th>
                    <th className="pr-6 font-medium">Repeats</th>
                    <th className="pr-6 font-medium">Next invoice</th>
                    <th className="pr-6 font-medium">Sent</th>
                    <th className="pr-6 font-medium">Auto-send</th>
                    <th className="pr-6 font-medium">Status</th>
                    <th className="font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {shownSchedules.map((s) => (
                    <tr key={s.id} className="h-12 border-b border-border">
                      <td className="pr-6 tabular-nums font-medium">
                        <Link className="hover:underline" href={`/app/agent-lab/invoices/${s.template_invoice_id}`}>{s.template_number ?? "—"}</Link>
                      </td>
                      <td className="pr-6">{s.contact_name ?? "—"}</td>
                      <td className="pr-6 text-muted-foreground">Every {s.every_n} {s.interval}{s.every_n > 1 ? "s" : ""}</td>
                      <td className="pr-6">{shortDate(s.next_run_at)}</td>
                      <td className="pr-6 tabular-nums">{s.occurrences}{s.max_occurrences ? ` / ${s.max_occurrences}` : ""}</td>
                      <td className="pr-6 text-muted-foreground">{s.auto_send ? "On" : "Off"}</td>
                      <td className="pr-6"><StatusPill status={s.status} /></td>
                      <td className="whitespace-nowrap text-right">
                        {s.status === "active" ? (
                          <Button variant="ghost" size="sm" onClick={() => void setScheduleStatus(s.id, "paused")}>Pause</Button>
                        ) : s.status === "paused" ? (
                          <Button variant="ghost" size="sm" onClick={() => void setScheduleStatus(s.id, "active")}>Resume</Button>
                        ) : null}
                        {s.status === "active" || s.status === "paused" ? (
                          <Button variant="ghost" size="sm" onClick={() => void setScheduleStatus(s.id, "cancelled")}>Cancel</Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : items === null ? (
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
