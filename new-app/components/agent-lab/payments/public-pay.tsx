"use client"

import { useState } from "react"
import { Check, Clock, Lock, Store } from "lucide-react"
import { IconTile } from "@/components/app/page-primitives"
import { Button } from "@/components/ui/button"
import { Wordmark } from "@/components/brand/wordmark"
import { cn } from "@/lib/utils"
import { methodLabel, money, shortDate } from "@/lib/payments/format"
import type { PublicPay as Data } from "@/lib/payments/types"

async function post(token: string, op: string, body: unknown) {
  const r = await fetch(`/api/public-pay/${encodeURIComponent(token)}/${op}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(typeof j?.error === "string" ? j.error : "Something went wrong. Please try again.")
  return j
}

function Frame({ business, children }: { business: string; children: React.ReactNode }) {
  return (
    <main className="relative min-h-dvh overflow-hidden bg-muted/30">
      <div className="h-1.5 w-full bg-brand-gradient" aria-hidden />
      <div aria-hidden className="pointer-events-none absolute -top-40 -right-32 h-80 w-[36rem] rotate-[-12deg] rounded-full bg-brand-gradient opacity-[0.16] blur-3xl" />
      <div className="relative mx-auto flex min-h-[calc(100dvh-6px)] max-w-md flex-col px-4 pb-8 pt-8 sm:px-0 sm:pt-14">
        <div className="mb-5 flex items-center gap-3">
          <IconTile icon={Store} tone="primary" />
          <div className="text-[15px] font-medium">{business}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-lg sm:p-8">{children}</div>
        <footer className="mt-6 flex items-center justify-between gap-4 text-meta text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Lock className="size-3.5 shrink-0" /> Secure payment. {business} is paid directly.</span>
          <Wordmark className="text-sm" />
        </footer>
      </div>
    </main>
  )
}

export function PublicPay({ token, initial }: { token: string; initial: Data }) {
  const [d, setD] = useState(initial)
  const [tip, setTip] = useState(0)
  const [custom, setCustom] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const setup = d.kind === "setup"
  const base = d.amount_cents
  const total = base + tip

  if (d.status === "paid" && d.payment) {
    const p = d.payment
    return (
      <Frame business={d.business}>
        <IconTile icon={Check} tone="success" />
        <h1 className="mt-5 text-page-title font-semibold">{setup ? "Card saved" : "Payment received"}</h1>
        {!setup ? <p className="mt-2 font-light text-5xl tabular-nums tracking-tight">{money(p.amount_cents, d.currency)}</p> : null}
        <p className="mt-4 text-sm text-muted-foreground">{setup ? `${d.business} can now charge this card when you agree to a payment.` : `Paid with ${methodLabel({ method: p.method, card_brand: p.card_brand, last4: p.last4 })}${p.paid_at ? `, ${shortDate(p.paid_at)}` : ""}. Thank you.`}</p>
        {p.receipt_url ? <Button variant="outline" className="mt-6 h-11 w-fit" render={<a href={p.receipt_url} target="_blank" rel="noreferrer" />}>View receipt</Button> : null}
      </Frame>
    )
  }
  if (d.status === "paid" || done) {
    return (
      <Frame business={d.business}>
        <IconTile icon={Check} tone="success" />
        <h1 className="mt-5 text-page-title font-semibold">{setup ? "Card saved" : "Payment received"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{done ?? "Thank you."}</p>
      </Frame>
    )
  }
  if (d.status !== "open") {
    return (
      <Frame business={d.business}>
        <IconTile icon={Clock} />
        <h1 className="mt-5 text-page-title font-semibold">{d.status === "expired" ? "This payment link has expired" : "This payment link is no longer open"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Please contact {d.business} and they will send you a new one.</p>
      </Frame>
    )
  }

  const go = async (op: "checkout" | "simulate", method?: string) => {
    setBusy(true); setErr(null)
    try {
      const r = await post(token, op, { tip_cents: tip, method })
      if (op === "simulate") { setDone(r.saved ? "Test card saved. No real card was used." : "Test payment recorded. No money moved."); return }
      if (r.checkout_url) { window.location.href = r.checkout_url; return }
      setD((x) => ({ ...x, mode: "unavailable" }))
    } catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong. Please try again.") } finally { setBusy(false) }
  }

  const presets = d.tip_presets.filter((p) => p > 0)
  return (
    <Frame business={d.business}>
      <p className="text-sm text-muted-foreground">{d.customer_first_name ? `Hi ${d.customer_first_name}, ` : ""}{setup ? "save a card for faster payments" : "you have a payment to make"}</p>
      <h1 className="mt-2 font-light text-6xl leading-[1.05] tracking-tight tabular-nums">{setup ? "Save a card" : money(total, d.currency)}</h1>
      {d.description ? <p className="mt-3 text-base text-foreground">{d.description}</p> : null}
      {!setup && tip > 0 ? <p className="mt-1 text-sm text-muted-foreground">{money(base, d.currency)} plus a {money(tip, d.currency)} tip</p> : null}
      {d.expires_at && !d.reusable ? <p className="mt-1 text-meta text-muted-foreground">Open until {shortDate(d.expires_at)}</p> : null}

      {d.allow_tips && !setup ? (
        <div className="mt-8">
          <div className="text-sm font-medium">Add a tip</div>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Tip">
            {[0, ...presets].map((pct) => {
              const cents = Math.round((base * pct) / 100)
              const on = custom === "" && tip === cents
              return <button key={pct} type="button" aria-pressed={on} onClick={() => { setCustom(""); setTip(cents) }} className={cn("h-11 min-w-16 rounded-full border px-4 text-sm transition-colors duration-300 ease-out-soft", on ? "border-primary bg-accent text-accent-foreground" : "border-border hover:bg-muted/50")}>{pct === 0 ? "No tip" : `${pct}%`}</button>
            })}
            <input inputMode="decimal" placeholder="Other" aria-label="Other tip amount" value={custom} onChange={(e) => { const v = e.target.value.replace(/[^0-9.]/g, ""); setCustom(v); setTip(Math.max(0, Math.round(parseFloat(v || "0") * 100))) }}
              className="h-11 w-24 rounded-full border border-border bg-background px-4 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" />
          </div>
        </div>
      ) : null}

      <div className="mt-8 space-y-3">
        {d.mode === "live" ? (
          <Button className="h-12 w-full text-base" disabled={busy} onClick={() => go("checkout")}>{busy ? "One moment" : setup ? "Save card" : `Pay ${money(total, d.currency)}`}</Button>
        ) : d.mode === "simulate" ? (
          <>
            <Button className="h-12 w-full text-base" disabled={busy} onClick={() => go("simulate")}>{busy ? "One moment" : setup ? "Save a test card" : `Pay ${money(total, d.currency)} (test)`}</Button>
            <p className="text-meta text-muted-foreground">Test page on a development copy. No real card is used and no money moves.</p>
          </>
        ) : (
          <div className="rounded-[var(--radius-panel)] border border-border p-4 text-sm">
            <div className="font-medium">Online payment is not available yet</div>
            <p className="mt-1 text-muted-foreground">Please pay {d.business} another way, or ask them to send this link again soon.</p>
          </div>
        )}
        {err ? <p className="text-sm text-destructive" role="alert">{err}</p> : null}
        {d.mode === "live" ? <p className="text-meta text-muted-foreground">You will finish on Stripe's secure page. Card, bank transfer, Apple Pay and Google Pay are offered when available.{d.save_card && !setup ? " You can choose to save your card there." : ""}</p> : null}
      </div>
    </Frame>
  )
}
