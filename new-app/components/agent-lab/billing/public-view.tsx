"use client"

import { useEffect, useState } from "react"
import { Document, PayOrAcceptBar } from "./document"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { areaCls } from "./ui"
import { money, shortDate } from "@/lib/billing/format"
import type { Estimate, Invoice, Line } from "@/lib/billing/types"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Check } from "lucide-react"

type Kind = "estimate" | "invoice"

export function PublicView({ kind, token, initial }: { kind: Kind; token: string; initial: Estimate | Invoice }) {
  const [doc, setDoc] = useState(initial)
  const [chosen, setChosen] = useState((initial as Estimate).chosen_option_group || null)
  const [lines, setLines] = useState<Line[]>(initial.lines)
  const [open, setOpen] = useState<null | "accept" | "changes" | "decline" | "pay">(null)
  const [name, setName] = useState("")
  const [message, setMessage] = useState("")
  const closed = (s: string) => ["accepted", "paid", "declined", "converted", "expired", "void"].includes(s)
  const [done, setDone] = useState(closed(doc.status))
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    void fetch(`/api/public-billing/${kind}/${token}/view`, { method: "POST" }).catch(() => {})
  }, [kind, token])

  const display = { ...doc, lines, chosen_option_group: chosen || (doc as Estimate).chosen_option_group } as Estimate & Invoice

  async function post(path: string, body: unknown) {
    const r = await fetch(`/api/public-billing/${kind}/${token}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    const data = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(data.error || "Something went wrong")
    return data
  }

  const primary = kind === "estimate" && !["accepted", "declined", "converted", "expired"].includes(doc.status) ? (
    <Button size="lg" className="max-md:hidden h-11" onClick={() => setOpen("accept")}>Accept</Button>
  ) : kind === "invoice" && (doc as Invoice).amount_due_cents > 0 && doc.status !== "void" ? (
    <Button size="lg" className="max-md:hidden h-11" onClick={() => setOpen("pay")}>Pay {money((doc as Invoice).amount_due_cents, doc.currency)}</Button>
  ) : null

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 pb-28 sm:py-14">
      <Document
        kind={kind}
        doc={display}
        branding={doc.branding}
        interactive={kind === "estimate" && !done}
        chosen={chosen}
        onChoose={setChosen}
        onToggleOptional={(id, selected) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, selected } : l)))}
        primary={primary}
        className="shadow-sm"
      />

      {kind === "estimate" && !["accepted", "declined", "converted", "expired"].includes(doc.status) ? (
        <div className="mt-6 hidden flex-wrap gap-2 md:flex">
          <Button variant="outline" onClick={() => setOpen("changes")}>Request changes</Button>
          <Button variant="ghost" onClick={() => setOpen("decline")}>Decline</Button>
          <a className="ml-auto text-sm text-primary underline-offset-4 hover:underline" href={`/e/${token}/pdf`}>Download PDF</a>
        </div>
      ) : (
        <div className="mt-6 text-sm">
          <a className="text-primary underline-offset-4 hover:underline" href={`/${kind === "estimate" ? "e" : "i"}/${token}/pdf`}>Download PDF</a>
        </div>
      )}

      {doc.timeline && doc.timeline.length > 0 ? (
        <ol className="mt-10 space-y-2 text-meta text-muted-foreground">
          {doc.timeline.map((ev) => <li key={ev.id}>{ev.summary} {shortDate(ev.at)}</li>)}
        </ol>
      ) : null}

      {kind === "estimate" && !["accepted", "declined", "converted", "expired"].includes(doc.status) ? (
        <PayOrAcceptBar>
          <div>
            <div className="text-meta text-muted-foreground">Total</div>
            <div className="font-medium tabular-nums">{money(display.total_cents, doc.currency)}</div>
          </div>
          <Button className="h-11" onClick={() => setOpen("accept")}>Accept</Button>
        </PayOrAcceptBar>
      ) : null}
      {kind === "invoice" && (doc as Invoice).amount_due_cents > 0 && doc.status !== "void" ? (
        <PayOrAcceptBar>
          <div>
            <div className="text-meta text-muted-foreground">Amount due</div>
            <div className="font-medium tabular-nums">{money((doc as Invoice).amount_due_cents, doc.currency)}</div>
          </div>
          <Button className="h-11" onClick={() => setOpen("pay")}>Pay</Button>
        </PayOrAcceptBar>
      ) : null}

      <Sheet open={open === "accept"} onOpenChange={(v) => setOpen(v ? "accept" : null)}>
        <SheetContent>
          <SheetHeader><SheetTitle>Accept this estimate</SheetTitle></SheetHeader>
          <div className="space-y-3 p-4">
            <p className="text-sm text-muted-foreground">Type your name to accept{display.deposit_cents ? `, including a deposit of ${money(display.deposit_cents, doc.currency)}` : ""}.</p>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" />
            {err ? <p className="text-sm text-destructive">{err}</p> : null}
            <Button className="h-11 w-full" disabled={!name.trim()} onClick={async () => {
              try {
                const r = await post("accept", { name, chosen_option_group: chosen, selected: lines.filter((l) => l.optional && l.selected).map((l) => l.id) })
                setDoc(r.estimate)
                setDone(true)
                setOpen(null)
              } catch (e) { setErr(e instanceof Error ? e.message : "Could not accept") }
            }}>Accept</Button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={open === "changes"} onOpenChange={(v) => setOpen(v ? "changes" : null)}>
        <SheetContent>
          <SheetHeader><SheetTitle>Request changes</SheetTitle></SheetHeader>
          <div className="space-y-3 p-4">
            <textarea className={areaCls} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What would you like changed?" />
            <Button onClick={async () => { await post("request-changes", { message }); setOpen(null) }}>Send</Button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={open === "decline"} onOpenChange={(v) => setOpen(v ? "decline" : null)}>
        <SheetContent>
          <SheetHeader><SheetTitle>Decline this estimate</SheetTitle></SheetHeader>
          <div className="space-y-3 p-4">
            <textarea className={areaCls} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Reason (optional)" />
            <Button variant="destructive" onClick={async () => { await post("decline", { reason: message }); setDone(true); setOpen(null) }}>Decline</Button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={open === "pay"} onOpenChange={(v) => setOpen(v ? "pay" : null)}>
        <SheetContent>
          <SheetHeader><SheetTitle>Test mode</SheetTitle></SheetHeader>
          <div className="space-y-3 p-4">
            <p className="text-sm">Card payments use the business&apos;s own Stripe account. Live payments are off, so nothing will be charged.</p>
            <p className="text-section-title tabular-nums">{money((doc as Invoice).amount_due_cents, doc.currency)} due</p>
            <p className="text-meta text-muted-foreground">PAY_LIVE=0. When Payments is connected, this button will open a Checkout session on the customer&apos;s Stripe.</p>
            <Button variant="outline" render={<a href={`/i/${token}/pdf`} />}>Download invoice PDF</Button>
          </div>
        </SheetContent>
      </Sheet>

      {done && doc.status === "accepted" ? (
        <div className="mt-8 flex items-center gap-2 text-success">
          <Check className="size-5" /> Accepted. Thank you.
        </div>
      ) : null}
    </main>
  )
}
