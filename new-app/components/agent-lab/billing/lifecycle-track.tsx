"use client"

import Link from "next/link"
import { Button } from "@/components/ui/button"
import { money, shortDate } from "@/lib/billing/format"
import type { Estimate, Invoice } from "@/lib/billing/types"
import { Check, X } from "lucide-react"

/**
 * The document's life as a track under the editor header (Billing fix 2).
 * Every timestamp comes from the document the billing service returned —
 * the milestones it recorded, never a number computed here.
 */

type Step = { label: string; at?: string | null; done: boolean; bad?: boolean }

function estimateSteps(doc: Estimate): Step[] {
  const decided = doc.status === "accepted" || doc.status === "converted" || !!doc.accepted_at
  return [
    { label: "Draft", at: doc.created_at, done: true },
    { label: "Sent", at: doc.sent_at, done: !!doc.sent_at },
    { label: "Viewed", at: doc.first_viewed_at, done: !!doc.first_viewed_at },
    doc.status === "declined"
      ? { label: "Declined", at: null, done: true, bad: true }
      : { label: "Accepted", at: doc.accepted_at, done: decided },
    { label: "Converted", at: null, done: doc.status === "converted" || !!doc.invoice_id },
  ]
}

function invoiceSteps(doc: Invoice): Step[] {
  const m = doc.milestones ?? {}
  const partPaid = (doc.amount_paid_cents ?? 0) > 0 && doc.status !== "paid"
  const steps: Step[] = [
    { label: "Draft", at: doc.created_at, done: true },
    { label: "Sent", at: m.sent ?? doc.sent_at, done: !!(m.sent ?? doc.sent_at) },
    { label: "Viewed", at: m.viewed ?? doc.first_viewed_at, done: !!(m.viewed ?? doc.first_viewed_at) },
  ]
  if (partPaid) steps.push({ label: "Part paid", at: null, done: true })
  if (doc.status === "void") steps.push({ label: "Void", at: doc.voided_at, done: true, bad: true })
  else steps.push({ label: "Paid", at: m.paid ?? doc.paid_at, done: doc.status === "paid" })
  return steps
}

export function LifecycleTrack({ kind, doc, nextAction }: {
  kind: "estimate" | "invoice"
  doc: Estimate | Invoice
  /** the primary next action, rendered beside the "Next:" label when the journey is unfinished */
  nextAction?: React.ReactNode
}) {
  const steps = kind === "estimate" ? estimateSteps(doc as Estimate) : invoiceSteps(doc as Invoice)
  const current = steps.findIndex((s) => !s.done)
  const next = current >= 0 ? steps[current] : null
  return (
    <div className="rounded-[var(--radius-card)] border border-border p-4">
      <ol className="flex flex-wrap items-start gap-y-3">
        {steps.map((s, i) => (
          <li key={s.label} className="flex items-start">
            <div className="flex flex-col items-center text-center">
              <span className={`flex size-6 items-center justify-center rounded-full text-[11px] ${s.bad ? "bg-destructive text-destructive-foreground" : s.done ? "bg-primary text-primary-foreground" : i === current ? "border-2 border-primary text-primary" : "border border-border text-muted-foreground"}`}>
                {s.done ? (s.bad ? <X className="size-3.5" /> : <Check className="size-3.5" />) : i + 1}
              </span>
              <span className={`mt-1.5 text-sm ${s.done || i === current ? "font-medium" : "text-muted-foreground"}`}>{s.label}</span>
              <span className="text-meta text-muted-foreground">{s.at ? shortDate(s.at) : s.done ? "" : "Waiting"}</span>
            </div>
            {i < steps.length - 1 ? <span className={`mx-3 mt-3 h-px w-8 sm:w-12 ${steps[i + 1].done || s.done ? "bg-primary/50" : "bg-border"}`} /> : null}
          </li>
        ))}
      </ol>
      {next ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-3">
          <p className="text-sm text-muted-foreground">Next: <span className="font-medium text-foreground">{next.label.toLowerCase()}</span></p>
          {nextAction}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Jobber-style state header (Billing fix 3): the document's number, its
 * service-computed total, where it stands in words, and the one next action.
 */
export function NextActionBar({ kind, doc, onSend, onConvert, onDuplicate, onPay }: {
  kind: "estimate" | "invoice"
  doc: Estimate | Invoice
  onSend?: () => void
  onConvert?: () => void
  onDuplicate?: () => void
  onPay?: () => void
}) {
  const total = money(doc.total_cents, doc.currency)
  let sentence = ""
  let action: React.ReactNode = null
  const btn = "h-11 sm:h-9"
  if (kind === "estimate") {
    const d = doc as Estimate
    const who = d.contact?.name || "the customer"
    if (d.status === "draft") { sentence = `Draft — next: send it to ${who}`; action = onSend ? <Button size="sm" className={btn} onClick={onSend}>Send</Button> : null }
    else if (d.status === "converted") { sentence = "Converted to an invoice"; action = d.invoice_id ? <Button size="sm" variant="outline" className={btn} render={<Link href={`/app/agent-lab/invoices/${d.invoice_id}`} />}>Open the invoice</Button> : null }
    else if (d.status === "accepted") { sentence = `Accepted on ${shortDate(d.accepted_at)} — next: convert to invoice`; action = onConvert ? <Button size="sm" className={btn} onClick={onConvert}>Convert to invoice</Button> : null }
    else if (d.status === "declined") { sentence = `Declined${d.declined_reason ? ` — ${d.declined_reason}` : ""} — next: try a new version`; action = onDuplicate ? <Button size="sm" variant="outline" className={btn} onClick={onDuplicate}>Duplicate</Button> : null }
    else if (d.status === "expired") { sentence = `Expired ${shortDate(d.expires_at)} — next: duplicate it and send a fresh one`; action = onDuplicate ? <Button size="sm" variant="outline" className={btn} onClick={onDuplicate}>Duplicate</Button> : null }
    else if (d.status === "archived") { sentence = "Archived" }
    else if (d.first_viewed_at) { sentence = `Viewed ${shortDate(d.first_viewed_at)} — next: follow up with ${who}`; action = onSend ? <Button size="sm" variant="outline" className={btn} onClick={onSend}>Send again</Button> : null }
    else if (d.sent_at) { sentence = `Sent ${shortDate(d.sent_at)} — waiting for ${who} to view it`; action = onSend ? <Button size="sm" variant="outline" className={btn} onClick={onSend}>Send again</Button> : null }
    else sentence = "Not sent yet"
  } else {
    const d = doc as Invoice
    const due = money(d.amount_due_cents, d.currency)
    const pastDue = d.status !== "paid" && d.status !== "void" && d.status !== "draft" && !!d.due_date && new Date(d.due_date) < new Date() && (d.amount_due_cents ?? 0) > 0
    if (d.status === "draft") { sentence = "Draft — next: send it"; action = onSend ? <Button size="sm" className={btn} onClick={onSend}>Send</Button> : null }
    else if (d.status === "paid") { sentence = `Paid in full${d.paid_at ? ` on ${shortDate(d.paid_at)}` : ""}` }
    else if (d.status === "void") { sentence = "Void — it stays on record" }
    else if (d.status === "archived") { sentence = "Archived" }
    else if ((d.amount_paid_cents ?? 0) > 0) { sentence = `${money(d.amount_paid_cents, d.currency)} paid of ${total} — next: collect the remaining ${due}`; action = onPay ? <Button size="sm" className={btn} onClick={onPay}>Record a payment</Button> : null }
    else if (pastDue) { sentence = `Past due — ${due} was due ${shortDate(d.due_date)} — next: chase the payment`; action = onPay ? <Button size="sm" variant="outline" className={btn} onClick={onPay}>Record a payment</Button> : null }
    else { sentence = `${due} due ${d.due_date ? shortDate(d.due_date) : "on receipt"} — next: record the payment when it lands`; action = onPay ? <Button size="sm" variant="outline" className={btn} onClick={onPay}>Record a payment</Button> : null }
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm"><span className="font-medium">{doc.number}</span> <span className="text-muted-foreground">·</span> <span className="tabular-nums">{total}</span> <span className="text-muted-foreground">·</span> {sentence}</p>
      {action}
    </div>
  )
}
