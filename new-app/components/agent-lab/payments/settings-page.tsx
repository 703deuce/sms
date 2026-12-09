"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Check, ExternalLink, Landmark, Link2, MessageSquareText, RefreshCw, Receipt, ShieldCheck, Settings2, Undo2, type LucideIcon } from "lucide-react"
import { toast } from "sonner"
import { IconTile } from "@/components/app/page-primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { pay, usePayLive } from "@/lib/payments/client"
import type { Merchant } from "@/lib/payments/types"
import { ErrorLine, Field, PayPage, areaCls } from "./ui"
import { ConfirmDialog } from "@/components/app/confirm-dialog"
import { SaveIndicator, useSaveStatus } from "@/components/app/save-state"
import { PayHero } from "./chrome"

type Settings = Record<string, string>
type Info = { left_to_prove_in_test_mode: string[]; capabilities: Record<string, string> }

function Group({ title, description, icon, children }: { title: string; description?: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <section className="mb-4 grid gap-4 rounded-xl border border-border bg-card p-5 shadow-xs md:grid-cols-[16rem_1fr] md:gap-10 md:p-6">
      <div className="flex items-start gap-3"><IconTile icon={icon} tone="primary" /><div><h2 className="text-section-title font-semibold">{title}</h2>{description ? <p className="mt-1 text-meta text-muted-foreground">{description}</p> : null}</div></div>
      <div className="max-w-xl space-y-4">{children}</div>
    </section>
  )
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-1.5">
      <div><div className="text-sm font-medium">{label}</div>{hint ? <div className="text-meta text-muted-foreground">{hint}</div> : null}</div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  )
}

/**
 * Fee fields in human units (W12). Storage stays in the service's units:
 * fee_bps is basis points and fee_fixed_cents is cents. These two fields
 * convert at the UI boundary only — display percent = stored bps / 100,
 * display dollars = stored cents / 100 — and convert back on save
 * (percent x 100 -> bps, dollars x 100 -> cents, rounded to whole units).
 * Round-trip check: 290 bps -> "2.9" -> 290 bps; 30 cents -> "0.30" -> 30 cents.
 */
function FeePercentField({ stored, onSave }: { stored: string; onSave: (bps: string) => void }) {
  const [v, setV] = useState(() => { const n = parseFloat(stored || "0"); return Number.isFinite(n) ? String(n / 100) : "" })
  useEffect(() => { const n = parseFloat(stored || "0"); setV(Number.isFinite(n) ? String(n / 100) : "") }, [stored])
  const pct = parseFloat(v || "0")
  return (
    <Field label="Percent fee (%)" hint={Number.isFinite(pct) ? `${pct}% of each payment` : "Percent of each payment"}>
      <Input className="h-11 max-w-40 sm:h-9" inputMode="decimal" step="0.01" value={v} onChange={(e) => setV(e.target.value.replace(/[^0-9.]/g, ""))} onBlur={() => { if (Number.isFinite(pct)) onSave(String(Math.round(pct * 100))) }} />
    </Field>
  )
}

function FeeFixedField({ stored, onSave }: { stored: string; onSave: (cents: string) => void }) {
  const [v, setV] = useState(() => { const n = parseFloat(stored || "0"); return Number.isFinite(n) ? (n / 100).toFixed(2) : "" })
  useEffect(() => { const n = parseFloat(stored || "0"); setV(Number.isFinite(n) ? (n / 100).toFixed(2) : "") }, [stored])
  return (
    <Field label="Fixed fee ($)" hint="Added to each payment, in dollars">
      <Input className="h-11 max-w-40 sm:h-9" inputMode="decimal" step="0.01" value={v} onChange={(e) => setV(e.target.value.replace(/[^0-9.]/g, ""))} onBlur={() => { const d = parseFloat(v || "0"); if (Number.isFinite(d)) onSave(String(Math.round(d * 100))) }} />
    </Field>
  )
}

const STATUS_COPY: Record<string, string> = {
  not_connected: "Not connected", connecting: "Waiting for you to finish in Stripe", active: "Connected", expired: "Needs to be reconnected", disconnected: "Disconnected",
}

export function PaymentsSettingsPage() {
  const [s, setS] = useState<Settings>({})
  const [m, setM] = useState<Merchant | null>(null)
  const [info, setInfo] = useState<Info | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const saveStatus = useSaveStatus()

  const load = useCallback(async () => {
    try {
      // each part loads on its own so one slow or failed call never blanks the whole page
      const [st, me, pi] = await Promise.allSettled([pay<Settings>("settings"), pay<Merchant>("merchant"), pay<Info>("processor")])
      if (st.status === "fulfilled") setS(st.value ?? {})
      if (me.status === "fulfilled") setM(me.value)
      if (pi.status === "fulfilled") setInfo(pi.value)
      const bad = [st, me].find((x) => x.status === "rejected") as PromiseRejectedResult | undefined
      setErr(bad ? (bad.reason instanceof Error ? bad.reason.message : "Could not load part of the settings. Try again in a moment.") : null)
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not load settings") }
  }, [])
  useEffect(() => { void load() }, [load])
  usePayLive((t) => { if (t === "merchant") void load() })

  const save = async (patch: Settings) => {
    setS((x) => ({ ...x, ...patch }))
    saveStatus.begin()
    try { await pay("settings", { method: "PATCH", body: patch }); saveStatus.done() } catch (e) { saveStatus.fail(); toast.error(e instanceof Error ? e.message : "Could not save"); void load() }
  }
  const text = (k: string, props: { rows?: number } = {}) => (
    <textarea className={areaCls} rows={props.rows ?? 3} value={s[k] ?? ""} onChange={(e) => setS((x) => ({ ...x, [k]: e.target.value }))} onBlur={(e) => void save({ [k]: e.target.value })} />
  )
  const num = (k: string, step = "1") => (
    <Input className="h-11 max-w-40 sm:h-9" inputMode="decimal" step={step} value={s[k] ?? ""} onChange={(e) => setS((x) => ({ ...x, [k]: e.target.value.replace(/[^0-9.]/g, "") }))} onBlur={(e) => void save({ [k]: e.target.value })} />
  )
  const act = async (name: string, path: string, body?: unknown) => {
    setBusy(name)
    try {
      const r = await pay<{ url?: string } & Partial<Merchant>>(path, { method: "POST", body: body ?? {} })
      if (r.url) window.open(r.url, "_blank", "noopener")
      await load()
    } catch (e) { toast.error(e instanceof Error ? e.message : "That did not work") } finally { setBusy(null) }
  }

  const connected = m?.status === "active"

  return (
    <PayPage>
      <PayHero icon={Settings2} kicker="Payments / Settings" title="Payment settings" description="Your Stripe connection, payment texts, fees and refund rules." actions={<span className="inline-flex items-center gap-3"><SaveIndicator status={saveStatus.status} /><Button size="sm" className="max-md:h-11" render={<Link href="/app/agent-lab/payments" />}>All payments</Button></span>} />
      <ErrorLine>{err}</ErrorLine>
      <div className="mt-6" />

      <Group icon={Landmark} title="Stripe" description="Customers pay into your own Stripe account. Transovo never holds your money.">
        {!m ? <div className="skeleton-shimmer h-24 rounded-[var(--radius-panel)]" /> : (
          <>
            <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-medium">{connected ? <Check className="size-4 text-success" /> : null}{STATUS_COPY[m.status] ?? m.status}</div>
                <div className="text-meta text-muted-foreground">{connected ? `${m.account_name || "Your Stripe account"}${m.livemode === false ? ", test mode" : m.livemode ? ", live" : ""}` : "Sign in to Stripe once and approve access."}</div>
              </div>
              <div className="flex shrink-0 gap-2">
                {connected || m.status === "connecting" || m.status === "expired" ? <Button variant="outline" size="sm" className="max-md:h-11" disabled={busy === "refresh"} title={connected ? "Read the account from Stripe again." : "Finished approving in Stripe? Check the connection now."} onClick={() => act("refresh", "merchant/refresh")}><RefreshCw className="size-4" /> Check</Button> : null}
                <Button size="sm" variant={connected ? "outline" : "default"} className="max-md:h-11" disabled={busy === "connect"} onClick={() => act("connect", "merchant/connect", { provider: "stripe" })}>{connected ? "Reconnect" : m.status === "connecting" ? "Open Stripe again" : "Connect Stripe"} <ExternalLink className="size-3.5" /></Button>
              </div>
            </div>
            {connected ? (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-meta text-muted-foreground">Card payments</dt><dd>{m.charges_enabled ? "On" : "Not enabled in Stripe yet"}</dd></div>
                <div><dt className="text-meta text-muted-foreground">Payouts to your bank</dt><dd>{m.payouts_enabled ? "On" : "Not enabled in Stripe yet"}</dd></div>
                <div><dt className="text-meta text-muted-foreground">Live updates</dt><dd>{m.trigger_state === "subscribed" ? "Receiving" : m.trigger_state === "planned" ? "Ready, starts when payments go live" : (m.trigger_state ?? "not set up").replace(/_/g, " ")}</dd></div>
                <div><dt className="text-meta text-muted-foreground">Mode</dt><dd>{m.pay_live ? "Taking real payments" : "Preview, nothing is charged"}</dd></div>
              </dl>
            ) : null}
            {m.last_error ? <p className="text-sm text-destructive">{m.last_error}</p> : null}
            <p className="text-meta text-muted-foreground">{m.processors?.find((p) => p.id === "square")?.note} Card readers and Tap to Pay need Stripe's own app or hardware, which is not driven from here.</p>
            {connected ? <button type="button" className="inline-flex h-11 items-center text-meta text-muted-foreground underline-offset-2 transition-colors hover:text-destructive hover:underline sm:h-8" onClick={() => setConfirmDisconnect(true)}>Disconnect Stripe</button> : null}
            <ConfirmDialog open={confirmDisconnect} title="Disconnect Stripe?" description="Online payments stop until you connect it again." confirmLabel="Disconnect Stripe" destructive busy={busy === "disconnect"} onClose={() => setConfirmDisconnect(false)} onConfirm={() => { setConfirmDisconnect(false); void act("disconnect", "merchant/disconnect", { confirm: true }) }} />
          </>
        )}
      </Group>

      <Group icon={MessageSquareText} title="Text to pay" description="The texts customers get when you send a payment link or a receipt. They go out for real.">
        <Field label="Payment request text" hint="Use {{name}}, {{business}}, {{amount}}, {{description}} and {{link}}.">{text("sms_template")}</Field>
        <Field label="Save a card text">{text("save_card_sms", { rows: 2 })}</Field>
        <Field label="Receipt text">{text("receipt_sms", { rows: 2 })}</Field>
        <Toggle label="Text a receipt after every payment" hint="Invoice payments use the invoice receipt instead" checked={s.auto_receipt_sms === "1"} onChange={(v) => void save({ auto_receipt_sms: v ? "1" : "0" })} />
        <Field label="Business name in texts"><Input className="h-11 sm:h-9" value={s.business_name ?? ""} onChange={(e) => setS((x) => ({ ...x, business_name: e.target.value }))} onBlur={(e) => void save({ business_name: e.target.value })} /></Field>
      </Group>

      <Group icon={Link2} title="Links" description="How long a payment link stays open, and tip choices on the payment page.">
        <Field label="Link stays open for (hours)">{num("request_expiry_hours")}</Field>
        <Field label="Tip choices (percent)" hint="Comma separated, shown when a request offers tips."><Input className="h-11 max-w-40 sm:h-9" value={s.tip_presets ?? ""} onChange={(e) => setS((x) => ({ ...x, tip_presets: e.target.value }))} onBlur={(e) => void save({ tip_presets: e.target.value })} /></Field>
      </Group>

      <Group icon={Receipt} title="Fees" description="Shown next to each payment until Stripe reports the real fee, which replaces the estimate.">
        <div className="flex flex-wrap gap-6">
          <FeePercentField stored={s.fee_bps ?? ""} onSave={(bps) => void save({ fee_bps: bps })} />
          <FeeFixedField stored={s.fee_fixed_cents ?? ""} onSave={(cents) => void save({ fee_fixed_cents: cents })} />
        </div>
      </Group>

      <Group icon={Undo2} title="Refunds" description="Who can send money back.">
        <Toggle label="The agent needs my approval to refund" hint="Refunds the agent asks for wait on the Refunds tab. Recommended." checked={s.refund_agent_needs_owner !== "0"} onChange={(v) => void save({ refund_agent_needs_owner: v ? "1" : "0" })} />
        <Toggle label="Import past Stripe payments" hint="Brings in payments made before you connected, so reports are complete" checked={s.import_history === "1"} onChange={(v) => void save({ import_history: v ? "1" : "0" })} />
      </Group>

      {info?.left_to_prove_in_test_mode?.length ? (
        <Group icon={ShieldCheck} title="Before going live" description="Try everything with test money first. No real money moves until you turn on live payments.">
          {/* PY-28: this used to print the payment service's internal engineering notes. It is now a plain checklist (display text only). */}
          <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground" data-testid="go-live-checklist">
            <li>Connect your Stripe account.</li>
            <li>Send yourself a test payment and check that it shows up here.</li>
            <li>Try a test refund and a test receipt.</li>
            <li>When you are happy with how it works, turn on live payments.</li>
          </ol>
        </Group>
      ) : null}
    </PayPage>
  )
}
