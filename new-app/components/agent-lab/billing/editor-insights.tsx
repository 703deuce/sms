"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { billing, useBillingLive } from "@/lib/billing/client"
import { money, relativeTime, shortDate } from "@/lib/billing/format"
import type { Comment, Delivery, Estimate, Invoice } from "@/lib/billing/types"
import { areaCls, inputCls } from "./ui"
import { MoneyInput } from "./money-input"
import { reportDelivery, useSendChoice } from "./send-sheet"
import { payLabel } from "./document"
import { Check, Copy, Download } from "lucide-react"
import { toast } from "sonner"

type Rev = { id: string; revision: number; note?: string | null; actor: string; created_at: string; line_count: number; approx_subtotal_cents: number }

function Card({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-border p-4">
      <div className="flex items-center justify-between gap-3"><h3 className="text-section-title">{title}</h3>{aside}</div>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function fmtSeconds(s: number) {
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return `${m}m ${s % 60}s`
}

export function EstimateInsights({ doc, onDoc }: { doc: Estimate; onDoc: (e: Estimate) => void }) {
  const router = useRouter()
  const [comments, setComments] = useState<Comment[]>([])
  const [revs, setRevs] = useState<Rev[]>([])
  const [reply, setReply] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [loadErr, setLoadErr] = useState<string | null>(null)

  // comments and versions load on their own, so one failing never hides the other
  const load = useCallback(async () => {
    const [c, r] = await Promise.allSettled([
      billing<{ comments: Comment[] }>(`estimates/${doc.id}/comments`),
      billing<{ revisions: Rev[] }>(`estimates/${doc.id}/revisions`),
    ])
    if (c.status === "fulfilled") setComments(c.value.comments ?? [])
    if (r.status === "fulfilled") setRevs(r.value.revisions ?? [])
    setLoadErr(c.status === "rejected" || r.status === "rejected" ? "Some of this could not load. It will retry on the next change." : null)
  }, [doc.id])
  useEffect(() => { void load() }, [load, doc.revision, doc.updated_at])
  useBillingLive((type) => { if (type.startsWith("estimate")) void load() })

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true)
    try { await fn(); if (ok) toast.success(ok) } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong") } finally { setBusy(false) }
  }
  const t = doc.tracking
  const maxSec = Math.max(1, ...(t?.sections.map((s) => s.seconds) ?? [1]))
  const approval = doc.approval_status || "none"

  return (
    <div className="space-y-4">
      {loadErr ? <p className="text-meta text-muted-foreground">{loadErr}</p> : null}
      <Card title="Customer activity" aside={t?.last_viewed_at ? <span className="text-meta text-muted-foreground">Last opened {relativeTime(t.last_viewed_at)}</span> : null}>
        {t && t.views > 0 ? (
          <>
            <dl className="grid grid-cols-3 gap-4 text-sm">
              <div><dt className="text-meta text-muted-foreground">Opens</dt><dd className="text-xl font-light tabular-nums">{t.views}</dd></div>
              <div><dt className="text-meta text-muted-foreground">Visits</dt><dd className="text-xl font-light tabular-nums">{t.sessions}</dd></div>
              <div><dt className="text-meta text-muted-foreground">Time reading</dt><dd className="text-xl font-light tabular-nums">{fmtSeconds(t.total_seconds)}</dd></div>
            </dl>
            {t.sections.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {t.sections.map((s) => (
                  <li key={s.section_id} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-3 text-sm">
                    <span className="truncate text-muted-foreground">{s.title || s.section_id}</span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary transition-[width] duration-500 ease-out-soft" style={{ width: `${Math.max(4, (s.seconds / maxSec) * 100)}%` }} /></span>
                    <span className="text-right tabular-nums text-muted-foreground">{fmtSeconds(s.seconds)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : <p className="text-sm text-muted-foreground">{doc.sent_at ? "The customer has not opened the estimate page yet." : "Not sent yet."} When they open it you will see when, for how long, and which sections they read.</p>}
      </Card>

      <Card title="Approval" aside={<span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">{approval === "none" ? "Not needed" : approval}</span>}>
        <p className="text-sm text-muted-foreground">{approval === "pending" ? "Waiting for the owner to approve before this can be sent." : approval === "approved" ? `Approved${doc.approved_by ? ` by ${doc.approved_by}` : ""}.` : approval === "rejected" ? "Sending was rejected. Edit it and ask again." : "Large estimates the agent writes can wait for your approval. Set the amount in settings."}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {approval !== "pending" && approval !== "approved" ? <Button variant="outline" className="h-11" disabled={busy} onClick={() => run(async () => { const r = await billing<{ estimate: Estimate }>(`estimates/${doc.id}/request-approval`, { method: "POST", body: {} }); onDoc(r.estimate) }, "Approval requested")}>Ask for approval</Button> : null}
          {approval === "pending" ? <>
            <Button className="h-11" disabled={busy} onClick={() => run(async () => { const r = await billing<{ estimate: Estimate }>(`estimates/${doc.id}/approve`, { method: "POST", body: {} }); onDoc(r.estimate) }, "Approved")}>Approve</Button>
            <Button variant="ghost" className="h-11" disabled={busy} onClick={() => run(async () => { const r = await billing<{ estimate: Estimate }>(`estimates/${doc.id}/reject`, { method: "POST", body: {} }); onDoc(r.estimate) }, "Rejected")}>Reject</Button>
          </> : null}
        </div>
      </Card>

      <Card title="Comments" aside={<span className="text-meta text-muted-foreground">{comments.filter((c) => !c.resolved).length} open</span>}>
        <ul className="space-y-3">
          {comments.map((c) => (
            <li key={c.id} className={`rounded-[var(--radius-control)] border border-border p-3 text-sm ${c.resolved ? "opacity-60" : ""}`}>
              <div className="flex items-center justify-between gap-2 text-meta text-muted-foreground"><span className="font-medium text-foreground">{c.author_kind === "customer" ? c.author_name || "Customer" : "You"}</span><span>{relativeTime(c.created_at)}</span></div>
              <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
              {c.author_kind === "customer" ? <button type="button" className="mt-2 inline-flex h-9 items-center gap-1 text-meta text-primary underline-offset-4 hover:underline" onClick={() => run(async () => { await billing(`estimates/${doc.id}/comments/${c.id}`, { method: "PATCH", body: { resolved: !c.resolved } }); await load() })}><Check className="size-3.5" /> {c.resolved ? "Reopen" : "Mark resolved"}</button> : null}
            </li>
          ))}
          {comments.length === 0 ? <li className="text-sm text-muted-foreground">No comments yet.</li> : null}
        </ul>
        <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); if (!reply.trim()) return; void run(async () => { const r = await billing<{ comments: Comment[] }>(`estimates/${doc.id}/comments`, { method: "POST", body: { body: reply } }); setComments(r.comments); setReply("") }) }}>
          <textarea className={areaCls} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to the customer" aria-label="Reply" />
          <Button type="submit" variant="outline" className="h-11" disabled={busy || !reply.trim()}>Reply</Button>
        </form>
      </Card>

      <Card title="Versions" aside={<span className="text-meta text-muted-foreground">Now on version {doc.revision ?? 1}</span>}>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { const x = await billing<{ estimate?: Estimate }>(`estimates/${doc.id}/revisions`, { method: "POST", body: { note } }); setNote(""); if (x.estimate) onDoc(x.estimate); await load() }, "Version saved. It is listed below and in History.") }}>
          <Input className="h-11" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed (optional)" aria-label="Version note" />
          <Button type="submit" variant="outline" className="h-11" disabled={busy}>Save version</Button>
        </form>
        <ul className="mt-3 divide-y divide-border">
          {revs.map((r) => (
            <li key={r.id} className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm">
              <div><div className="font-medium">Version {r.revision}{r.note ? `, ${r.note}` : ""}</div><div className="text-meta text-muted-foreground">{shortDate(r.created_at)} by {r.actor}, {r.line_count} lines, {money(r.approx_subtotal_cents, doc.currency)}</div></div>
              <Button variant="ghost" size="sm" className="h-11" disabled={busy} onClick={() => { if (confirm(`Restore version ${r.revision}? Your current version is saved first.`)) void run(async () => { const x = await billing<{ estimate: Estimate }>(`estimates/${doc.id}/revisions/${r.revision}/restore`, { method: "POST", body: {} }); onDoc(x.estimate); await load() }, `Restored version ${r.revision}`) }}>Restore</Button>
            </li>
          ))}
          {revs.length === 0 ? <li className="py-2 text-sm text-muted-foreground">No saved versions yet. Sending saves one automatically.</li> : null}
        </ul>
      </Card>

      <Card title="Reuse">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-11" disabled={busy} onClick={() => run(async () => { const r = await billing<{ estimate: Estimate }>(`estimates/${doc.id}/duplicate`, { method: "POST", body: {} }); toast.success("Duplicated"); router.push(`/app/agent-lab/estimates/${r.estimate.id}`) })}>Duplicate</Button>
          <Button variant="outline" className="h-11" disabled={busy} onClick={() => {
            const name = window.prompt("Name this template", doc.title?.trim() || `${doc.number} template`)
            if (name == null) return
            void run(async () => {
              const r = await billing<{ template?: { id: string; name: string } }>(`estimates/${doc.id}/save-as-template`, { method: "POST", body: { name: name.trim() } })
              if (!r.template?.id) throw new Error("The template was not saved — please try again")
              // the template picker lives on the New estimate page; tell it to refetch
              window.dispatchEvent(new Event("billing:templates-changed"))
              toast.success(`Saved the template "${r.template.name || name.trim() || doc.number}"`, { description: "Pick it under Start from a saved template on a new estimate.", action: { label: "New estimate", onClick: () => router.push("/app/agent-lab/estimates/new") } })
            })
          }}>Save as template</Button>
          {doc.deposit_invoice_id ? <Button variant="outline" className="h-11" render={<Link href={`/app/agent-lab/invoices/${doc.deposit_invoice_id}`} />}>Open deposit invoice</Button> : null}
        </div>
      </Card>
    </div>
  )
}

const STEPS = [["scheduled_for", "Scheduled"], ["sent", "Sent"], ["delivered", "Delivered"], ["opened", "Email opened"], ["viewed", "Viewed"], ["paid", "Paid"]] as const

export function InvoiceJourney({ doc, onDoc, onPay }: { doc: Invoice; onDoc: (i: Invoice) => void; onPay: () => void }) {
  const [busy, setBusy] = useState(false)
  const send = useSendChoice(doc.contact)
  const channels = send.choice.channels
  const [when, setWhen] = useState("")
  const [plan, setPlan] = useState({ count: "3", interval: "monthly", first_due: "", down: "" })
  const [refund, setRefund] = useState<{ payment_id: string; amount: number | null; reason: string }>({ payment_id: "", amount: null, reason: "" })
  const [methods, setMethods] = useState<{ id: string; brand?: string | null; last4?: string | null }[]>([])
  const paid = (doc.payments ?? []).filter((p) => p.status === "succeeded" && p.method !== "refund" && p.amount_cents > 0)
  const open = !["void", "paid", "draft"].includes(doc.status)
  const m = doc.milestones ?? {}

  useEffect(() => { void billing<{ methods: typeof methods }>(`contacts/${doc.contact_id}/saved-methods`).then((r) => setMethods(r.methods)).catch(() => {}) }, [doc.contact_id])

  const run = async (fn: () => Promise<Invoice | void>, ok?: string) => {
    setBusy(true)
    try { const r = await fn(); if (r) onDoc(r); if (ok) toast.success(ok) } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong") } finally { setBusy(false) }
  }
  const deliver = async (path: string, body: Record<string, unknown>, verb: string) => {
    const r = await billing<{ invoice?: Invoice; delivery?: { deliveries?: Delivery[] }; deliveries?: Delivery[] }>(`invoices/${doc.id}/${path}`, { method: "POST", body })
    reportDelivery(r.delivery?.deliveries ?? r.deliveries, verb)
    return r.invoice
  }
  const inv = async (path: string, body: unknown = {}) => (await billing<{ invoice: Invoice }>(`invoices/${doc.id}/${path}`, { method: "POST", body })).invoice
  const copy = (v: string, msg: string) => { void navigator.clipboard.writeText(v); toast.success(msg) }

  return (
    <div className="space-y-4">
      <Card title="Delivery">
        <ol className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {STEPS.map(([k, label]) => {
            const at = (m as Record<string, string | null | undefined>)[k]
            return (
              <li key={k} className="text-sm">
                <div className={`flex size-6 items-center justify-center rounded-full text-[11px] ${at ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground"}`}>{at ? <Check className="size-3.5" /> : ""}</div>
                <div className={`mt-1.5 font-medium ${at ? "" : "text-muted-foreground"}`}>{label}</div>
                <div className="text-meta text-muted-foreground">{at ? relativeTime(at) : "Waiting"}</div>
              </li>
            )
          })}
        </ol>
        {doc.short_url ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Short link</span>
            <code className="rounded bg-muted px-2 py-1">{doc.short_url.replace(/^https?:\/\//, "")}</code>
            <Button variant="ghost" size="sm" className="h-11" onClick={() => copy(doc.short_url ?? "", "Link copied")}><Copy className="size-4" /> Copy</Button>
          </div>
        ) : null}
      </Card>

      {doc.status !== "void" && doc.status !== "paid" ? (
        <Card title="Send">
          {send.fields}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Button className="h-11" disabled={busy || channels.length === 0} onClick={() => run(async () => { const r = await deliver("send", send.choice, doc.sent_at ? "Sent again" : "Sent"); send.reset(); return r })}>{doc.sent_at ? "Resend now" : "Send now"}</Button>
            <label className="text-meta text-muted-foreground">Or schedule it<Input type="datetime-local" className="mt-1 h-11" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
            <Button variant="outline" className="h-11" disabled={busy || !when || channels.length === 0} onClick={() => run(() => inv("schedule", { send_at: new Date(when).toISOString(), channels, message: send.choice.message }), `Scheduled for ${new Date(when).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}. It goes to the customer's phone and email on file.`)}>Schedule</Button>
            {doc.send_at ? <Button variant="ghost" className="h-11" disabled={busy} onClick={() => run(() => inv("unschedule"), "Schedule cancelled")}>Cancel the schedule for {shortDate(doc.send_at)}</Button> : null}
          </div>
        </Card>
      ) : null}

      <Card title="Payments" aside={open ? <Button size="sm" className="h-11" onClick={onPay}>Record a payment</Button> : null}>
        <ul className="divide-y divide-border">
          {(doc.payments ?? []).map((p) => (
            <li key={p.id} className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <div><div className="font-medium tabular-nums">{p.amount_cents < 0 ? "-" : ""}{money(Math.abs(p.amount_cents), doc.currency)} <span className="font-normal text-muted-foreground">{payLabel(p.method)}{(p.tip_cents ?? 0) > 0 ? `, tip ${money(p.tip_cents ?? 0, doc.currency)}` : ""}</span></div><div className="text-meta text-muted-foreground">{shortDate(p.paid_at)}{p.receipt_sent_at ? ", receipt sent" : ""}{p.provider === "test" ? ", test payment" : ""}{p.status === "void" ? `, voided${p.void_reason ? `: ${p.void_reason}` : ""}` : ""}{p.note ? `, ${p.note}` : ""}</div></div>
              {p.amount_cents > 0 && p.status === "succeeded" ? (
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" className="h-11" disabled={busy} onClick={() => run(async () => { await deliver("receipt", { payment_id: p.id, channels: channels.length ? channels : ["sms", "email"] }, "Receipt sent") })}>Send receipt</Button>
                  {p.provider === "manual" || p.provider === "test" ? <Button variant="ghost" size="sm" className="h-11" disabled={busy} onClick={() => {
                    const reason = window.prompt(`Void this ${money(p.amount_cents, doc.currency)} payment? It stays on record, marked void, and no longer counts. Why?`, "Recorded by mistake")
                    if (reason == null) return
                    void run(() => inv(`payments/${p.id}/void`, { reason: reason || "Recorded by mistake" }), "Payment voided")
                  }}>Void</Button> : null}
                  <Button variant="ghost" size="sm" className="h-11" onClick={() => window.open(`/api/agent-lab/billing/invoices/${doc.id}/receipt/pdf?payment_id=${p.id}`, "_blank")}><Download className="size-4" /> PDF</Button>
                </div>
              ) : null}
            </li>
          ))}
          {(doc.payments ?? []).length === 0 ? <li className="py-2 text-sm text-muted-foreground">No payments yet.</li> : null}
        </ul>
        {paid.length > 0 ? (
          <form className="mt-4 grid gap-2 border-t border-border pt-4 sm:grid-cols-[1fr_8rem_1fr_auto]" onSubmit={(e) => { e.preventDefault(); void run(async () => (await billing<{ invoice: Invoice }>(`invoices/${doc.id}/refund`, { method: "POST", body: { payment_id: refund.payment_id || paid[0].id, amount_cents: refund.amount ?? 0, reason: refund.reason || undefined } })).invoice, "Refund recorded") }}>
            <select className={`${inputCls} h-11`} value={refund.payment_id || paid[0].id} onChange={(e) => setRefund({ ...refund, payment_id: e.target.value })} aria-label="Payment to refund">{paid.map((p) => <option key={p.id} value={p.id}>{money(p.amount_cents, doc.currency)} on {shortDate(p.paid_at)}</option>)}</select>
            <MoneyInput className="h-11" allowEmpty placeholder="Amount" value={refund.amount} onValue={(v) => setRefund({ ...refund, amount: v })} aria-label="Refund amount" />
            <Input className="h-11" placeholder="Reason (optional)" value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} aria-label="Refund reason" />
            <Button type="submit" variant="outline" className="h-11" disabled={busy || !refund.amount}>Refund</Button>
          </form>
        ) : null}
      </Card>

      {open ? (
        <Card title="Payment plan" aside={(doc.installments?.length ?? 0) > 0 ? <Button variant="ghost" size="sm" className="h-11" disabled={busy} onClick={() => run(() => inv("payment-plan/clear"), "Plan removed")}>Remove plan</Button> : null}>
          {(doc.installments?.length ?? 0) > 0 ? (
            <ul className="divide-y divide-border text-sm">{doc.installments!.map((r) => <li key={r.id} className="flex h-11 items-center justify-between"><span className="text-muted-foreground">{shortDate(r.due_date)}</span><span className="tabular-nums">{money(r.amount_cents, doc.currency)}</span><span className="w-16 text-right text-meta capitalize text-muted-foreground">{r.status}</span></li>)}</ul>
          ) : null}
          <form className="mt-3 grid gap-2 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); void run(() => inv("payment-plan", { count: Number(plan.count), interval: plan.interval, first_due: plan.first_due || undefined, down_payment_cents: plan.down ? Math.round(Number(plan.down) * 100) : 0 }), "Plan saved") }}>
            <label className="text-meta text-muted-foreground">Payments<Input className="mt-1 h-11" type="number" min={2} max={24} value={plan.count} onChange={(e) => setPlan({ ...plan, count: e.target.value })} /></label>
            <label className="text-meta text-muted-foreground">Every<select className={`${inputCls} mt-1 h-11`} value={plan.interval} onChange={(e) => setPlan({ ...plan, interval: e.target.value })}><option value="weekly">Week</option><option value="biweekly">Two weeks</option><option value="monthly">Month</option></select></label>
            <label className="text-meta text-muted-foreground">First due<Input className="mt-1 h-11" type="date" value={plan.first_due} onChange={(e) => setPlan({ ...plan, first_due: e.target.value })} /></label>
            <label className="text-meta text-muted-foreground">Down payment<MoneyInput className="mt-1 h-11" allowEmpty value={plan.down ? Math.round(Number(plan.down) * 100) : null} onValue={(v) => setPlan({ ...plan, down: v == null ? "" : String(v / 100) })} aria-label="Down payment" /></label>
            <Button type="submit" variant="outline" className="h-11 sm:col-span-4 sm:w-fit" disabled={busy}>{(doc.installments?.length ?? 0) > 0 ? "Replace the plan" : "Split into installments"}</Button>
          </form>
        </Card>
      ) : null}

      <Card title="Options">
        <div className="divide-y divide-border">
          <div className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm"><div><div className="font-medium">Ask for a tip</div><div className="text-meta text-muted-foreground">Shown when the customer pays online.</div></div><Switch checked={!!doc.tips_enabled} disabled={busy} aria-label="Ask for a tip" onCheckedChange={(v) => run(async () => (await billing<{ invoice: Invoice }>(`invoices/${doc.id}`, { method: "PATCH", body: { tips_enabled: v } })).invoice)} /></div>
          <div className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm"><div><div className="font-medium">Autopay</div><div className="text-meta text-muted-foreground">{methods.length ? `Charge the saved ${methods[0].brand ?? "card"} ending ${methods[0].last4 ?? ""} when due. The customer agreed to this.` : "Needs a saved card. Customers can save one when they pay."}</div></div><Switch checked={!!doc.autopay} disabled={busy || (methods.length === 0 && !doc.autopay)} aria-label="Autopay" onCheckedChange={(v) => run(() => inv("autopay", { enabled: v, consent: v }))} /></div>
          <div className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm"><div><div className="font-medium">Pause reminders</div><div className="text-meta text-muted-foreground">Skip the automatic text and email reminders for this invoice.</div></div><Switch checked={!!doc.reminders_paused} disabled={busy} aria-label="Pause reminders" onCheckedChange={(v) => run(() => inv("reminders/pause", { paused: v }))} /></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" className="h-11" disabled={busy} onClick={() => run(() => deliver("remind", { ...send.choice, message: undefined }, "Reminder sent"))}>Send a reminder now</Button>
          {doc.contact?.id ? <Button variant="outline" className="h-11" onClick={() => window.open(`/api/agent-lab/billing/statements/${doc.contact!.id}/pdf`, "_blank")}>Customer statement</Button> : null}
        </div>
      </Card>
    </div>
  )
}
