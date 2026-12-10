"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Document, PayOrAcceptBar } from "./document"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { areaCls } from "./ui"
import { money, relativeTime, shortDate } from "@/lib/billing/format"
import type { Comment, Estimate, Invoice, Line } from "@/lib/billing/types"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { Check, Download, Landmark, CreditCard, Smartphone } from "lucide-react"

type Kind = "estimate" | "invoice"
type Pay = "card" | "ach" | "apple_pay"

const EST_CLOSED = ["accepted", "declined", "converted", "expired"]

function countdown(iso?: string | null) {
  if (!iso) return null
  const end = new Date(iso.length === 10 ? `${iso}T23:59:59` : iso).getTime()
  const ms = end - Date.now()
  if (Number.isNaN(ms)) return null
  if (ms <= 0) return "This estimate has expired"
  const days = Math.floor(ms / 86_400_000)
  if (days >= 2) return `${days} days left to accept`
  const hours = Math.max(1, Math.floor(ms / 3_600_000))
  return `${hours} hour${hours === 1 ? "" : "s"} left to accept`
}

function strokesToSvg(strokes: [number, number][][], w: number, h: number) {
  const d = strokes.filter((s) => s.length > 1).map((s) => "M" + s.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L")).join(" ")
  return d ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><path d="${d}" fill="none" stroke="black" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>` : ""
}

function SignaturePad({ onChange }: { onChange: (svg: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<[number, number][][]>([])
  const drawing = useRef(false)
  const W = 420
  const H = 140
  const paint = () => {
    const cv = ref.current
    const ctx = cv?.getContext("2d")
    if (!cv || !ctx) return
    ctx.clearRect(0, 0, cv.width, cv.height)
    ctx.strokeStyle = getComputedStyle(cv).color
    ctx.lineWidth = 2.2
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    for (const s of strokes.current) {
      ctx.beginPath()
      s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.stroke()
    }
  }
  const pt = (e: React.PointerEvent): [number, number] => {
    const r = ref.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]
  }
  return (
    <div>
      <canvas
        ref={ref}
        width={W}
        height={H}
        className="h-36 w-full touch-none rounded-[var(--radius-control)] border border-border bg-background text-foreground"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; strokes.current.push([pt(e)]) }}
        onPointerMove={(e) => { if (!drawing.current) return; strokes.current[strokes.current.length - 1].push(pt(e)); paint() }}
        onPointerUp={() => { drawing.current = false; onChange(strokesToSvg(strokes.current, W, H)) }}
      />
      <button type="button" className="mt-1 text-meta text-muted-foreground underline-offset-4 hover:underline" onClick={() => { strokes.current = []; paint(); onChange("") }}>Clear</button>
    </div>
  )
}

export function PublicView({ kind, token, initial }: { kind: Kind; token: string; initial: Estimate | Invoice }) {
  const [doc, setDoc] = useState(initial)
  const [chosen, setChosen] = useState((initial as Estimate).chosen_option_group || null)
  const [lines, setLines] = useState<Line[]>(initial.lines)
  const [open, setOpen] = useState<null | "accept" | "changes" | "decline" | "pay">(null)
  const [name, setName] = useState("")
  const [message, setMessage] = useState("")
  const [sigMode, setSigMode] = useState<"type" | "draw">("type")
  const [sigSvg, setSigSvg] = useState("")
  const [done, setDone] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [comments, setComments] = useState<Comment[]>([])
  const [commentText, setCommentText] = useState("")
  const [depositUrl, setDepositUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [justPaid, setJustPaid] = useState(false)
  // payment sheet
  const [payMode, setPayMode] = useState<"full" | "custom">("full")
  const [payAmount, setPayAmount] = useState("")
  const [tipPct, setTipPct] = useState<number | null>(null)
  const [tipCustom, setTipCustom] = useState("")
  const [method, setMethod] = useState<Pay>("card")
  const [saveMethod, setSaveMethod] = useState(false)
  const [payMsg, setPayMsg] = useState<string | null>(null)
  const [paidNow, setPaidNow] = useState(false)

  const isEst = kind === "estimate"
  const canPay = (doc as Invoice).payments_available !== false
  const inv = doc as Invoice
  const est = doc as Estimate
  const closed = isEst ? EST_CLOSED.includes(doc.status) : ["paid", "void"].includes(doc.status)
  const base = `/api/public-billing/${kind}/${token}`

  // ---- section view tracking (estimates): which section, how long, per page view
  const els = useRef(new Map<string, HTMLElement>())
  const secs = useRef<Record<string, number>>({})
  const visible = useRef(new Set<string>())
  const viewId = useRef("")
  const registerSection = useCallback((id: string, el: HTMLElement | null) => { if (el) els.current.set(id, el); else els.current.delete(id) }, [])

  useEffect(() => {
    void fetch(`${base}/view`, { method: "POST" }).catch(() => {})
    if (new URLSearchParams(window.location.search).get("paid")) setJustPaid(true)
  }, [base])

  useEffect(() => {
    if (!isEst) return
    viewId.current = crypto.randomUUID()
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const id = (e.target as HTMLElement).dataset.sectionId
        if (!id) continue
        if (e.isIntersecting) visible.current.add(id); else visible.current.delete(id)
      }
    }, { threshold: 0.35 })
    const watch = () => els.current.forEach((el) => io.observe(el))
    watch()
    const tick = setInterval(() => { if (document.visibilityState === "visible") visible.current.forEach((id) => { secs.current[id] = (secs.current[id] ?? 0) + 1 }) }, 1000)
    let sent = ""
    const flush = (beacon = false) => {
      const body = JSON.stringify({ view_id: viewId.current, sections: secs.current })
      if (body === sent || Object.keys(secs.current).length === 0) return
      sent = body
      if (beacon && navigator.sendBeacon) navigator.sendBeacon(`${base}/beacon`, new Blob([body], { type: "application/json" }))
      else void fetch(`${base}/beacon`, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {})
    }
    const every = setInterval(() => flush(), 10_000)
    const hide = () => { if (document.visibilityState === "hidden") flush(true) }
    document.addEventListener("visibilitychange", hide)
    window.addEventListener("pagehide", hide as () => void)
    return () => { io.disconnect(); clearInterval(tick); clearInterval(every); document.removeEventListener("visibilitychange", hide); window.removeEventListener("pagehide", hide as () => void); flush(true) }
  }, [isEst, base])

  useEffect(() => {
    if (!isEst) return
    void fetch(`${base}/comments`).then((r) => r.json()).then((d) => setComments(d.comments ?? [])).catch(() => {})
  }, [isEst, base])

  async function post(path: string, body: unknown) {
    const r = await fetch(`${base}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    const data = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(data.error || "Something went wrong")
    return data
  }

  // ---- interactive pricing: send selections, take the recomputed totals back from the service
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  const syncSelection = useCallback((nextLines: Line[], group: string | null) => {
    if (pending.current) clearTimeout(pending.current)
    pending.current = setTimeout(async () => {
      try {
        const d = await post("select", { chosen_option_group: group, lines: nextLines.filter((l) => l.id && (l.optional || l.qty_editable)).map((l) => ({ id: l.id, selected: l.optional ? l.selected : undefined, quantity: l.qty_editable ? l.quantity_milli / 1000 : undefined })) })
        if (d.estimate) setDoc((x) => ({ ...x, ...d.estimate, lines: x.lines }))
        if (d.estimate?.lines) setLines((ls) => ls.map((l) => d.estimate.lines.find((n: Line) => n.id === l.id) ?? l))
      } catch { /* keep the local choice; accept re-sends it */ }
    }, 350)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base])

  const display = { ...doc, lines, chosen_option_group: chosen || (doc as Estimate).chosen_option_group } as Estimate & Invoice
  const expiry = isEst && !closed ? countdown(est.expires_at) : null

  // ---- invoice payment math
  const due = inv.amount_due_cents ?? 0
  const amountCents = useMemo(() => {
    if (payMode === "full") return due
    const n = Math.round(Number(payAmount) * 100)
    return Number.isFinite(n) ? n : 0
  }, [payMode, payAmount, due])
  const tipOptions = inv.branding?.tip_options?.length ? inv.branding.tip_options : [10, 15, 20]
  const tipCents = !inv.tips_enabled ? 0 : tipCustom ? Math.max(0, Math.round(Number(tipCustom) * 100) || 0) : tipPct ? Math.round((amountCents * tipPct) / 100) : 0
  const amountOk = amountCents > 0 && amountCents <= due
  const nextInstallment = inv.installments?.find((i) => i.status !== "paid" && i.amount_cents - i.paid_cents > 0)

  async function refreshInvoice() {
    const r = await fetch(base)
    const d = await r.json().catch(() => null)
    if (d?.invoice) { setDoc((x) => ({ ...x, ...d.invoice, branding: d.invoice.branding ?? x.branding })); setLines(d.invoice.lines) }
  }

  async function startPay() {
    setBusy(true); setErr(null); setPayMsg(null)
    try {
      const d = await post("checkout", { amount_cents: amountCents, tip_cents: tipCents, method, save_method: saveMethod })
      if (d.mode === "live" && d.checkout_url) { window.location.href = d.checkout_url; return }
      if (d.mode === "test") { setPaidNow(true); await refreshInvoice(); return }
      setPayMsg(d.message || "Online payment is not available yet.")
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not start the payment") } finally { setBusy(false) }
  }

  const primary = isEst && !closed ? (
    <Button size="lg" className="h-11 max-md:hidden" onClick={() => setOpen("accept")}>Accept and sign</Button>
  ) : !isEst && due > 0 && doc.status !== "void" ? (
    <Button size="lg" className="h-11 max-md:hidden" variant={canPay ? "default" : "outline"} onClick={() => setOpen("pay")}>{canPay ? `Pay ${money(due, doc.currency)}` : "How to pay"}</Button>
  ) : null

  const receiptUrl = `/api/public-billing/invoice/${token}/receipt.pdf`

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 pb-28 sm:py-14">
      {expiry ? <div className="mb-3 flex items-center justify-between rounded-[var(--radius-control)] border border-border bg-background px-3 py-2 text-sm"><span className="font-medium">{expiry}</span><span className="text-meta text-muted-foreground">Valid until {shortDate(est.expires_at)}</span></div> : null}
      {justPaid && !isEst ? <div className="mb-3 flex items-center gap-2 rounded-[var(--radius-control)] border border-success/30 bg-success/10 px-3 py-2 text-sm text-success"><Check className="size-4" /> Thank you. Your payment is being confirmed and a receipt will follow.</div> : null}
      {!isEst && doc.status === "paid" ? <div className="mb-3 flex items-center justify-between rounded-[var(--radius-control)] border border-border bg-background px-3 py-2 text-sm"><span className="flex items-center gap-2"><Check className="size-4 text-success" /> Paid in full {shortDate(inv.paid_at)}</span><a className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline" href={receiptUrl}><Download className="size-4" /> Receipt</a></div> : null}

      <Document
        kind={kind}
        doc={display}
        branding={doc.branding}
        interactive={isEst && !closed}
        chosen={chosen}
        onChoose={(g) => { setChosen(g); syncSelection(lines, g) }}
        onToggleOptional={(id, selected) => { const next = lines.map((l) => (l.id === id ? { ...l, selected } : l)); setLines(next); syncSelection(next, chosen) }}
        onQty={(id, qty) => { const next = lines.map((l) => (l.id === id ? { ...l, quantity_milli: Math.round(qty * 1000) } : l)); setLines(next); syncSelection(next, chosen) }}
        primary={primary}
        registerSection={registerSection}
        className="shadow-sm"
      />

      <div className="mt-6 hidden flex-wrap items-center gap-2 md:flex">
        {isEst && !closed ? (<><Button variant="outline" onClick={() => setOpen("changes")}>Request changes</Button><Button variant="ghost" onClick={() => setOpen("decline")}>Decline</Button></>) : null}
        {!isEst && due > 0 && doc.status !== "void" && inv.installments?.length ? <span className="text-sm text-muted-foreground">{nextInstallment ? `Next installment ${money(nextInstallment.amount_cents - nextInstallment.paid_cents, doc.currency)} due ${shortDate(nextInstallment.due_date)}` : null}</span> : null}
        <a className="ml-auto inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline" href={`/${isEst ? "e" : "i"}/${token}/pdf`}><Download className="size-4" /> Download PDF</a>
      </div>

      {depositUrl ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-border bg-background p-4">
          <div><div className="font-medium">Accepted. Thank you.</div><div className="text-sm text-muted-foreground">A deposit invoice is ready so the work can be scheduled.</div></div>
          <Button className="h-11" render={<a href={depositUrl} />}>Pay the deposit</Button>
        </div>
      ) : done && doc.status === "accepted" ? <div className="mt-6 flex items-center gap-2 text-success"><Check className="size-5" /> Accepted. Thank you.</div> : null}

      {isEst ? (
        <section className="mt-10" aria-label="Comments">
          <h2 className="text-section-title">Questions and comments</h2>
          <ul className="mt-3 space-y-3">
            {comments.map((c) => (
              <li key={c.id} className={cn("rounded-[var(--radius-card)] border border-border bg-background p-3 text-sm", c.author_kind === "business" && "border-primary/30")}>
                <div className="flex items-center justify-between text-meta text-muted-foreground"><span className="font-medium text-foreground">{c.author_kind === "business" ? doc.branding?.business_name || "The business" : c.author_name || "You"}</span><span>{relativeTime(c.created_at)}</span></div>
                <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
              </li>
            ))}
          </ul>
          {!closed || comments.length === 0 ? (
            <form className="mt-3 space-y-2" onSubmit={async (e) => {
              e.preventDefault()
              if (!commentText.trim()) return
              try { const d = await post("comments", { body: commentText, name: name || undefined }); setComments(d.comments ?? []); setCommentText("") } catch (x) { setErr(x instanceof Error ? x.message : "Could not send") }
            }}>
              <textarea className={areaCls} value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Ask a question or leave a note" aria-label="Comment" />
              <Button type="submit" variant="outline" disabled={!commentText.trim()}>Send comment</Button>
            </form>
          ) : null}
        </section>
      ) : null}

      {isEst && !closed ? (
        <PayOrAcceptBar>
          <div><div className="text-meta text-muted-foreground">Total</div><div className="font-medium tabular-nums">{money(display.total_cents, doc.currency)}</div></div>
          <Button className="h-11" onClick={() => setOpen("accept")}>Accept and sign</Button>
        </PayOrAcceptBar>
      ) : null}
      {!isEst && due > 0 && doc.status !== "void" ? (
        <PayOrAcceptBar>
          <div><div className="text-meta text-muted-foreground">Amount due</div><div className="font-medium tabular-nums">{money(due, doc.currency)}</div></div>
          <Button className="h-11" variant={canPay ? "default" : "outline"} onClick={() => setOpen("pay")}>{canPay ? "Pay" : "How to pay"}</Button>
        </PayOrAcceptBar>
      ) : null}

      <Sheet open={open === "accept"} onOpenChange={(v) => setOpen(v ? "accept" : null)}>
        <SheetContent>
          <SheetHeader><SheetTitle>Accept and sign</SheetTitle></SheetHeader>
          <div className="space-y-3 p-4">
            <p className="text-sm text-muted-foreground">Total {money(display.total_cents, doc.currency)}{display.deposit_cents ? `, with a deposit of ${money(display.deposit_cents, doc.currency)} due now` : ""}.</p>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" aria-label="Your full name" />
            <div className="flex gap-2" role="tablist" aria-label="Signature style">
              {(["type", "draw"] as const).map((m) => <button key={m} role="tab" aria-selected={sigMode === m} type="button" onClick={() => setSigMode(m)} className={cn("h-9 rounded-[var(--radius-control)] border px-3 text-sm transition-colors duration-300 ease-out-soft", sigMode === m ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted/50")}>{m === "type" ? "Type" : "Draw"}</button>)}
            </div>
            {sigMode === "draw" ? <SignaturePad onChange={setSigSvg} /> : name.trim() ? <div className="flex h-24 items-center rounded-[var(--radius-control)] border border-border px-4 text-3xl" style={{ fontFamily: "var(--font-doc-fraunces), Georgia, serif", fontStyle: "italic" }}>{name}</div> : null}
            <p className="text-meta text-muted-foreground">By accepting you agree to the terms in this estimate.</p>
            {err ? <p className="text-sm text-destructive">{err}</p> : null}
            <Button className="h-11 w-full" disabled={!name.trim() || busy || (sigMode === "draw" && !sigSvg)} onClick={async () => {
              setBusy(true); setErr(null)
              try {
                const r = await post("accept", { name, chosen_option_group: chosen, signature_svg: sigMode === "draw" ? sigSvg : undefined, selected: lines.filter((l) => l.optional && l.selected).map((l) => l.id) })
                // keep the business name, logo and colors: the accept response is the document, not the page
                setDoc((x) => ({ ...x, ...r.estimate, branding: r.estimate.branding ?? x.branding })); setLines(r.estimate.lines ?? lines)
                if (r.deposit_invoice?.url) setDepositUrl(r.deposit_invoice.url)
                setDone(true); setOpen(null)
              } catch (e) { setErr(e instanceof Error ? e.message : "Could not accept") } finally { setBusy(false) }
            }}>Accept and sign</Button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={open === "changes"} onOpenChange={(v) => setOpen(v ? "changes" : null)}>
        <SheetContent>
          <SheetHeader><SheetTitle>Request changes</SheetTitle></SheetHeader>
          <div className="space-y-3 p-4">
            <textarea className={areaCls} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What would you like changed?" aria-label="Requested changes" />
            <Button className="h-11" onClick={async () => { await post("request-changes", { message }); setOpen(null); setMessage("") }}>Send</Button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={open === "decline"} onOpenChange={(v) => setOpen(v ? "decline" : null)}>
        <SheetContent>
          <SheetHeader><SheetTitle>Decline this estimate</SheetTitle></SheetHeader>
          <div className="space-y-3 p-4">
            <textarea className={areaCls} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Reason (optional)" aria-label="Reason" />
            <Button variant="destructive" className="h-11" onClick={async () => { await post("decline", { reason: message }); setDoc({ ...doc, status: "declined" }); setOpen(null) }}>Decline</Button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={open === "pay"} onOpenChange={(v) => { setOpen(v ? "pay" : null); if (!v) { setPayMsg(null); setErr(null) } }}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader><SheetTitle>{paidNow ? "Payment received" : canPay ? "Pay this invoice" : "How to pay"}</SheetTitle></SheetHeader>
          {paidNow ? (
            <div className="space-y-3 p-4">
              <p className="flex items-center gap-2 text-sm text-success"><Check className="size-4" /> Thank you. A receipt is on its way.</p>
              <Button variant="outline" className="h-11" render={<a href={receiptUrl} />}>Download receipt</Button>
            </div>
          ) : !canPay ? (
            <div className="space-y-4 p-4">
              <div className="flex items-end justify-between"><span className="text-meta text-muted-foreground">Balance</span><span className="text-section-title tabular-nums">{money(due, doc.currency)}</span></div>
              <p className="rounded-[var(--radius-control)] border border-border bg-muted/40 p-3 text-sm">Online payment is not switched on for {doc.branding?.business_name || "this business"} yet. Please pay with the instructions from the business{doc.branding?.business_email || doc.branding?.business_phone ? `, or contact them at ${[doc.branding?.business_email, doc.branding?.business_phone].filter(Boolean).join(" or ")}` : ""}.</p>
              <Button variant="outline" className="h-11 w-full" render={<a href={`/i/${token}/pdf`} />}>Download invoice PDF</Button>
            </div>
          ) : (
            <div className="space-y-4 p-4">
              <div className="flex items-end justify-between"><span className="text-meta text-muted-foreground">Balance</span><span className="text-section-title tabular-nums">{money(due, doc.currency)}</span></div>
              <div className="grid grid-cols-2 gap-2">
                {([["full", `Pay in full`], ["custom", "Pay part"]] as const).map(([m, label]) => <button key={m} type="button" aria-pressed={payMode === m} onClick={() => setPayMode(m)} className={cn("h-11 rounded-[var(--radius-control)] border text-sm transition-colors duration-300 ease-out-soft", payMode === m ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted/50")}>{label}</button>)}
              </div>
              {nextInstallment ? <button type="button" className="text-meta text-primary underline-offset-4 hover:underline" onClick={() => { setPayMode("custom"); setPayAmount(((nextInstallment.amount_cents - nextInstallment.paid_cents) / 100).toFixed(2)) }}>Pay next installment, {money(nextInstallment.amount_cents - nextInstallment.paid_cents, doc.currency)}</button> : null}
              {payMode === "custom" ? <Input inputMode="decimal" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Amount" aria-label="Amount to pay" /> : null}
              {inv.tips_enabled ? (
                <div>
                  <div className="text-meta text-muted-foreground">Add a tip</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[0, ...tipOptions].map((p) => <button key={p} type="button" aria-pressed={!tipCustom && (tipPct ?? 0) === p} onClick={() => { setTipPct(p || null); setTipCustom("") }} className={cn("h-11 min-w-14 rounded-[var(--radius-control)] border px-3 text-sm transition-colors duration-300 ease-out-soft", !tipCustom && (tipPct ?? 0) === p ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted/50")}>{p ? `${p}%` : "None"}</button>)}
                    <Input className="w-24" inputMode="decimal" placeholder="Custom" aria-label="Custom tip" value={tipCustom} onChange={(e) => { setTipCustom(e.target.value); setTipPct(null) }} />
                  </div>
                </div>
              ) : null}
              <div>
                <div className="text-meta text-muted-foreground">Pay with</div>
                <div className="mt-2 grid gap-2">
                  {([["card", "Card", CreditCard], ["ach", "Bank account", Landmark], ["apple_pay", "Apple Pay or Google Pay", Smartphone]] as const).map(([m, label, Icon]) => (
                    <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={cn("flex h-11 items-center gap-3 rounded-[var(--radius-control)] border px-3 text-sm transition-colors duration-300 ease-out-soft", method === m ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50")}><Icon className="size-4" />{label}{method === m ? <Check className="ml-auto size-4 text-primary" /> : null}</button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={saveMethod} onCheckedChange={(v) => setSaveMethod(v === true)} /> Save this method for future invoices</label>
              <div className="space-y-1 border-t border-border pt-3 text-sm">
                <div className="flex justify-between text-muted-foreground"><span>Payment</span><span className="tabular-nums">{money(amountCents, doc.currency)}</span></div>
                {tipCents > 0 ? <div className="flex justify-between text-muted-foreground"><span>Tip</span><span className="tabular-nums">{money(tipCents, doc.currency)}</span></div> : null}
                <div className="flex justify-between font-medium"><span>Total today</span><span className="tabular-nums">{money(amountCents + tipCents, doc.currency)}</span></div>
              </div>
              {payMode === "custom" && !amountOk && payAmount ? <p className="text-sm text-destructive">Enter an amount up to {money(due, doc.currency)}.</p> : null}
              {err ? <p className="text-sm text-destructive">{err}</p> : null}
              {payMsg ? <p className="rounded-[var(--radius-control)] border border-border bg-muted/40 p-3 text-sm">{payMsg}</p> : null}
              <Button className="h-11 w-full" disabled={!amountOk || busy} onClick={startPay}>{busy ? "One moment" : amountOk ? `Pay ${money(amountCents + tipCents, doc.currency)}` : payMode === "custom" ? "Enter an amount to pay" : "Nothing is due"}</Button>
              <Button variant="outline" className="h-11 w-full" render={<a href={`/i/${token}/pdf`} />}>Download invoice PDF</Button>
              <p className="text-meta text-muted-foreground">Payments go straight to {doc.branding?.business_name || "the business"} through its own payment account.</p>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </main>
  )
}
