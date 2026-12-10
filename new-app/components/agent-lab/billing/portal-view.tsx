"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { money, shortDate } from "@/lib/billing/format"
import type { PortalData } from "@/lib/billing/types"
import { StatusPill } from "./ui"
import { copyText } from "@/lib/copy"
import { Check, Download, FileText, LogOut, Receipt } from "lucide-react"

/**
 * The customer-facing client portal: everything the business has sent this
 * customer, what is still due, and every payment on record. Detail and pay
 * actions live on the existing public pages (/e/, /i/) — the portal is the
 * history view that ties them together. Stripe-study language: white ground,
 * navy ink, quiet tables, one Harbor gradient band in the hero.
 */
export function PortalView({ token, initial }: { token: string; initial: PortalData }) {
  const router = useRouter()
  const [signedOut, setSignedOut] = useState(false)
  const [signOutErr, setSignOutErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const { contact, business, summary, estimates, invoices, payments } = initial
  const canPay = initial.payments_available !== false
  const name = contact.name || contact.email || contact.phone || "Customer"
  const open = useMemo(() => invoices.filter((i) => i.status === "open" || i.status === "partially_paid"), [invoices])
  const openEstimates = useMemo(() => estimates.filter((e) => e.status === "sent" || e.status === "viewed"), [estimates])
  const pastDue = (i: { status: string; due_date?: string | null; amount_due_cents: number }) =>
    i.status !== "paid" && i.status !== "void" && !!i.due_date && new Date(i.due_date) < new Date() && i.amount_due_cents > 0

  const signOut = async () => {
    setSignOutErr(null)
    try {
      const r = await fetch(`/api/public-billing/portal/${token}/revoke`, { method: "POST" })
      if (!r.ok) throw new Error("Could not sign out")
      setSignedOut(true)
      router.push("/portal")
    } catch (e) {
      setSignOutErr(e instanceof Error ? e.message : "Could not sign out")
    }
  }

  const downloadCsv = () => {
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`
    const rows: string[][] = [["Type", "Number", "Title", "Status", "Total", "Amount due", "Date"]]
    for (const e of estimates) rows.push(["Estimate", e.number, e.title || "", e.status, (e.total_cents / 100).toFixed(2), "", e.created_at.slice(0, 10)])
    for (const i of invoices) rows.push(["Invoice", i.number, i.title || "", i.status, (i.total_cents / 100).toFixed(2), (i.amount_due_cents / 100).toFixed(2), i.created_at.slice(0, 10)])
    for (const p of payments) rows.push(["Payment", p.invoice_number, "", p.status, (p.amount_cents / 100).toFixed(2), "", p.paid_at.slice(0, 10)])
    const blob = new Blob([rows.map((r) => r.map(cell).join(",")).join("\n")], { type: "text/csv" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `portal-history-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  if (signedOut) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center">
        <Check className="mx-auto mb-4 size-8 text-success" />
        <h1 className="text-2xl font-light tracking-tight">Signed out</h1>
        <p className="mt-2 text-sm text-muted-foreground">This link no longer works. Ask {business.business_name || "the business"} to send a new one whenever you need it.</p>
        <Button className="mt-6" render={<Link href="/portal" />}>Request a new link</Button>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-4xl px-4 pb-16">
      <header className="flex flex-wrap items-start justify-between gap-3 pt-8">
        <div>
          <p className="text-sm font-medium">{business.business_name || "Your business"}</p>
          <h1 className="mt-1 text-3xl font-light tracking-tight">Hi, {name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Everything {business.business_name || "we"} have sent you, in one place.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void signOut()}>
          <LogOut className="size-4" /> Sign out
        </Button>
      </header>
      {signOutErr ? <p className="mt-3 text-sm text-destructive">{signOutErr}</p> : null}

      {/* Hero: one gradient band, then the numbers. */}
      <section className="mt-6 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-background">
        <div className="h-1.5 bg-brand-gradient" aria-hidden />
        <div className="flex flex-wrap items-end justify-between gap-4 p-6">
          <div>
            <p className="text-sm text-muted-foreground">Amount due</p>
            <p className="mt-1 text-4xl font-light tracking-tight tabular-nums">{money(summary.total_due_cents)}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {summary.open_count === 0 ? "Nothing outstanding — you're all paid up." : `${summary.open_count} open invoice${summary.open_count === 1 ? "" : "s"}`}
              {summary.estimates_open > 0 ? ` · ${summary.estimates_open} estimate${summary.estimates_open === 1 ? "" : "s"} waiting for your approval` : ""}
            </p>
          </div>
          <div className="text-right text-sm">
            <p className="text-muted-foreground">Paid to date</p>
            <p className="mt-1 text-xl font-light tabular-nums">{money(summary.paid_cents)}</p>
            <p className="text-muted-foreground">{summary.paid_count} payment{summary.paid_count === 1 ? "" : "s"}</p>
          </div>
        </div>
      </section>

      {open.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-lg font-medium">Needs your attention</h2>
          {!canPay ? <p className="mt-2 text-sm text-muted-foreground">Online payment is not switched on for {business.business_name || "this business"} yet. Open an invoice to see how to pay.</p> : null}
          <div className="mt-3 overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-background">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-meta text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="h-11 px-4 font-medium">Invoice</th>
                  <th className="font-medium">Due</th>
                  <th className="text-right font-medium">Amount due</th>
                  <th className="font-medium" />
                </tr>
              </thead>
              <tbody>
                {open.map((i) => (
                  <tr key={i.id} className="h-12 border-b border-border last:border-0">
                    <td className="px-4">
                      <Link className="font-medium hover:underline" href={i.url}>{i.number}</Link>
                      <span className="ml-2 text-muted-foreground">{i.title || ""}</span>
                    </td>
                    <td className="text-muted-foreground">{shortDate(i.due_date) || "—"}</td>
                    <td className="text-right tabular-nums">{money(i.amount_due_cents, i.currency)}</td>
                    <td className="pr-4 text-right">
                      <Button size="sm" variant={canPay ? "default" : "outline"} render={<Link href={i.url} />}>{canPay ? `Pay ${money(i.amount_due_cents, i.currency)}` : "How to pay"}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {openEstimates.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-lg font-medium">Estimates waiting for you</h2>
          <div className="mt-3 overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-background">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-meta text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="h-11 px-4 font-medium">Estimate</th>
                  <th className="font-medium">Expires</th>
                  <th className="text-right font-medium">Total</th>
                  <th className="font-medium" />
                </tr>
              </thead>
              <tbody>
                {openEstimates.map((e) => (
                  <tr key={e.id} className="h-12 border-b border-border last:border-0">
                    <td className="px-4">
                      <Link className="font-medium hover:underline" href={e.url}>{e.number}</Link>
                      <span className="ml-2 text-muted-foreground">{e.title || ""}</span>
                    </td>
                    <td className="text-muted-foreground">{shortDate(e.expires_at) || "—"}</td>
                    <td className="text-right tabular-nums">{money(e.total_cents, e.currency)}</td>
                    <td className="pr-4 text-right">
                      <Button size="sm" variant="outline" render={<Link href={e.url} />}>Review and approve</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium">All invoices</h2>
          <Button variant="outline" size="sm" onClick={downloadCsv}>
            <Download className="size-4" /> Download history (CSV)
          </Button>
        </div>
        {invoices.length === 0 ? (
          <p className="mt-3 rounded-[var(--radius-panel)] border border-border bg-background p-6 text-sm text-muted-foreground">No invoices yet — anything {business.business_name || "we"} send you will show up here.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-background">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-meta text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="h-11 px-4 font-medium">Invoice</th>
                  <th className="font-medium">Sent</th>
                  <th className="font-medium">Status</th>
                  <th className="text-right font-medium">Total</th>
                  <th className="text-right font-medium">Due</th>
                  <th className="font-medium" />
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id} className="h-12 border-b border-border last:border-0">
                    <td className="px-4">
                      <Link className="font-medium hover:underline" href={i.url}>{i.number}</Link>
                      <span className="ml-2 text-muted-foreground">{i.title || ""}</span>
                    </td>
                    <td className="text-muted-foreground">{shortDate(i.created_at)}</td>
                    <td><StatusPill status={i.status} pastDue={pastDue(i)} /></td>
                    <td className="text-right tabular-nums">{money(i.total_cents, i.currency)}</td>
                    <td className="text-right tabular-nums">{money(i.amount_due_cents, i.currency)}</td>
                    <td className="pr-4 text-right">
                      {i.amount_due_cents > 0 && i.status !== "void" ? (
                        <Button size="sm" variant="outline" render={<Link href={i.url} />}>{canPay ? "Pay" : "How to pay"}</Button>
                      ) : (
                        <Button size="sm" variant="ghost" render={<Link href={i.url} />}>View</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-medium">Estimates</h2>
        {estimates.length === 0 ? (
          <p className="mt-3 rounded-[var(--radius-panel)] border border-border bg-background p-6 text-sm text-muted-foreground">No estimates yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-background">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-meta text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="h-11 px-4 font-medium">Estimate</th>
                  <th className="font-medium">Sent</th>
                  <th className="font-medium">Status</th>
                  <th className="text-right font-medium">Total</th>
                  <th className="font-medium" />
                </tr>
              </thead>
              <tbody>
                {estimates.map((e) => (
                  <tr key={e.id} className="h-12 border-b border-border last:border-0">
                    <td className="px-4">
                      <Link className="font-medium hover:underline" href={e.url}>{e.number}</Link>
                      <span className="ml-2 text-muted-foreground">{e.title || ""}</span>
                    </td>
                    <td className="text-muted-foreground">{shortDate(e.created_at)}</td>
                    <td><StatusPill status={e.status} /></td>
                    <td className="text-right tabular-nums">{money(e.total_cents, e.currency)}</td>
                    <td className="pr-4 text-right">
                      <Button size="sm" variant="ghost" render={<Link href={e.url} />}>View</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-medium">Payments</h2>
        {payments.length === 0 ? (
          <p className="mt-3 rounded-[var(--radius-panel)] border border-border bg-background p-6 text-sm text-muted-foreground">No payments on record yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-background">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-meta text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="h-11 px-4 font-medium">Invoice</th>
                  <th className="font-medium">Paid</th>
                  <th className="font-medium">Method</th>
                  <th className="font-medium">Status</th>
                  <th className="text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="h-12 border-b border-border last:border-0">
                    <td className="px-4 font-medium">{p.invoice_number}</td>
                    <td className="text-muted-foreground">{shortDate(p.paid_at)}</td>
                    <td className="capitalize text-muted-foreground">{p.method.replace(/_/g, " ")}</td>
                    <td><StatusPill status={p.status} /></td>
                    <td className="pr-4 text-right tabular-nums">{money(p.amount_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="mt-10 border-t border-border pt-4 text-sm text-muted-foreground">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5"><FileText className="size-4" /> {business.business_name || ""}</span>
          {business.business_email ? <span>{business.business_email}</span> : null}
          {business.business_phone ? <span>{business.business_phone}</span> : null}
          <span className="inline-flex items-center gap-1.5"><Receipt className="size-4" /> This sign-in link expires {shortDate(initial.expires_at)}</span>
        </p>
        <p className="mt-2">
          Questions about a bill? Reply to any invoice email, or contact {business.business_name || "the business"} directly — this page never asks for a password.
        </p>
        <p className="mt-4">
          <button type="button" className="underline underline-offset-4 hover:text-foreground" onClick={() => { void copyText(window.location.href, { success: "Link copied" }).then((ok) => { if (!ok) return; setCopied(true); setTimeout(() => setCopied(false), 2000) }) }}>
            {copied ? "Link copied" : "Copy my portal link"}
          </button>
        </p>
      </footer>
    </main>
  )
}
