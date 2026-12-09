"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { CircleDollarSign, CreditCard, Download, Hourglass, Landmark, Link2, PiggyBank, Plus, ScrollText, ShieldAlert, Undo2 } from "lucide-react"
import { toast } from "sonner"
import { IconTile } from "@/components/app/page-primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { exportUrl, pay, usePayLive } from "@/lib/payments/client"
import type { Dispute, Merchant, Payout, PayRequest, Payment, Refund, Stats } from "@/lib/payments/types"
import { customerName, dateTime, feeText, methodLabel, money, relativeTime, requestKindLabel, shortDate } from "@/lib/payments/format"
import { Empty, ErrorLine, PayPage, PayStatusPill } from "./ui"
import { IconStats, MethodTile, PayHero, TableCard } from "./chrome"
import { PaymentSheet, RequestSheetDetail } from "./detail-sheets"
import { RequestPaymentSheet } from "./request-sheet"

const TABS = [
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "requests", label: "Requests", icon: Link2 },
  { id: "refunds", label: "Refunds", icon: Undo2 },
  { id: "disputes", label: "Disputes", icon: ShieldAlert },
  { id: "payouts", label: "Payouts", icon: Landmark },
] as const
type Tab = (typeof TABS)[number]["id"]

const STATUS_FILTERS = [
  { id: "all", label: "All" },
  { id: "succeeded,partially_refunded", label: "Paid" },
  { id: "pending", label: "Processing" },
  { id: "failed", label: "Failed" },
  { id: "refunded", label: "Refunded" },
  { id: "disputed,charged_back", label: "Disputed" },
]

function ConnectionLine({ m, onConnect, busy }: { m: Merchant | null; onConnect: () => void; busy: boolean }) {
  if (!m) return null
  if (m.status === "active" && m.pay_live) return null
  const connected = m.status === "active"
  const title = connected ? "Online payments are in preview" : m.status === "expired" ? "Your Stripe connection needs to be renewed" : "Connect your Stripe account to take payments"
  const body = connected
    ? "Requests, links and texts work as a rehearsal. Nothing is charged until online payments are switched on."
    : m.status === "connecting" ? "Finish signing in to Stripe in the other tab, then come back. This page updates by itself."
    : "Payments go straight to your own Stripe account. Transovo never holds your money."
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <IconTile icon={Landmark} tone={connected ? "default" : "primary"} />
        <div><div className="text-sm font-medium">{title}</div><div className="text-meta text-muted-foreground">{body}</div></div>
      </div>
      {connected ? <Button variant="outline" size="sm" className="max-md:h-11" render={<Link href="/app/agent-lab/payments/settings" />}>Review settings</Button>
        : <Button size="sm" className="max-md:h-11" disabled={busy} onClick={onConnect}>{m.status === "expired" ? "Reconnect Stripe" : "Connect Stripe"}</Button>}
    </div>
  )
}

const NEED_STRIPE = "Connect your Stripe account first (Payments settings). Requests and saved cards go through your own Stripe."

export function PaymentsPage() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const tab: Tab = TABS.some((t) => t.id === params.get("tab")) ? (params.get("tab") as Tab) : "payments"
  const [status, setStatus] = useState("all")
  const [q, setQ] = useState("")
  const [stats, setStats] = useState<Stats | null>(null)
  const [merchant, setMerchant] = useState<Merchant | null>(null)
  // PY-10/11/12: requests and saved cards need a connected Stripe account; say so on the button instead of a 409 after the form.
  // The Payments service refuses only when it is live and Stripe is not connected (preview mode takes requests).
  const payReady = !!merchant && (merchant.status === "active" || !merchant.pay_live)
  const [payments, setPayments] = useState<Payment[] | null>(null)
  const [requests, setRequests] = useState<PayRequest[] | null>(null)
  const [refunds, setRefunds] = useState<Refund[] | null>(null)
  const [disputes, setDisputes] = useState<{ items: Dispute[]; win_rate: number | null; won: number; lost: number } | null>(null)
  const [payouts, setPayouts] = useState<{ items: Payout[]; next: Payout | null } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState<{ kind: "payment" | "request"; id: string } | null>(null)
  const [creating, setCreating] = useState<null | "payment" | "save-card">(null)
  const [busy, setBusy] = useState(false)

  const setTab = (t: Tab) => router.replace(`${pathname}${t === "payments" ? "" : `?tab=${t}`}`, { scroll: false })

  const load = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([pay<Stats>("stats"), pay<Merchant>("merchant")])
      setStats(s); setMerchant(m)
      if (tab === "payments") setPayments((await pay<{ items: Payment[] }>(`payments?status=${encodeURIComponent(status === "all" ? "" : status)}&q=${encodeURIComponent(q)}&limit=200`)).items)
      if (tab === "requests") setRequests((await pay<{ items: PayRequest[] }>(`requests?q=${encodeURIComponent(q)}`)).items)
      if (tab === "refunds") setRefunds((await pay<{ items: Refund[] }>("refunds")).items)
      if (tab === "disputes") setDisputes(await pay("disputes"))
      if (tab === "payouts") setPayouts(await pay("payouts"))
      setErr(null)
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not load payments") }
  }, [tab, status, q])

  useEffect(() => { void load() }, [load])
  usePayLive(() => { void load() })

  const connect = async () => {
    setBusy(true)
    try {
      const r = await pay<{ url: string }>("merchant/connect", { method: "POST", body: { provider: "stripe" } })
      window.open(r.url, "_blank", "noopener")
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not start the connection") } finally { setBusy(false) }
  }
  // After the owner finishes signing in to Stripe in the other tab, re-check when they come back.
  useEffect(() => {
    if (merchant?.status !== "connecting") return
    const onFocus = () => { void pay("merchant/refresh", { method: "POST" }).then(() => load()).catch(() => {}) }
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [merchant?.status, load])

  const decide = async (id: string, verb: "approve" | "reject") => {
    try { await pay(`refunds/${id}/${verb}`, { method: "POST", body: {} }); toast.success(verb === "approve" ? "Refund approved and sent" : "Refund declined"); await load() }
    catch (e) { toast.error(e instanceof Error ? e.message : "That did not work") }
  }

  const figures = useMemo(() => !stats ? [] : [
    { label: "Collected, 30 days", value: money(stats.gross_cents), icon: CircleDollarSign },
    { label: "You keep after fees", value: money(stats.net_cents), icon: PiggyBank },
    { label: "Waiting on customers", value: String(stats.open_requests), icon: Hourglass },
    { label: "Next payout", value: stats.next_payout ? money(stats.next_payout.amount_cents) : "None yet", icon: Landmark },
  ], [stats])

  const pendingRefunds = stats?.pending_refunds ?? 0
  const openDisputes = stats?.open_disputes ?? 0

  return (
    <PayPage>
      <PayHero
        icon={CreditCard}
        kicker="Payments"
        title="Get paid, your way"
        description="Money in from your customers, paid straight to your own Stripe account."
        actions={
          <>
            <Button variant="outline" size="sm" className="max-md:h-11" render={<Link href="/app/agent-lab/payments/reports" />}>Reports</Button>
            <Button variant="outline" size="sm" className="max-md:h-11" render={<Link href="/app/agent-lab/payments/settings" />}>Settings</Button>
            <Button size="sm" className="max-md:h-11" disabled={!payReady} title={payReady ? undefined : NEED_STRIPE} onClick={() => setCreating("payment")}><Plus className="size-4" /> Request payment</Button>
          </>
        }
      >
        {figures.length ? <IconStats items={figures} /> : <div className="skeleton-shimmer h-16 rounded-lg" />}
      </PayHero>
      <ErrorLine>{err}</ErrorLine>
      <div className="mt-4 empty:hidden"><ConnectionLine m={merchant} onConnect={connect} busy={busy} /></div>

      <div className="mb-3 mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 border-b border-border" role="tablist" aria-label="Payments sections">
          {TABS.map((t) => {
            const n = t.id === "refunds" ? pendingRefunds : t.id === "disputes" ? openDisputes : 0
            return (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={`h-11 px-3 text-sm transition-colors duration-300 ease-out-soft ${tab === t.id ? "border-b-2 border-primary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                <t.icon className="mr-1.5 inline size-4 align-[-3px]" aria-hidden />{t.label}{n ? <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground">{n}</span> : null}
              </button>
            )
          })}
        </div>
        {tab === "payments" || tab === "requests" ? <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, or last 4" className="h-11 max-w-xs sm:h-9" aria-label="Search" /> : null}
      </div>

      {tab === "payments" ? (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map((f) => (
                <button key={f.id} type="button" onClick={() => setStatus(f.id)} aria-pressed={status === f.id}
                  className={`h-8 rounded-full border px-3 text-meta transition-colors duration-300 ease-out-soft max-md:h-11 ${status === f.id ? "border-primary bg-accent text-accent-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>{f.label}</button>
              ))}
            </div>
            <Button variant="ghost" size="sm" className="max-md:h-11" render={<a href={exportUrl(status === "all" ? "" : `status=${encodeURIComponent(status)}`)} download />}><Download className="size-4" /> Export CSV</Button>
          </div>
          {payments === null ? <div className="skeleton-shimmer h-64 rounded-[var(--radius-panel)]" /> : payments.length === 0 ? (
            <Empty icon={CreditCard} title="No payments yet" description="Request a payment by text, link or QR code, or let customers pay an invoice online. Paid amounts show up here as they arrive."
              action={<Button disabled={!payReady} title={payReady ? undefined : NEED_STRIPE} onClick={() => setCreating("payment")}>Request payment</Button>} />
          ) : (
            <TableCard>
              <table className="w-full min-w-[720px] text-sm">
                <thead className="sticky top-0 bg-muted/50 text-left text-meta text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="h-11 pr-6 font-medium">Date</th><th className="pr-6 font-medium">Customer</th><th className="pr-6 font-medium">For</th>
                    <th className="pr-6 font-medium">Method</th><th className="pr-6 text-right font-medium">Amount</th><th className="hidden pr-6 text-right font-medium lg:table-cell">Fee</th>
                    <th className="hidden pr-6 text-right font-medium lg:table-cell">Net</th><th className="font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} tabIndex={0} onClick={() => setOpen({ kind: "payment", id: p.id })} onKeyDown={(e) => { if (e.key === "Enter") setOpen({ kind: "payment", id: p.id }) }}
                      className="h-12 cursor-pointer border-b border-border transition-colors duration-300 ease-out-soft hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none">
                      <td className="whitespace-nowrap pr-6 text-muted-foreground">{dateTime(p.paid_at || p.created_at)}</td>
                      <td className="max-w-[12rem] truncate pr-6 font-medium">{customerName(p)}</td>
                      <td className="max-w-[14rem] truncate pr-6 text-muted-foreground">{p.description || "—"}</td>
                      <td className="whitespace-nowrap pr-6 text-muted-foreground"><span className="inline-flex items-center gap-2"><MethodTile method={p.method} />{methodLabel(p)}</span></td>
                      <td className="pr-6 text-right tabular-nums">{money(p.amount_cents, p.currency)}</td>
                      <td className="hidden pr-6 text-right tabular-nums text-muted-foreground lg:table-cell">{feeText(p, (n) => money(n, p.currency))}</td>
                      <td className="hidden pr-6 text-right tabular-nums lg:table-cell">{money(p.net_cents - p.refunded_cents, p.currency)}</td>
                      <td><PayStatusPill status={p.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableCard>
          )}
        </>
      ) : null}

      {tab === "requests" && requests && requests.length > 0 ? (
        <div className="mb-3 flex justify-end"><Button variant="ghost" size="sm" className="max-md:h-11" disabled={!payReady} title={payReady ? undefined : NEED_STRIPE} onClick={() => setCreating("save-card")}><ScrollText className="size-4" /> Ask a customer to save a card</Button></div>
      ) : null}
      {tab === "requests" ? (
        requests === null ? <div className="skeleton-shimmer h-64 rounded-[var(--radius-panel)]" /> : requests.length === 0 ? (
          <Empty icon={Link2} title="No payment requests yet" description="Create a link, text it to a customer, or print the QR code. You will see when they open it and when they pay."
            action={<div className="flex gap-2"><Button disabled={!payReady} title={payReady ? undefined : NEED_STRIPE} onClick={() => setCreating("payment")}>Request payment</Button><Button variant="outline" disabled={!payReady} title={payReady ? undefined : NEED_STRIPE} onClick={() => setCreating("save-card")}>Save a card</Button></div>} />
        ) : (
          <TableCard>
            <table className="w-full min-w-[640px] text-sm">
              <thead className="sticky top-0 bg-muted/50 text-left text-meta text-muted-foreground">
                <tr className="border-b border-border"><th className="h-11 pr-6 font-medium">Created</th><th className="pr-6 font-medium">Customer</th><th className="pr-6 font-medium">For</th><th className="pr-6 text-right font-medium">Amount</th><th className="pr-6 font-medium">Sent</th><th className="font-medium">Status</th></tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id} tabIndex={0} onClick={() => setOpen({ kind: "request", id: r.id })} onKeyDown={(e) => { if (e.key === "Enter") setOpen({ kind: "request", id: r.id }) }}
                    className="h-12 cursor-pointer border-b border-border transition-colors duration-300 ease-out-soft hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none">
                    <td className="whitespace-nowrap pr-6 text-muted-foreground">{dateTime(r.created_at)}</td>
                    <td className="max-w-[12rem] truncate pr-6 font-medium">{customerName(r)}</td>
                    <td className="max-w-[14rem] truncate pr-6 text-muted-foreground">{r.description || requestKindLabel(r)}</td>
                    <td className="pr-6 text-right tabular-nums">{r.kind === "setup" ? "Card" : money(r.amount_cents, r.currency)}</td>
                    <td className="whitespace-nowrap pr-6 text-muted-foreground">{r.sent_at ? relativeTime(r.sent_at) : "Not sent"}</td>
                    <td><PayStatusPill status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        )
      ) : null}

      {tab === "refunds" ? (
        refunds === null ? <div className="skeleton-shimmer h-48 rounded-[var(--radius-panel)]" /> : refunds.length === 0 ? (
          <Empty icon={Undo2} title="No refunds" description="Refund a payment from its details. Refunds the agent asks for wait here for your approval." />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            {refunds.map((r) => (
              <li key={r.id} className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm">
                <button type="button" className="flex min-w-0 items-center gap-3 text-left" onClick={() => setOpen({ kind: "payment", id: r.payment_id })}>
                  <IconTile icon={Undo2} size="sm" tone={r.status === "pending_approval" ? "warning" : "default"} />
                  <span className="min-w-0"><span className="font-medium tabular-nums">{money(r.amount_cents)}</span>
                  <span className="ml-2 text-muted-foreground">{r.reason || "No reason given"}{r.requested_by === "agent" ? ", asked by the agent" : ""}</span>
                  {r.error ? <span className="block text-meta text-destructive">{r.error}</span> : null}</span>
                </button>
                <div className="flex items-center gap-2">
                  <span className="text-meta text-muted-foreground">{dateTime(r.created_at)}</span>
                  <PayStatusPill status={r.status} />
                  {r.status === "pending_approval" ? (
                    <>
                      <Button size="sm" className="max-md:h-11" onClick={() => decide(r.id, "approve")}>Approve</Button>
                      <Button size="sm" variant="ghost" className="max-md:h-11" onClick={() => decide(r.id, "reject")}>Decline</Button>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )
      ) : null}

      {tab === "disputes" ? (
        disputes === null ? <div className="skeleton-shimmer h-48 rounded-[var(--radius-panel)]" /> : disputes.items.length === 0 ? (
          <Empty icon={ShieldAlert} title="No disputes" description="If a customer disputes a charge with their bank, it shows up here with the date evidence is due." />
        ) : (
          <>
            <p className="mb-3 text-sm text-muted-foreground">{disputes.won} won, {disputes.lost} lost{disputes.win_rate !== null ? `, ${Math.round(disputes.win_rate * 100)}% win rate` : ""}. Submit evidence in your Stripe dashboard.</p>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs">
              {disputes.items.map((d) => (
                <li key={d.id} className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm">
                  <button type="button" className="flex min-w-0 items-center gap-3 text-left" onClick={() => d.payment_id && setOpen({ kind: "payment", id: d.payment_id })}>
                    <IconTile icon={ShieldAlert} size="sm" tone={d.status.includes("needs_response") ? "danger" : "default"} />
                    <span className="min-w-0"><span className="font-medium tabular-nums">{money(d.amount_cents, d.currency)}</span>
                    <span className="ml-2 text-muted-foreground">{customerName(d)}{d.reason ? `, ${d.reason.replace(/_/g, " ")}` : ""}</span></span>
                  </button>
                  <div className="flex items-center gap-3">
                    {d.evidence_due_by ? <span className="text-meta text-muted-foreground">Evidence due {shortDate(d.evidence_due_by)}</span> : null}
                    <PayStatusPill status={d.status} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )
      ) : null}

      {tab === "payouts" ? (
        payouts === null ? <div className="skeleton-shimmer h-48 rounded-[var(--radius-panel)]" /> : payouts.items.length === 0 ? (
          <Empty icon={Landmark} title="No payouts yet" description="Stripe pays collected money out to your bank on its own schedule. Each payout will be listed here with its arrival date." />
        ) : (
          <TableCard>
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-meta text-muted-foreground"><tr className="border-b border-border"><th className="h-11 pr-6 font-medium">Arrives</th><th className="pr-6 text-right font-medium">Amount</th><th className="pr-6 font-medium">Type</th><th className="font-medium">Status</th></tr></thead>
            <tbody>
              {payouts.items.map((p) => (
                <tr key={p.id} className="h-12 border-b border-border">
                  <td className="pr-6">{p.arrival_date ? shortDate(p.arrival_date) : "—"}</td>
                  <td className="pr-6 text-right tabular-nums">{money(p.amount_cents, p.currency)}</td>
                  <td className="pr-6 capitalize text-muted-foreground">{p.method || "standard"}</td>
                  <td><PayStatusPill status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          </TableCard>
        )
      ) : null}

      <PaymentSheet id={open?.kind === "payment" ? open.id : null} onClose={() => setOpen(null)} onChanged={() => void load()} />
      <RequestSheetDetail id={open?.kind === "request" ? open.id : null} onClose={() => setOpen(null)} onChanged={() => void load()} />
      <RequestPaymentSheet open={creating !== null} onOpenChange={(v) => { if (!v) setCreating(null) }} mode={creating === "save-card" ? "save-card" : "payment"} onCreated={() => { setTab("requests"); void load() }} />
    </PayPage>
  )
}
