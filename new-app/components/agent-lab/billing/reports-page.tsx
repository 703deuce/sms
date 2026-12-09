"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { PageHeader, Panel } from "@/components/app/page-primitives"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { billing, useBillingLive } from "@/lib/billing/client"
import { money, shortDate } from "@/lib/billing/format"
import type { Contact } from "@/lib/billing/types"
import { BillingPage, ErrorLine, StatBand, inputCls } from "./ui"
import { toast } from "sonner"
import { contactLabel } from "@/lib/customers/format"

type EstReport = {
  counts: { draft: number; open: number; won: number; lost: number; sent: number; viewed: number }
  win_rate_bp: number; view_rate_bp: number; avg_value_cents: number; avg_won_value_cents: number; won_value_cents: number; open_value_cents: number
  avg_seconds_to_close: number; avg_seconds_to_first_view: number; avg_margin_bp: number
  months: { month: string; sent: number; won: number; won_value_cents: number; sent_value_cents: number }[]
}
type InvReport = { outstanding_cents: number; overdue_cents: number; collected_30d_cents: number; invoiced_30d_cents: number; avg_days_to_pay: number; due_next_7d_cents: number; tips_30d_cents: number; by_status: { status: string; count: number; total_cents: number }[] }
type Aging = { as_of: string; total_cents: number; buckets: { bucket: string; count: number; amount_cents: number; invoices: { id: string; number: string; contact_id: string; contact_name: string; due_date?: string | null; days_overdue: number; amount_due_cents: number }[] }[] }
type Payouts = { collected_by_day: { date: string; provider: string; amount_cents: number; tip_cents: number; payments: number }[]; processor_connected: boolean; note: string; payouts: unknown[] }

const pct = (bp: number) => `${(bp / 100).toFixed(bp % 100 === 0 ? 0 : 1)}%`
function dur(s: number) {
  if (!s) return "None yet"
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`
  if (s < 172800) return `${Math.round(s / 3600)} hours`
  return `${Math.round(s / 86400)} days`
}
const BUCKET: Record<string, string> = { current: "Current", "1_30": "1 to 30 days", "31_60": "31 to 60 days", "61_90": "61 to 90 days", "90_plus": "Over 90 days" }

export function EstimateReports() {
  const [r, setR] = useState<EstReport | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(() => billing<EstReport>("reports/estimates").then((x) => { setR(x); setErr(null) }).catch((e: Error) => setErr(e.message)), [])
  useEffect(() => { void load() }, [load])
  useBillingLive(() => { void load() })
  const max = Math.max(1, ...(r?.months.map((m) => m.sent_value_cents) ?? [1]))
  return (
    <BillingPage>
      <PageHeader title="Estimate insights" description="How proposals perform: what you win, how fast, and at what margin." breadcrumbs={[{ label: "Estimates", href: "/app/agent-lab/estimates" }, { label: "Insights" }]} />
      <ErrorLine>{err}</ErrorLine>
      {r ? (
        <>
          <StatBand signature items={[
            { label: "Win rate", value: pct(r.win_rate_bp) },
            { label: "Average value", value: money(r.avg_value_cents) },
            { label: "Time to close", value: dur(r.avg_seconds_to_close) },
            { label: "Average margin", value: r.avg_margin_bp ? pct(r.avg_margin_bp) : "No costs yet" },
          ]} />
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Pipeline" description="Where your estimates stand right now.">
              <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                {([["Drafts", r.counts.draft], ["Waiting on customer", r.counts.open], ["Won", r.counts.won], ["Lost or expired", r.counts.lost], ["Sent", r.counts.sent], ["Opened", r.counts.viewed]] as const).map(([k, v]) => <div key={k}><dt className="text-meta text-muted-foreground">{k}</dt><dd className="text-2xl font-light tabular-nums">{v}</dd></div>)}
              </dl>
              <p className="mt-4 text-sm text-muted-foreground">{pct(r.view_rate_bp)} of sent estimates were opened, usually within {dur(r.avg_seconds_to_first_view)}. {money(r.open_value_cents)} is waiting on an answer and {money(r.won_value_cents)} has been won, averaging {money(r.avg_won_value_cents)} each.</p>
            </Panel>
            <Panel title="By month" description="Sent value with the won share on top.">
              <ul className="space-y-3">
                {r.months.map((m) => (
                  <li key={m.month} className="grid grid-cols-[4.5rem_1fr_6rem] items-center gap-3 text-sm">
                    <span className="text-muted-foreground">{m.month}</span>
                    <span className="relative h-2.5 overflow-hidden rounded-full bg-muted"><span className="absolute inset-y-0 left-0 rounded-full bg-primary/25" style={{ width: `${(m.sent_value_cents / max) * 100}%` }} /><span className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${(m.won_value_cents / max) * 100}%` }} /></span>
                    <span className="text-right tabular-nums">{m.won} of {m.sent} won</span>
                  </li>
                ))}
                {r.months.length === 0 ? <li className="text-sm text-muted-foreground">Send your first estimate to see this fill in.</li> : null}
              </ul>
            </Panel>
          </div>
        </>
      ) : <div className="skeleton-shimmer h-64 rounded-[var(--radius-panel)]" />}
    </BillingPage>
  )
}

export function InvoiceReports() {
  const [tab, setTab] = useState("overview")
  const [inv, setInv] = useState<InvReport | null>(null)
  const [aging, setAging] = useState<Aging | null>(null)
  const [payouts, setPayouts] = useState<Payouts | null>(null)
  const [contacts, setContacts] = useState<Contact[]>([])
  const [contactId, setContactId] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      const [a, b, c, d] = await Promise.all([billing<InvReport>("reports/invoices"), billing<Aging>("reports/aging"), billing<Payouts>("reports/payouts"), billing<{ items: Contact[] }>("contacts")])
      setInv(a); setAging(b); setPayouts(c); setContacts(d.items); setErr(null)
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not load") }
  }, [])
  useEffect(() => { void load() }, [load])
  useBillingLive(() => { void load() })
  return (
    <BillingPage>
      <PageHeader title="Invoice reports" description="What is owed, how old it is, what came in, and statements for each customer." breadcrumbs={[{ label: "Invoices", href: "/app/agent-lab/invoices" }, { label: "Reports" }]} />
      <ErrorLine>{err}</ErrorLine>
      {inv ? <StatBand signature items={[{ label: "Outstanding", value: money(inv.outstanding_cents) }, { label: "Overdue", value: money(inv.overdue_cents) }, { label: "Collected, 30 days", value: money(inv.collected_30d_cents) }, { label: "Average days to pay", value: inv.avg_days_to_pay ? String(inv.avg_days_to_pay) : "None yet" }]} /> : <div className="skeleton-shimmer mb-6 h-24 rounded-[var(--radius-panel)]" />}
      <Tabs value={tab} onValueChange={setTab} className="gap-6">
        <TabsList variant="line" className="w-full justify-start overflow-x-auto border-b border-border">
          {[["overview", "Overview"], ["aging", "Aging"], ["payouts", "Payouts"], ["statements", "Statements"]].map(([v, l]) => <TabsTrigger key={v} value={v} className="h-11 flex-none px-3">{l}</TabsTrigger>)}
        </TabsList>

        <TabsContent value="overview" className="grid gap-4 lg:grid-cols-2">
          <Panel title="Coming up" description="Money due soon and money earned recently.">
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-meta text-muted-foreground">Due in the next 7 days</dt><dd className="text-2xl font-light tabular-nums">{money(inv?.due_next_7d_cents)}</dd></div>
              <div><dt className="text-meta text-muted-foreground">Invoiced, 30 days</dt><dd className="text-2xl font-light tabular-nums">{money(inv?.invoiced_30d_cents)}</dd></div>
              <div><dt className="text-meta text-muted-foreground">Tips, 30 days</dt><dd className="text-2xl font-light tabular-nums">{money(inv?.tips_30d_cents)}</dd></div>
            </dl>
          </Panel>
          <Panel title="By status">
            <ul className="divide-y divide-border text-sm">{inv?.by_status.map((s) => <li key={s.status} className="flex h-11 items-center justify-between"><span className="capitalize">{s.status.replace("_", " ")}</span><span className="tabular-nums text-muted-foreground">{s.count} invoices, {money(s.total_cents)}</span></li>)}</ul>
          </Panel>
        </TabsContent>

        <TabsContent value="aging" className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {aging?.buckets.map((b) => (
              <div key={b.bucket} className="rounded-[var(--radius-card)] border border-border p-3">
                <div className="text-meta text-muted-foreground">{BUCKET[b.bucket] ?? b.bucket}</div>
                <div className="mt-1 text-xl font-light tabular-nums">{money(b.amount_cents)}</div>
                <div className="text-meta text-muted-foreground">{b.count} invoice{b.count === 1 ? "" : "s"}</div>
              </div>
            ))}
          </div>
          <Panel title="Open invoices by age" description={`As of ${shortDate(aging?.as_of)}.`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-meta text-muted-foreground"><tr className="border-b border-border"><th className="h-11 pr-6 font-medium">Invoice</th><th className="pr-6 font-medium">Customer</th><th className="pr-6 font-medium">Due</th><th className="pr-6 font-medium">Age</th><th className="text-right font-medium">Owed</th></tr></thead>
                <tbody>
                  {aging?.buckets.flatMap((b) => b.invoices.map((i) => (
                    <tr key={i.id} className="h-12 border-b border-border last:border-0 hover:bg-muted/50">
                      <td className="pr-6 font-medium tabular-nums"><Link className="text-primary underline-offset-4 hover:underline" href={`/app/agent-lab/invoices/${i.id}`}>{i.number}</Link></td>
                      <td className="pr-6">{i.contact_name}</td>
                      <td className="pr-6 text-muted-foreground">{shortDate(i.due_date)}</td>
                      <td className="pr-6 text-muted-foreground">{i.days_overdue > 0 ? `${i.days_overdue} days late` : "Not yet due"}</td>
                      <td className="text-right tabular-nums">{money(i.amount_due_cents)}</td>
                    </tr>
                  )))}
                  {aging && aging.total_cents === 0 ? <tr><td colSpan={5} className="py-6 text-muted-foreground">Nothing is owed right now.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </Panel>
        </TabsContent>

        <TabsContent value="payouts">
          <Panel title="Collected by day" description={payouts?.note}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="text-left text-meta text-muted-foreground"><tr className="border-b border-border"><th className="h-11 pr-6 font-medium">Day</th><th className="pr-6 font-medium">Through</th><th className="pr-6 text-right font-medium">Payments</th><th className="pr-6 text-right font-medium">Tips</th><th className="text-right font-medium">Collected</th></tr></thead>
                <tbody>
                  {payouts?.collected_by_day.map((d) => <tr key={d.date + d.provider} className="h-12 border-b border-border last:border-0"><td className="pr-6">{shortDate(d.date)}</td><td className="pr-6 capitalize text-muted-foreground">{d.provider}</td><td className="pr-6 text-right tabular-nums">{d.payments}</td><td className="pr-6 text-right tabular-nums text-muted-foreground">{money(d.tip_cents)}</td><td className="text-right tabular-nums">{money(d.amount_cents)}</td></tr>)}
                  {payouts && payouts.collected_by_day.length === 0 ? <tr><td colSpan={5} className="py-6 text-muted-foreground">No payments yet.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </Panel>
        </TabsContent>

        <TabsContent value="statements">
          <Panel title="Customer statement" description="Every open invoice for one customer on a single branded page, as a PDF or sent by email.">
            <div className="flex flex-wrap items-center gap-2">
              <select className={`${inputCls} h-11 max-w-sm`} value={contactId} onChange={(e) => setContactId(e.target.value)} aria-label="Customer">
                <option value="">Choose a customer</option>{contacts.map((c) => <option key={c.id} value={c.id}>{contactLabel(c)}</option>)}
              </select>
              <Button variant="outline" className="h-11" disabled={!contactId} onClick={() => window.open(`/api/agent-lab/billing/statements/${contactId}/pdf`, "_blank")}>Open PDF</Button>
              <Button className="h-11" disabled={!contactId} onClick={async () => { try { const r = await billing<{ status: string }>(`statements/${contactId}/send`, { method: "POST", body: {} }); if (r.status === "sent") toast.success("Statement emailed to the customer"); else if (r.status === "dry_run") toast.success("Statement recorded as a preview (not sent)"); else toast.error(`Statement ${r.status.replace(/_/g, " ")}`) } catch (e) { toast.error(e instanceof Error ? e.message : "Could not send") } }}>Email it</Button>
            </div>
          </Panel>
        </TabsContent>
      </Tabs>
    </BillingPage>
  )
}
