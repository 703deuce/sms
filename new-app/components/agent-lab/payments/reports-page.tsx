"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { BarChart3, CircleDollarSign, CreditCard, Download, PiggyBank, Receipt, Undo2, Users } from "lucide-react"
import { IconTile } from "@/components/app/page-primitives"
import { Button } from "@/components/ui/button"
import { exportUrl, pay, usePayLive } from "@/lib/payments/client"
import type { Report } from "@/lib/payments/types"
import { money, shortDate } from "@/lib/payments/format"
import { ErrorLine, Empty, PayPage } from "./ui"
import { IconStats, PayHero } from "./chrome"

const RANGES = [{ days: 30, label: "30 days" }, { days: 90, label: "90 days" }, { days: 365, label: "1 year" }]
const METHOD_LABEL: Record<string, string> = { card: "Card", ach: "Bank transfer", cash: "Cash", check: "Check", other: "Other" }

function ymd(d: Date) { return d.toISOString().slice(0, 10) }

export function PaymentsReportsPage() {
  const [days, setDays] = useState(90)
  const [r, setR] = useState<Report | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const range = useMemo(() => { const to = new Date(); const from = new Date(Date.now() - (days - 1) * 86_400_000); return { from: ymd(from), to: ymd(to) } }, [days])

  const load = async () => {
    try { setR(await pay<Report>(`reports/summary?from=${range.from}&to=${range.to}`)); setErr(null) } catch (e) { setErr(e instanceof Error ? e.message : "Could not load the report") }
  }
  useEffect(() => { void load() }, [range.from, range.to])
  usePayLive(() => { void load() })

  const max = Math.max(1, ...(r?.by_day.map((d) => d.gross_cents) ?? [1]))
  const total = r ? r.by_method.reduce((s, m) => s + m.amount_cents, 0) : 0

  return (
    <PayPage>
      <PayHero
        icon={BarChart3}
        kicker="Payments / Reports"
        title="What came in, and what it cost"
        description="Totals, fees, refunds, and who pays you most."
        actions={
          <>
            <Button variant="outline" size="sm" className="max-md:h-11" render={<a href={exportUrl(`from=${range.from}&to=${range.to}`)} download />}><Download className="size-4" /> Export CSV</Button>
            <Button size="sm" className="max-md:h-11" render={<Link href="/app/agent-lab/payments" />}>All payments</Button>
          </>
        }
      >
        {r && r.count > 0 ? <IconStats items={[
          { label: "Collected", value: money(r.gross_cents), icon: CircleDollarSign },
          { label: "Fees", value: money(r.fees_cents), icon: Receipt },
          { label: "Refunded", value: money(r.refunded_cents), icon: Undo2 },
          { label: "You keep", value: money(r.net_cents), icon: PiggyBank },
        ]} /> : <div className="skeleton-shimmer h-16 rounded-lg" />}
      </PayHero>
      <ErrorLine>{err}</ErrorLine>
      <div className="mb-4 mt-6 flex gap-1.5" role="group" aria-label="Date range">
        {RANGES.map((x) => (
          <button key={x.days} type="button" aria-pressed={days === x.days} onClick={() => setDays(x.days)}
            className={`h-8 rounded-full border px-3 text-meta transition-colors duration-300 ease-out-soft max-md:h-11 ${days === x.days ? "border-primary bg-accent text-accent-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>{x.label}</button>
        ))}
      </div>
      {!r ? <div className="skeleton-shimmer h-72 rounded-[var(--radius-panel)]" /> : r.count === 0 ? (
        <Empty icon={BarChart3} title="Nothing to report yet" description="Once customers pay, you will see totals, fees, refunds and your best customers here." />
      ) : (
        <>
          <section className="mb-8 rounded-xl border border-border bg-card p-5 shadow-xs">
            <h2 className="mb-4 flex items-center gap-2.5 text-section-title font-semibold"><IconTile icon={BarChart3} size="sm" />Collected by day</h2>
            <div className="flex h-40 items-end gap-px border-b border-border" role="img" aria-label={`Daily payments from ${shortDate(r.from)} to ${shortDate(r.to)}`}>
              {r.by_day.map((d) => (
                <div key={d.day} title={`${shortDate(d.day)}: ${money(d.gross_cents)}`} className="min-w-px flex-1 rounded-t-sm bg-brand-gradient opacity-80 transition-opacity hover:opacity-100" style={{ height: `${Math.max(2, (d.gross_cents / max) * 100)}%` }} />
              ))}
            </div>
            <div className="mt-1 flex justify-between text-meta text-muted-foreground"><span>{shortDate(r.from)}</span><span>{shortDate(r.to)}</span></div>
          </section>
          <div className="grid gap-6 md:grid-cols-2">
            <section className="rounded-xl border border-border bg-card p-5 shadow-xs">
              <h2 className="mb-1 flex items-center gap-2.5 text-section-title font-semibold"><IconTile icon={CreditCard} size="sm" />How people paid</h2>
              <ul className="divide-y divide-border">
                {r.by_method.map((m) => (
                  <li key={m.method} className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm">
                    <span>{METHOD_LABEL[m.method] ?? m.method}<span className="ml-2 text-muted-foreground">{m.count} {m.count === 1 ? "payment" : "payments"}</span></span>
                    <span className="tabular-nums">{money(m.amount_cents)}<span className="ml-2 text-muted-foreground">{total ? Math.round((m.amount_cents / total) * 100) : 0}%</span></span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-xl border border-border bg-card p-5 shadow-xs">
              <h2 className="mb-1 flex items-center gap-2.5 text-section-title font-semibold"><IconTile icon={Users} size="sm" />Top customers</h2>
              {r.top_customers.length === 0 ? <p className="py-3 text-sm text-muted-foreground">Payments that are not linked to a customer are left out here.</p> : (
                <ul className="divide-y divide-border">
                  {r.top_customers.map((c) => (
                    <li key={c.contact_id} className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm">
                      <Link className="min-w-0 truncate underline-offset-2 hover:underline" href={`/app/agent-lab/contacts/${c.contact_id}`}>{c.name || "Customer"}</Link>
                      <span className="tabular-nums">{money(c.amount_cents)}<span className="ml-2 text-muted-foreground">{c.count}x</span></span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-3 rounded-xl border border-border bg-card p-5 text-sm shadow-xs sm:grid-cols-4">
            <div><dt className="text-meta text-muted-foreground">Average payment</dt><dd className="tabular-nums">{money(r.avg_cents)}</dd></div>
            <div><dt className="text-meta text-muted-foreground">Tips</dt><dd className="tabular-nums">{money(r.tips_cents)}</dd></div>
            <div><dt className="text-meta text-muted-foreground">Refund rate</dt><dd className="tabular-nums">{(r.refund_rate * 100).toFixed(1)}%</dd></div>
            <div><dt className="text-meta text-muted-foreground">Disputes</dt><dd className="tabular-nums">{r.disputes}</dd></div>
          </dl>
        </>
      )}
    </PayPage>
  )
}
