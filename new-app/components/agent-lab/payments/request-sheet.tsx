"use client"

import { useEffect, useState } from "react"
import { Check, Copy, MessageSquare, Plus, QrCode } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { pay, qrUrl } from "@/lib/payments/client"
import type { Contact, PayRequest } from "@/lib/payments/types"
import { money } from "@/lib/payments/format"
import { ErrorLine, Field, areaCls, inputCls } from "./ui"

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-1.5">
      <div><div className="text-sm font-medium">{label}</div>{hint ? <div className="text-meta text-muted-foreground">{hint}</div> : null}</div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  )
}

export function ContactPicker({ value, onChange }: { value: Contact | null; onChange: (c: Contact | null) => void }) {
  const [q, setQ] = useState("")
  const [hits, setHits] = useState<Contact[]>([])
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => { pay<{ items: Contact[] }>(`contacts?q=${encodeURIComponent(q)}`).then((r) => setHits(r.items)).catch(() => setHits([])) }, 150)
    return () => clearTimeout(t)
  }, [q, open])
  if (value) {
    return (
      <div className="flex min-h-11 items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border px-3 text-sm">
        <span className="min-w-0 truncate">{value.name || value.phone}<span className="ml-2 text-muted-foreground">{value.name ? value.phone : ""}</span></span>
        <button type="button" className="h-11 shrink-0 px-2 text-meta text-muted-foreground transition-colors hover:text-foreground sm:h-8" onClick={() => onChange(null)}>Change</button>
      </div>
    )
  }
  return (
    <div className="relative">
      <input className={`${inputCls} h-11 sm:h-9`} placeholder="Search a customer by name or phone" value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true) }} aria-label="Customer" />
      {open ? (
        <div className="absolute inset-x-0 top-full z-10 mt-1 max-h-60 overflow-auto rounded-[var(--radius-control)] border border-border bg-popover shadow-md">
          {hits.length === 0 ? <p className="px-3 py-3 text-sm text-muted-foreground">No customer found.</p> : hits.map((c) => (
            <button key={c.id} type="button" className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-sm transition-colors hover:bg-muted/50" onClick={() => { onChange(c); setOpen(false); setQ("") }}>
              <span className="truncate">{c.name || "No name"}</span><span className="shrink-0 text-muted-foreground">{c.phone}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function copyText(text: string, done = "Link copied") {
  navigator.clipboard?.writeText(text).then(() => toast.success(done)).catch(() => toast.error("Could not copy"))
}

export function RequestPaymentSheet({ open, onOpenChange, contact: initial, invoiceId, amountCents, description: initialDesc, mode = "payment", onCreated }: {
  open: boolean; onOpenChange: (v: boolean) => void; contact?: Contact | null; invoiceId?: string; amountCents?: number; description?: string; mode?: "payment" | "save-card"; onCreated?: (r: PayRequest) => void
}) {
  const [contact, setContact] = useState<Contact | null>(initial ?? null)
  const [amount, setAmount] = useState(amountCents ? (amountCents / 100).toFixed(2) : "")
  const [desc, setDesc] = useState(initialDesc ?? "")
  const [tips, setTips] = useState(false)
  const [reusable, setReusable] = useState(false)
  const [save, setSave] = useState(false)
  const [text, setText] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [made, setMade] = useState<PayRequest | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const saveOnly = mode === "save-card"

  useEffect(() => {
    if (open) { setContact(initial ?? null); setAmount(amountCents ? (amountCents / 100).toFixed(2) : ""); setDesc(initialDesc ?? ""); setMade(null); setSent(null); setErr(null) }
  }, [open, initial, amountCents, initialDesc])

  const cents = Math.round(parseFloat(amount || "0") * 100)
  const canSend = !!contact && !contact.opted_out
  const valid = saveOnly ? !!contact : cents >= 50

  const submit = async () => {
    setBusy(true); setErr(null)
    try {
      const body = {
        contact_id: contact?.id, amount_cents: saveOnly ? 0 : cents, description: desc || undefined, allow_tips: tips, reusable, save_card: save,
        send: text && canSend ? "sms" : undefined, ...(invoiceId ? { kind: "invoice", ref_kind: "invoice", ref_id: invoiceId } : {}),
      }
      const r = await pay<{ request: PayRequest }>(saveOnly ? "save-card" : "requests", { method: "POST", body })
      setMade(r.request)
      setSent(r.request.sent_via ? "Text prepared. Texts are in preview until you approve sending, so nothing reached the customer yet." : null)
      onCreated?.(r.request)
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not create the request") } finally { setBusy(false) }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{made ? "Ready to share" : saveOnly ? "Save a card on file" : "Request a payment"}</SheetTitle>
          <SheetDescription>{made ? "Send the link by text, copy it, or show the code at the counter." : saveOnly ? "The customer saves a card once, so future invoices can be paid automatically." : "The customer pays on their phone. Money goes to your own Stripe account."}</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4">
          {made ? (
            <>
              <div className="flex flex-col items-center gap-3 border-b border-border pb-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrUrl(made.id)} alt="QR code for the payment link" className="size-44 rounded-[var(--radius-control)] border border-border" />
                <div className="font-light text-3xl tabular-nums tracking-tight">{saveOnly ? "Save a card" : money(made.amount_cents, made.currency)}</div>
                <div className="text-sm text-muted-foreground">{made.contact?.name || made.contact?.phone || "Anyone with the link"}{made.description ? `, ${made.description}` : ""}</div>
              </div>
              <div className="flex min-h-11 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border pl-3 text-sm">
                <span className="min-w-0 truncate text-muted-foreground">{made.url}</span>
                <Button variant="ghost" size="sm" className="h-11 shrink-0 sm:h-9" onClick={() => made.url && copyText(made.url)}><Copy className="size-4" /> Copy</Button>
              </div>
              {sent ? <p className="flex items-start gap-2 text-sm text-muted-foreground"><Check className="mt-0.5 size-4 shrink-0 text-success" /> {sent}</p> : null}
              {made.mode === "dry_run" ? <p className="text-meta text-muted-foreground">Online payments are not switched on yet, so this link opens a preview, not a real checkout.</p> : null}
              <div className="flex gap-2">
                <Button className="h-11 flex-1 sm:h-9" onClick={() => onOpenChange(false)}>Done</Button>
                <Button variant="outline" className="h-11 sm:h-9" onClick={() => setMade(null)}><Plus className="size-4" /> Another</Button>
              </div>
            </>
          ) : (
            <>
              <Field label="Customer"><ContactPicker value={contact} onChange={setContact} /></Field>
              {saveOnly ? null : (
                <>
                  <Field label="Amount"><div className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span><Input inputMode="decimal" className="h-11 pl-6 sm:h-9" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Amount" /></div></Field>
                  <Field label="What is it for"><textarea className={areaCls} rows={2} placeholder="Drain repair, deposit, or anything the customer will recognize" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
                </>
              )}
              <div className="divide-y divide-border border-y border-border">
                {saveOnly ? null : <Toggle label="Offer a tip" hint="Shows tip choices on the payment page" checked={tips} onChange={setTips} />}
                {saveOnly ? null : <Toggle label="Reusable link" hint="Can be paid more than once, like a QR code at the counter" checked={reusable} onChange={setReusable} />}
                {saveOnly ? null : <Toggle label="Ask to save the card" hint="Lets you charge it later with their consent" checked={save} onChange={setSave} />}
                <Toggle label="Text it now" hint={contact ? (contact.opted_out ? "This customer opted out of texts" : `To ${contact.phone}. Texts are in preview until you approve sending`) : "Pick a customer to text the link"} checked={text && canSend} onChange={setText} />
              </div>
              <ErrorLine>{err}</ErrorLine>
              <Button className="h-11 w-full sm:h-9" disabled={!valid || busy} onClick={submit}>
                {text && canSend ? <MessageSquare className="size-4" /> : <QrCode className="size-4" />}
                {busy ? "Creating" : saveOnly ? "Create link" : text && canSend ? `Create and text ${cents >= 50 ? money(cents) : "link"}` : "Create link"}
              </Button>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** Drop-in button for the CRM contact page, the SMS thread header and invoices. */
export function RequestPaymentButton({ contact, invoiceId, amountCents, label = "Request payment", variant = "outline", size = "sm" }: { size?: "sm" | "default"; contact?: Contact | null; invoiceId?: string; amountCents?: number; label?: string; variant?: "outline" | "default" | "ghost" }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant={variant} size={size} className="max-md:h-11" onClick={() => setOpen(true)}>{label}</Button>
      <RequestPaymentSheet open={open} onOpenChange={setOpen} contact={contact} invoiceId={invoiceId} amountCents={amountCents} />
    </>
  )
}
