"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Copy, ExternalLink, MessageSquare, Undo2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { pay, qrUrl, usePayLive } from "@/lib/payments/client"
import type { PayRequest, Payment } from "@/lib/payments/types"
import { customerName, dateTime, methodLabel, money, relativeTime, requestKindLabel, shortDate } from "@/lib/payments/format"
import { PayStatusPill, ErrorLine, Row } from "./ui"
import { copyText } from "./request-sheet"

export function PaymentSheet({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const [p, setP] = useState<Payment | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [refunding, setRefunding] = useState(false)
  const [amt, setAmt] = useState("")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)

  const load = async () => {
    if (!id) return
    try { setP((await pay<{ payment: Payment }>(`payments/${id}`)).payment); setErr(null) } catch (e) { setErr(e instanceof Error ? e.message : "Could not load the payment") }
  }
  useEffect(() => { setP(null); setRefunding(false); setErr(null); if (id) void load() }, [id])
  usePayLive(() => { if (id) void load() })

  const left = p ? p.amount_cents - p.refunded_cents : 0
  const canRefund = !!p && ["succeeded", "partially_refunded"].includes(p.status) && p.provider !== "test" && left > 0

  const doRefund = async () => {
    if (!p) return
    setBusy(true); setErr(null)
    try {
      const cents = amt ? Math.round(parseFloat(amt) * 100) : left
      await pay(`payments/${p.id}/refund`, { method: "POST", body: { amount_cents: cents, reason: reason || undefined } })
      toast.success(`Refunded ${money(cents, p.currency)}`)
      setRefunding(false); setAmt(""); setReason(""); await load(); onChanged()
    } catch (e) { setErr(e instanceof Error ? e.message : "The refund did not go through") } finally { setBusy(false) }
  }
  const receipt = async () => {
    if (!p) return
    try {
      const r = await pay<{ dry_run?: boolean }>(`payments/${p.id}/receipt`, { method: "POST", body: {} })
      toast.success(r.dry_run ? "Receipt text prepared (preview, not sent)" : "Receipt sent"); await load()
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not send the receipt") }
  }

  return (
    <Sheet open={!!id} onOpenChange={(v) => { if (!v) onClose() }}>
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="sr-only">Payment details</SheetTitle>
          {p ? (
            <div className="pr-8">
              <div className="flex items-center gap-3">
                <span className="font-light text-[2rem] leading-10 tracking-tight tabular-nums">{money(p.amount_cents, p.currency)}</span>
                <PayStatusPill status={p.status} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{customerName(p)}{p.description ? `, ${p.description}` : ""}</p>
            </div>
          ) : <div className="skeleton-shimmer h-12 w-48 rounded-[var(--radius-control)]" />}
        </SheetHeader>
        <div className="flex-1 space-y-6 overflow-y-auto px-4 pb-6">
          <ErrorLine>{err}</ErrorLine>
          {p ? (
            <>
              <dl>
                <Row label="Paid">{p.paid_at ? dateTime(p.paid_at) : "Not yet"}</Row>
                <Row label="Method">{methodLabel(p)}</Row>
                {p.contact ? <Row label="Customer"><Link className="underline-offset-2 hover:underline" href={`/app/agent-lab/contacts/${p.contact.id}`}>{customerName(p)}</Link></Row> : null}
                {p.ref_kind === "invoice" && p.ref_id ? <Row label="Invoice"><Link className="underline-offset-2 hover:underline" href={`/app/agent-lab/invoices/${p.ref_id}`}>Open invoice</Link></Row> : null}
                {p.provider === "test" ? <Row label="Mode">Test payment, no money moved</Row> : null}
              </dl>

              <section>
                <h3 className="mb-1 text-section-title font-semibold">Where the money went</h3>
                <dl>
                  <Row label={p.tip_cents ? "Charge (with tip)" : "Charge"}>{money(p.amount_cents, p.currency)}</Row>
                  {p.tip_cents ? <Row label="Tip included">{money(p.tip_cents, p.currency)}</Row> : null}
                  <Row label={p.fee_estimated ? "Processing fee (estimate)" : "Processing fee"}>{`-${money(p.fee_cents, p.currency)}`}</Row>
                  {p.refunded_cents ? <Row label="Refunded">{`-${money(p.refunded_cents, p.currency)}`}</Row> : null}
                  <Row label="You keep"><span className="font-medium">{money(p.net_cents - p.refunded_cents, p.currency)}</span></Row>
                </dl>
                {p.fee_estimated ? <p className="mt-2 text-meta text-muted-foreground">The fee is an estimate until Stripe reports the real one.</p> : null}
              </section>

              {p.refunds?.length ? (
                <section>
                  <h3 className="mb-1 text-section-title font-semibold">Refunds</h3>
                  <ul className="divide-y divide-border border-y border-border">
                    {p.refunds.map((r) => (
                      <li key={r.id} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0 truncate">{money(r.amount_cents, p.currency)}<span className="ml-2 text-muted-foreground">{r.reason || "No reason given"}</span></span>
                        <PayStatusPill status={r.status} />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {p.disputes?.length ? (
                <section>
                  <h3 className="mb-1 text-section-title font-semibold">Dispute</h3>
                  {p.disputes.map((d) => (
                    <div key={d.id} className="space-y-1 border-y border-border py-3 text-sm">
                      <div className="flex items-center justify-between gap-3"><span>{money(d.amount_cents, p.currency)}{d.reason ? `, ${d.reason.replace(/_/g, " ")}` : ""}</span><PayStatusPill status={d.status} /></div>
                      {d.evidence_due_by ? <p className="text-muted-foreground">Evidence due {shortDate(d.evidence_due_by)}. Submit it in your Stripe dashboard.</p> : null}
                    </div>
                  ))}
                </section>
              ) : null}

              {refunding ? (
                <section className="space-y-3 border-t border-border pt-4">
                  <h3 className="text-section-title font-semibold">Refund</h3>
                  <div className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                    <Input className="h-11 pl-6 sm:h-9" inputMode="decimal" placeholder={(left / 100).toFixed(2)} value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Refund amount" /></div>
                  <Input className="h-11 sm:h-9" placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Refund reason" />
                  <p className="text-meta text-muted-foreground">Up to {money(left, p.currency)} can be refunded. The customer gets it back on the same card or bank account.</p>
                  <div className="flex gap-2">
                    <Button variant="destructive" className="h-11 flex-1 sm:h-9" disabled={busy} onClick={doRefund}>{busy ? "Refunding" : "Refund"}</Button>
                    <Button variant="ghost" className="h-11 sm:h-9" onClick={() => setRefunding(false)}>Cancel</Button>
                  </div>
                </section>
              ) : (
                <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                  {canRefund ? <Button variant="outline" className="h-11 sm:h-9" onClick={() => setRefunding(true)}><Undo2 className="size-4" /> Refund</Button> : null}
                  {p.status === "succeeded" || p.status === "partially_refunded" ? <Button variant="outline" className="h-11 sm:h-9" onClick={receipt}><MessageSquare className="size-4" /> {p.receipt_sent_at ? "Text receipt again" : "Text receipt"}</Button> : null}
                  {p.receipt_url ? <Button variant="ghost" className="h-11 sm:h-9" render={<a href={p.receipt_url} target="_blank" rel="noreferrer" />}><ExternalLink className="size-4" /> Stripe receipt</Button> : null}
                </div>
              )}

              {p.timeline?.length ? (
                <section>
                  <h3 className="mb-1 text-section-title font-semibold">History</h3>
                  <ol className="divide-y divide-border border-y border-border">
                    {p.timeline.map((e, i) => (
                      <li key={i} className="flex items-start justify-between gap-4 py-2 text-sm">
                        <span>{e.summary}{e.actor === "agent" ? <span className="ml-2 text-meta text-muted-foreground">by the agent</span> : null}</span>
                        <span className="shrink-0 text-meta text-muted-foreground">{dateTime(e.at)}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
            </>
          ) : <div className="skeleton-shimmer h-64 rounded-[var(--radius-panel)]" />}
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function RequestSheetDetail({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const [r, setR] = useState<PayRequest | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const load = async () => {
    if (!id) return
    try { setR((await pay<{ request: PayRequest }>(`requests/${id}`)).request); setErr(null) } catch (e) { setErr(e instanceof Error ? e.message : "Could not load the request") }
  }
  useEffect(() => { setR(null); setErr(null); if (id) void load() }, [id])
  usePayLive(() => { if (id) void load() })

  const act = async (path: string, body: unknown, ok: string) => {
    setBusy(true); setErr(null)
    try { const res = await pay<{ dry_run?: boolean }>(path, { method: "POST", body }); toast.success(res.dry_run ? `${ok} (preview, nothing was sent)` : ok); await load(); onChanged() }
    catch (e) { setErr(e instanceof Error ? e.message : "That did not work") } finally { setBusy(false) }
  }

  return (
    <Sheet open={!!id} onOpenChange={(v) => { if (!v) onClose() }}>
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="sr-only">Payment request</SheetTitle>
          {r ? (
            <div className="pr-8">
              <div className="flex items-center gap-3">
                <span className="font-light text-[2rem] leading-10 tracking-tight tabular-nums">{r.kind === "setup" ? "Save a card" : money(r.amount_cents, r.currency)}</span>
                <PayStatusPill status={r.status} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{customerName(r)}{r.description ? `, ${r.description}` : ""}</p>
            </div>
          ) : <div className="skeleton-shimmer h-12 w-48 rounded-[var(--radius-control)]" />}
        </SheetHeader>
        <div className="flex-1 space-y-6 overflow-y-auto px-4 pb-6">
          <ErrorLine>{err}</ErrorLine>
          {r ? (
            <>
              {r.status === "open" ? (
                <div className="flex flex-col items-center gap-3 border-b border-border pb-5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qrUrl(r.id)} alt="QR code for the payment link" className="size-40 rounded-[var(--radius-control)] border border-border" />
                  <div className="flex w-full min-h-11 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border pl-3 text-sm">
                    <span className="min-w-0 truncate text-muted-foreground">{r.url}</span>
                    <Button variant="ghost" size="sm" className="h-11 shrink-0 sm:h-9" onClick={() => r.url && copyText(r.url)}><Copy className="size-4" /> Copy</Button>
                  </div>
                </div>
              ) : null}
              <dl>
                <Row label="Type">{requestKindLabel(r)}</Row>
                <Row label="Created">{dateTime(r.created_at)}{r.created_by === "agent" ? " by the agent" : ""}</Row>
                <Row label="Texted">{r.sent_at ? dateTime(r.sent_at) : "Not sent"}</Row>
                <Row label="Opened by customer">{r.view_count ? `${r.view_count} ${r.view_count === 1 ? "time" : "times"}, first ${relativeTime(r.first_viewed_at)}` : "Not yet"}</Row>
                {r.expires_at ? <Row label={r.status === "open" ? "Expires" : "Expired"}>{shortDate(r.expires_at)}</Row> : <Row label="Expires">Never</Row>}
                {r.paid_at ? <Row label="Paid">{dateTime(r.paid_at)}</Row> : null}
                {r.ref_kind === "invoice" && r.ref_id ? <Row label="Invoice"><Link className="underline-offset-2 hover:underline" href={`/app/agent-lab/invoices/${r.ref_id}`}>Open invoice</Link></Row> : null}
              </dl>
              {r.mode === "dry_run" ? <p className="text-meta text-muted-foreground">Created while online payments were off, so the link opens a preview rather than a real checkout.</p> : null}
              {r.status === "open" ? (
                <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                  {r.contact ? <Button variant="outline" className="h-11 sm:h-9" disabled={busy} onClick={() => act(`requests/${r.id}/send`, { via: "sms" }, r.sent_at ? "Text sent again" : "Text prepared")}><MessageSquare className="size-4" /> {r.sent_at ? "Text again" : "Text link"}</Button> : null}
                  <Button variant="ghost" className="h-11 text-destructive hover:text-destructive sm:h-9" disabled={busy} onClick={() => act(`requests/${r.id}/cancel`, {}, "Request canceled")}>Cancel request</Button>
                </div>
              ) : null}
            </>
          ) : <div className="skeleton-shimmer h-64 rounded-[var(--radius-panel)]" />}
        </div>
      </SheetContent>
    </Sheet>
  )
}
