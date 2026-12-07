"use client"

import Link from "next/link"
import { Button } from "@/components/ui/button"
import { money, shortDate } from "@/lib/billing/format"
import type { Estimate, Invoice } from "@/lib/billing/types"
import { Check, X } from "lucide-react"

/**
 * The document's life as a track under the editor header (Billing fix 2), and
 * the Jobber-style next-action bar (fix 3). Both render "what happens next"
 * from the ONE derivation below (`deriveNext`) — they used to compute it
 * independently (track from milestones, bar and the track's button from status
 * alone) and disagreed: an open-but-unsent invoice's track said "Next: sent"
 * while its bar offered Record a payment. Every timestamp and total here comes
 * from the document the billing service returned, never a number computed here.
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

export type NextHandlers = {
  onSend?: () => void
  onConvert?: () => void
  onDuplicate?: () => void
  onPay?: () => void
}

type NextActionKind = "send" | "sendAgain" | "convert" | "duplicate" | "pay"

export type NextStep = {
  /** the track step this next action completes, when it is one of the track steps */
  step: string | null
  /** the words after "next:" in the bar; the track falls back to these when there is no step */
  words: string
  action: NextActionKind | null
  actionLabel: string | null
  primary: boolean
}

/**
 * THE one derivation of what happens next for a document. Rules of thumb it
 * encodes: an invoice's next action is Send until it has actually been sent —
 * Record a payment leads only once the document is out the door (sent, or a
 * part payment already landed); an estimate's next action follows its
 * milestones the same way, and a declined/expired estimate's next step is a
 * fresh version, never "Converted".
 */
export function deriveNext(kind: "estimate" | "invoice", doc: Estimate | Invoice): NextStep | null {
  if (kind === "estimate") {
    const d = doc as Estimate
    const who = d.contact?.name || "the customer"
    if (d.status === "converted" || d.status === "archived") return null
    if (d.status === "accepted") return { step: "Converted", words: "convert to invoice", action: "convert", actionLabel: "Convert to invoice", primary: true }
    if (d.status === "declined") return { step: null, words: "try a new version", action: "duplicate", actionLabel: "Duplicate", primary: false }
    if (d.status === "expired") return { step: null, words: "duplicate it and send a fresh one", action: "duplicate", actionLabel: "Duplicate", primary: false }
    if (d.status === "draft") return { step: "Sent", words: `send it to ${who}`, action: "send", actionLabel: "Send", primary: true }
    if (d.first_viewed_at) return { step: "Accepted", words: `follow up with ${who}`, action: "sendAgain", actionLabel: "Send again", primary: false }
    if (d.sent_at) return { step: "Viewed", words: "send a reminder", action: "sendAgain", actionLabel: "Send again", primary: false }
    return { step: "Sent", words: `send it to ${who}`, action: "send", actionLabel: "Send", primary: true }
  }
  const d = doc as Invoice
  if (d.status === "paid" || d.status === "void" || d.status === "archived") return null
  if (d.status === "draft") return { step: "Sent", words: "send it", action: "send", actionLabel: "Send", primary: true }
  if ((d.amount_paid_cents ?? 0) > 0) return { step: "Paid", words: `collect the remaining ${money(d.amount_due_cents, d.currency)}`, action: "pay", actionLabel: "Record a payment", primary: true }
  const m = d.milestones ?? {}
  const sent = !!((m.sent ?? d.sent_at))
  if (!sent) return { step: "Sent", words: "send it", action: "send", actionLabel: "Send", primary: true }
  const pastDue = !!d.due_date && new Date(d.due_date) < new Date() && (d.amount_due_cents ?? 0) > 0
  if (pastDue) return { step: "Paid", words: "chase the payment", action: "pay", actionLabel: "Record a payment", primary: false }
  const viewed = !!((m.viewed ?? d.first_viewed_at))
  if (!viewed) return { step: "Viewed", words: "send a reminder", action: "sendAgain", actionLabel: "Send a reminder", primary: false }
  return { step: "Paid", words: "record the payment when it lands", action: "pay", actionLabel: "Record a payment", primary: false }
}

function NextButton({ next, handlers }: { next: NextStep; handlers: NextHandlers }) {
  if (!next.action || !next.actionLabel) return null
  const fn = next.action === "send" || next.action === "sendAgain" ? handlers.onSend
    : next.action === "convert" ? handlers.onConvert
    : next.action === "duplicate" ? handlers.onDuplicate
    : handlers.onPay
  if (!fn) return null
  return <Button size="sm" variant={next.primary ? "default" : "outline"} className="h-11 sm:h-9" onClick={fn}>{next.actionLabel}</Button>
}

export function LifecycleTrack({ kind, doc, onSend, onConvert, onDuplicate, onPay }: {
  kind: "estimate" | "invoice"
  doc: Estimate | Invoice
} & NextHandlers) {
  const steps = kind === "estimate" ? estimateSteps(doc as Estimate) : invoiceSteps(doc as Invoice)
  const next = deriveNext(kind, doc)
  const current = next?.step ? steps.findIndex((s) => s.label === next.step) : -1
  const handlers: NextHandlers = { onSend, onConvert, onDuplicate, onPay }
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
          <p className="text-sm text-muted-foreground">Next: <span className="font-medium text-foreground">{next.step ? next.step.toLowerCase() : next.words}</span></p>
          <NextButton next={next} handlers={handlers} />
        </div>
      ) : null}
    </div>
  )
}

/** Where the document stands, in words — the state half of the bar's sentence. The "next:" half is deriveNext's. */
function stateSentence(kind: "estimate" | "invoice", doc: Estimate | Invoice): string {
  if (kind === "estimate") {
    const d = doc as Estimate
    const who = d.contact?.name || "the customer"
    if (d.status === "draft") return "Draft"
    if (d.status === "converted") return "Converted to an invoice"
    if (d.status === "accepted") return `Accepted on ${shortDate(d.accepted_at)}`
    if (d.status === "declined") return `Declined${d.declined_reason ? ` — ${d.declined_reason}` : ""}`
    if (d.status === "expired") return `Expired ${shortDate(d.expires_at)}`
    if (d.status === "archived") return "Archived"
    if (d.first_viewed_at) return `Viewed ${shortDate(d.first_viewed_at)}`
    if (d.sent_at) return `Sent ${shortDate(d.sent_at)} — waiting for ${who} to view it`
    return "Not sent yet"
  }
  const d = doc as Invoice
  const total = money(d.total_cents, d.currency)
  const due = money(d.amount_due_cents, d.currency)
  if (d.status === "draft") return "Draft"
  if (d.status === "paid") return `Paid in full${d.paid_at ? ` on ${shortDate(d.paid_at)}` : ""}`
  if (d.status === "void") return "Void — it stays on record"
  if (d.status === "archived") return "Archived"
  if ((d.amount_paid_cents ?? 0) > 0) return `${money(d.amount_paid_cents, d.currency)} paid of ${total}`
  const pastDue = !!d.due_date && new Date(d.due_date) < new Date() && (d.amount_due_cents ?? 0) > 0
  if (pastDue) return `Past due — ${due} was due ${shortDate(d.due_date)}`
  return `${due} due ${d.due_date ? shortDate(d.due_date) : "on receipt"}`
}

/**
 * Jobber-style state header (Billing fix 3): the document's number, its
 * service-computed total, where it stands in words, and the one next action —
 * the same next step and action the lifecycle track shows, from deriveNext.
 */
export function NextActionBar({ kind, doc, onSend, onConvert, onDuplicate, onPay }: {
  kind: "estimate" | "invoice"
  doc: Estimate | Invoice
} & NextHandlers) {
  const total = money(doc.total_cents, doc.currency)
  const next = deriveNext(kind, doc)
  const state = stateSentence(kind, doc)
  const handlers: NextHandlers = { onSend, onConvert, onDuplicate, onPay }
  const est = kind === "estimate" ? (doc as Estimate) : null
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm"><span className="font-medium">{doc.number}</span> <span className="text-muted-foreground">·</span> <span className="tabular-nums">{total}</span> <span className="text-muted-foreground">·</span> {state}{next ? <> — next: {next.words}</> : null}</p>
      {next ? <NextButton next={next} handlers={handlers} /> : null}
      {!next && est?.status === "converted" && est.invoice_id ? <Button size="sm" variant="outline" className="h-11 sm:h-9" render={<Link href={`/app/agent-lab/invoices/${est.invoice_id}`} />}>Open the invoice</Button> : null}
    </div>
  )
}
