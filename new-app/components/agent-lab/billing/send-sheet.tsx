"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { billing } from "@/lib/billing/client"
import { deliverySummary, money } from "@/lib/billing/format"
import type { Contact, Delivery } from "@/lib/billing/types"
import { areaCls } from "./ui"

export type SendChoice = { channels: string[]; to_phone?: string; to_email?: string; message?: string }

/** Channel and recipient choice. Prefilled from the customer; either can be changed for this send only. */
export function useSendChoice(contact?: Contact | null) {
  const [sms, setSms] = useState(true)
  const [email, setEmail] = useState(true)
  const [phone, setPhone] = useState(contact?.phone ?? "")
  const [addr, setAddr] = useState(contact?.email ?? "")
  const [message, setMessage] = useState("")
  useEffect(() => { setPhone(contact?.phone ?? ""); setAddr(contact?.email ?? ""); setEmail(!!contact?.email) }, [contact?.id, contact?.phone, contact?.email])
  const choice: SendChoice = {
    channels: [sms && phone.trim() ? "sms" : "", email && addr.trim() ? "email" : ""].filter(Boolean),
    to_phone: sms && phone.trim() ? phone.trim() : undefined,
    to_email: email && addr.trim() ? addr.trim() : undefined,
    message: message.trim() || undefined,
  }
  const fields = (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-[auto_1fr] sm:items-center">
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={sms} onChange={(e) => setSms(e.target.checked)} /> Text message</label>
        <Input className="h-11" value={phone} disabled={!sms} onChange={(e) => setPhone(e.target.value)} placeholder="Mobile number" aria-label="Text to" inputMode="tel" />
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={email} onChange={(e) => setEmail(e.target.checked)} /> Email with the PDF</label>
        <Input className="h-11" value={addr} disabled={!email} onChange={(e) => setAddr(e.target.value)} placeholder="Email address" aria-label="Email to" inputMode="email" />
      </div>
      {contact?.opted_out && sms ? <p className="text-meta text-destructive">This customer opted out of texts. The text will be skipped.</p> : null}
    </div>
  )
  const noteField = (
    <textarea className={areaCls} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Add a personal note (optional)" aria-label="Personal note" />
  )
  return { choice, fields, noteField, reset: () => setMessage("") }
}

/** Show what really happened on each channel. */
export function reportDelivery(ds: Delivery[] | undefined, verb = "Sent") {
  const r = deliverySummary(ds)
  if (r.ok) toast.success(`${verb}. ${r.text}`)
  else toast.error(r.text)
}

type ProcessorStatus = { online_payments?: boolean; pay_live?: boolean; stripe_connected?: boolean; stripe_status?: string }

/**
 * Whether the customer can pay this document online, in words, from the
 * billing service's processor status — the same source the Payments
 * settings page reads. Shown on every send review (Billing fix 1).
 */
export function PaymentReadiness() {
  const [p, setP] = useState<ProcessorStatus | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    billing<ProcessorStatus>("processor").then((r) => { if (live) setP(r) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [])
  let text = "Checking whether customers can pay online…"
  let ready = false
  if (failed) text = "We could not check the payment setup just now, so treat online payment as unavailable."
  else if (p?.online_payments) { text = "Customers can pay this online by card."; ready = true }
  else if (p && p.stripe_connected) text = "Your payment account is connected, but online payments are not live yet, so customers cannot pay this online."
  else if (p) text = "No payment account is connected yet, so customers cannot pay this online."
  return (
    <p className="text-sm text-muted-foreground">
      {text}
      {!ready && p ? <> <Link className="text-primary underline-offset-4 hover:underline" href="/app/agent-lab/payments">Payments settings</Link></> : null}
    </p>
  )
}

function channelLabel(channels: string[]) {
  const words = channels.map((c) => (c === "sms" ? "text" : c === "email" ? "email" : c))
  return words.length ? `Send by ${words.join(" and ")}` : "Send"
}

/**
 * Sending is a review step (Billing fix 1): the recipient and channels, the
 * amount the service computed, whether the customer can pay online, the note
 * edited in place, and the document itself — all on one screen before
 * anything goes out. Nothing sends from a channel-only form.
 */
export function SendSheet<T>({ open, onOpenChange, title, path, contact, onDone, verb = "Sent", preview, amountLabel, amountCents, currency, amountNote }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  title: string
  /** e.g. estimates/{id}/send */
  path: string
  contact?: Contact | null
  onDone: (r: T) => void
  verb?: string
  /** the document exactly as the customer will see it (the editor's live preview) */
  preview?: React.ReactNode
  amountLabel?: string
  /** service-computed cents — displayed only, never recomputed here */
  amountCents?: number
  currency?: string
  amountNote?: string
}) {
  const { choice, fields, noteField, reset } = useSendChoice(contact)
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try {
      const r = await billing<T & { delivery?: { deliveries?: Delivery[] } }>(path, { method: "POST", body: choice })
      reportDelivery(r.delivery?.deliveries, verb)
      reset()
      onDone(r)
      onOpenChange(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send")
    } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-4xl">
        <SheetHeader className="flex-row items-center justify-between gap-3 pr-14">
          <SheetTitle>{title}</SheetTitle>
          <Button className="h-11" disabled={busy || choice.channels.length === 0} onClick={() => void send()}>{busy ? "Sending" : channelLabel(choice.channels)}</Button>
        </SheetHeader>
        <div className="grid flex-1 gap-6 overflow-y-auto p-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <div className="space-y-5">
            <section className="space-y-2">
              <h3 className="text-section-title">Send to</h3>
              {fields}
            </section>
            {amountCents != null ? (
              <section className="space-y-1 border-t border-border pt-4">
                <div className="text-meta text-muted-foreground">{amountLabel ?? "Amount"}</div>
                <div className="text-2xl font-light tabular-nums">{money(amountCents, currency)}</div>
                {amountNote ? <p className="text-sm text-muted-foreground">{amountNote}</p> : null}
              </section>
            ) : null}
            <section className="space-y-1 border-t border-border pt-4">
              <div className="text-meta text-muted-foreground">Paying online</div>
              <PaymentReadiness />
            </section>
            <p className="text-meta text-muted-foreground">Texts and emails go out for real as soon as you press send.</p>
          </div>
          <div className="min-w-0 space-y-4">
            <section className="space-y-2">
              <h3 className="text-section-title">Your note</h3>
              {noteField}
            </section>
            {preview ? (
              <section className="space-y-2">
                <h3 className="text-section-title">What {contact?.name || "the customer"} will see</h3>
                {preview}
              </section>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
