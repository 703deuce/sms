"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { billing } from "@/lib/billing/client"
import { deliverySummary } from "@/lib/billing/format"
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
      <textarea className={areaCls} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Add a personal note (optional)" aria-label="Personal note" />
      <p className="text-meta text-muted-foreground">Texts and emails go out for real as soon as you press send.</p>
    </div>
  )
  return { choice, fields, reset: () => setMessage("") }
}

/** Show what really happened on each channel. */
export function reportDelivery(ds: Delivery[] | undefined, verb = "Sent") {
  const r = deliverySummary(ds)
  if (r.ok) toast.success(`${verb}. ${r.text}`)
  else toast.error(r.text)
}

export function SendSheet<T>({ open, onOpenChange, title, path, contact, onDone, verb = "Sent" }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  title: string
  /** e.g. estimates/{id}/send */
  path: string
  contact?: Contact | null
  onDone: (r: T) => void
  verb?: string
}) {
  const { choice, fields, reset } = useSendChoice(contact)
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader><SheetTitle>{title}</SheetTitle></SheetHeader>
        <div className="space-y-4 p-4">
          {fields}
          <Button className="h-11" disabled={busy || choice.channels.length === 0} onClick={async () => {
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
          }}>{busy ? "Sending" : "Send now"}</Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
