"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { PageHeader } from "@/components/app/page-primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { billing, useBillingLive } from "@/lib/billing/client"
import type { CatalogItem, Contact, Estimate, Invoice, Line } from "@/lib/billing/types"
import { money, shortDate } from "@/lib/billing/format"
import { AgentMark, BillingPage, ErrorLine, areaCls, inputCls } from "./ui"
import { Document } from "./document"
import { Plus, Trash2, Link2, FileDown } from "lucide-react"
import { toast } from "sonner"

type Kind = "estimate" | "invoice"
type Doc = (Estimate | Invoice) & { lines: Line[]; deposit_kind?: string; deposit_value?: number }

function emptyLine(): Line {
  return { name: "", quantity_milli: 1000, quantity: 1, unit_price_cents: 0, amount_cents: 0, optional: false, selected: true, option_group: "", description: "" }
}

export function Editor({ kind, id }: { kind: Kind; id?: string }) {
  const router = useRouter()
  const isEst = kind === "estimate"
  const listHref = isEst ? "/app/agent-lab/estimates" : "/app/agent-lab/invoices"
  const [doc, setDoc] = useState<Doc | null>(id ? null : {
    id: "", number: "Draft", status: "draft", currency: "usd", title: "", contact_id: "",
    lines: [emptyLine()], subtotal_cents: 0, discount_cents: 0, tax_cents: 0, total_cents: 0,
    deposit_kind: "none", deposit_value: 0, deposit_cents: 0, notes: "", terms: "",
    amount_paid_cents: 0, amount_due_cents: 0, created_at: new Date().toISOString(),
    created_by: "owner", public_token: "", view_count: 0, updated_at: "",
  } as Doc)
  const [contacts, setContacts] = useState<Contact[]>([])
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [branding, setBranding] = useState<Record<string, string>>({})
  const [q, setQ] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [payAmt, setPayAmt] = useState("")
  const [payMethod, setPayMethod] = useState("check")

  const load = useCallback(async () => {
    try {
      const [cts, cat, set] = await Promise.all([
        billing<{ items: Contact[] }>("contacts"),
        billing<{ items: CatalogItem[] }>("catalog"),
        billing<{ settings: Record<string, string> }>("settings"),
      ])
      setContacts(cts.items)
      setCatalog(cat.items)
      setBranding(set.settings)
      if (id) {
        if (isEst) {
          const r = await billing<{ estimate: Estimate }>(`estimates/${id}`)
          setDoc(r.estimate as Doc)
        } else {
          const r = await billing<{ invoice: Invoice }>(`invoices/${id}`)
          setDoc(r.invoice as Doc)
        }
      }
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load")
    }
  }, [id, isEst])

  useEffect(() => { void load() }, [load])
  useBillingLive(() => { if (id) void load() })

  const patch = (p: Partial<Doc>) => setDoc((d) => (d ? ({ ...d, ...p } as Doc) : d))
  const setLine = (i: number, p: Partial<Line>) => {
    if (!doc) return
    const lines = doc.lines.map((l, n) => (n === i ? { ...l, ...p } : l))
    // local preview amounts
    const next = lines.map((l) => ({ ...l, amount_cents: Math.max(0, Math.round((l.quantity_milli / 1000) * l.unit_price_cents) - (l.discount_cents || 0)) }))
    patch({ lines: next })
  }

  async function save(extra?: Record<string, unknown>) {
    if (!doc) return null
    setBusy(true)
    try {
      const contact = doc.contact_id || q
      const body = {
        contact_id: contact, title: doc.title, notes: doc.notes, terms: doc.terms,
        discount_cents: doc.discount_cents, deal_id: doc.deal_id,
        lines: doc.lines.filter((l) => l.name.trim()).map((l) => ({
          name: l.name, description: l.description, quantity_milli: l.quantity_milli,
          unit_price_cents: l.unit_price_cents, optional: l.optional, selected: l.selected,
          option_group: l.option_group || null, catalog_item_id: l.catalog_item_id,
        })),
        ...(isEst ? { deposit_kind: doc.deposit_kind, deposit_value: doc.deposit_value, expires_at: (doc as Estimate).expires_at, chosen_option_group: (doc as Estimate).chosen_option_group } : {
          due_date: (doc as Invoice).due_date, appointment_id: (doc as Invoice).appointment_id, footer: (doc as Invoice).footer,
        }),
        ...extra,
      }
      const r = doc.id
        ? await billing<{ estimate?: Estimate; invoice?: Invoice }>(`${isEst ? "estimates" : "invoices"}/${doc.id}`, { method: "PATCH", body })
        : await billing<{ estimate?: Estimate; invoice?: Invoice }>(isEst ? "estimates" : "invoices", { method: "POST", body })
      const saved = (r.estimate || r.invoice) as Doc
      setDoc(saved)
      setErr(null)
      if (!id && saved.id) router.replace(`${listHref}/${saved.id}`)
      return saved
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Save failed")
      return null
    } finally { setBusy(false) }
  }

  async function act(path: string, body: unknown = {}, okMsg?: string) {
    const current = doc?.id ? doc : await save()
    if (!current?.id) return
    setBusy(true)
    try {
      const r = await billing<{ estimate?: Estimate; invoice?: Invoice; delivery?: unknown; url?: string }>(path, { method: "POST", body })
      if (r.estimate) setDoc(r.estimate as Doc)
      if (r.invoice) {
        if (path.includes("convert")) {
          toast.success("Invoice created")
          router.push(`/app/agent-lab/invoices/${r.invoice.id}`)
          return
        }
        setDoc(r.invoice as Doc)
      }
      if (okMsg) toast.success(okMsg)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Action failed")
    } finally { setBusy(false) }
  }

  const brand = {
    business_name: branding.business_name, business_email: branding.business_email,
    business_phone: branding.business_phone, business_address: branding.business_address,
    accent: branding.accent, footer: branding.default_footer,
  }
  const contact = useMemo(() => contacts.find((c) => c.id === doc?.contact_id) || doc?.contact, [contacts, doc])
  const preview = doc ? { ...doc, contact } as Doc : null
  const locked = !!doc && ["accepted", "converted", "paid", "void", "archived"].includes(doc.status)

  if (!doc) {
    return <BillingPage><div className="skeleton-shimmer h-96 rounded-[var(--radius-panel)]" /></BillingPage>
  }

  return (
    <BillingPage>
      <PageHeader
        breadcrumbs={[{ label: isEst ? "Estimates" : "Invoices", href: listHref }, { label: doc.number || "New" }]}
        title={doc.number || `New ${kind}`}
        description={doc.title || (isEst ? "Build the estimate and watch the document update." : "Build the invoice and watch the document update.")}
        meta={<AgentMark by={doc.created_by} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {doc.id ? (
              <>
                <Button variant="outline" size="sm" onClick={() => window.open(`/api/agent-lab/billing/${isEst ? "estimates" : "invoices"}/${doc.id}/pdf`, "_blank")}>
                  <FileDown className="size-4" /> PDF
                </Button>
                <Button variant="outline" size="sm" onClick={() => { void navigator.clipboard.writeText(doc.public_url || ""); toast.success("Link copied") }}>
                  <Link2 className="size-4" /> Copy link
                </Button>
                {isEst && doc.status === "accepted" ? <Button size="sm" disabled={busy} onClick={() => act(`estimates/${doc.id}/convert`, {}, "Converted")}>Convert to invoice</Button> : null}
                {isEst && doc.status !== "accepted" && doc.status !== "converted" ? <Button size="sm" disabled={busy} onClick={() => act(`estimates/${doc.id}/send`, { channels: ["sms", "email"] }, "Sent (dry-run unless approved)")}>Send</Button> : null}
                {!isEst && doc.status !== "void" && (doc as Invoice).amount_due_cents > 0 ? (
                  <>
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => act(`invoices/${doc.id}/send`, { channels: ["sms", "email"] }, "Sent")}>Send</Button>
                    <Button size="sm" disabled={busy} onClick={() => setPayOpen(true)}>Record payment</Button>
                  </>
                ) : null}
              </>
            ) : (
              <Button size="sm" disabled={busy} onClick={() => void save()}>Save draft</Button>
            )}
          </div>
        }
      />
      <ErrorLine>{err}</ErrorLine>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <section className="space-y-3">
            <label className="text-section-title">Customer</label>
            <input list="billing-contacts" className={inputCls} placeholder="Search name or +phone"
              value={contact?.name ? `${contact.name}  ${contact.phone}` : q || doc.contact_id}
              onChange={(e) => {
                const v = e.target.value
                setQ(v)
                const hit = contacts.find((c) => v.includes(c.id) || v.includes(c.phone) || (c.name && v.startsWith(c.name)))
                if (hit) patch({ contact_id: hit.id, contact: hit })
                else patch({ contact_id: v })
              }} />
            <datalist id="billing-contacts">
              {contacts.map((c) => <option key={c.id} value={`${c.name || c.phone}  ${c.phone}`}>{c.email}</option>)}
            </datalist>
            <Input value={doc.title || ""} onChange={(e) => patch({ title: e.target.value })} placeholder="Title (optional)" />
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-section-title">Line items</div>
              <Button type="button" variant="outline" size="xs" onClick={() => patch({ lines: [...doc.lines, emptyLine()] })}><Plus className="size-3.5" /> Add</Button>
            </div>
            {catalog.length > 0 ? (
              <select className={inputCls} defaultValue="" onChange={(e) => {
                const item = catalog.find((c) => c.id === e.target.value)
                e.currentTarget.selectedIndex = 0
                if (!item) return
                patch({ lines: [...doc.lines, { ...emptyLine(), name: item.name, description: item.description || "", unit_price_cents: item.unit_price_cents, catalog_item_id: item.id, amount_cents: item.unit_price_cents }] })
              }}>
                <option value="">Add from catalog…</option>
                {catalog.map((c) => <option key={c.id} value={c.id}>{c.name} — {money(c.unit_price_cents)}</option>)}
              </select>
            ) : null}
            <ul className="divide-y divide-border border-y border-border">
              {doc.lines.map((l, i) => (
                <li key={i} className="space-y-2 py-3">
                  <div className="flex gap-2">
                    <Input className="flex-1" value={l.name} placeholder="Name" onChange={(e) => setLine(i, { name: e.target.value })} />
                    <button type="button" className="text-muted-foreground hover:text-destructive" aria-label="Remove" onClick={() => patch({ lines: doc.lines.filter((_, n) => n !== i) })}><Trash2 className="size-4" /></button>
                  </div>
                  <Input value={l.description || ""} placeholder="Description" onChange={(e) => setLine(i, { description: e.target.value })} />
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Input type="number" min={0} step={0.25} value={l.quantity_milli / 1000} onChange={(e) => setLine(i, { quantity_milli: Math.round(Number(e.target.value) * 1000) })} aria-label="Quantity" />
                    <Input type="number" min={0} step={0.01} value={(l.unit_price_cents / 100).toFixed(2)} onChange={(e) => setLine(i, { unit_price_cents: Math.round(Number(e.target.value) * 100) })} aria-label="Price" />
                    <Input value={l.option_group || ""} placeholder="Option group" onChange={(e) => setLine(i, { option_group: e.target.value })} />
                    <label className="flex h-9 items-center gap-2 text-sm text-muted-foreground">
                      <Switch checked={!!l.optional} onCheckedChange={(v) => setLine(i, { optional: v, selected: v ? !!l.selected : true })} /> Optional
                    </label>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Discount
              <Input type="number" min={0} step={0.01} className="mt-1" value={(doc.discount_cents / 100).toFixed(2)} onChange={(e) => patch({ discount_cents: Math.round(Number(e.target.value) * 100) })} />
            </label>
            {isEst ? (
              <>
                <label className="text-sm">Deposit
                  <div className="mt-1 flex gap-2">
                    <select className={inputCls} value={doc.deposit_kind} onChange={(e) => patch({ deposit_kind: e.target.value })}>
                      <option value="none">None</option>
                      <option value="percent">Percent</option>
                      <option value="fixed">Fixed</option>
                    </select>
                    {doc.deposit_kind !== "none" ? <Input type="number" min={0} value={doc.deposit_value} onChange={(e) => patch({ deposit_value: Number(e.target.value) })} /> : null}
                  </div>
                </label>
                <label className="text-sm">Expires
                  <Input className="mt-1" type="date" value={((doc as Estimate).expires_at || "").slice(0, 10)} onChange={(e) => patch({ expires_at: e.target.value ? `${e.target.value}T00:00:00Z` : null } as Partial<Doc>)} />
                </label>
              </>
            ) : (
              <>
                <label className="text-sm">Due date
                  <Input className="mt-1" type="date" value={((doc as Invoice).due_date || "").slice(0, 10)} onChange={(e) => patch({ due_date: e.target.value ? `${e.target.value}T00:00:00Z` : null } as Partial<Doc>)} />
                </label>
                <label className="text-sm">Appointment id
                  <Input className="mt-1" value={(doc as Invoice).appointment_id || ""} onChange={(e) => patch({ appointment_id: e.target.value || null } as Partial<Doc>)} placeholder="ap_…" />
                </label>
              </>
            )}
            <label className="text-sm sm:col-span-2">Notes
              <textarea className={`${areaCls} mt-1`} value={doc.notes || ""} onChange={(e) => patch({ notes: e.target.value })} />
            </label>
            <label className="text-sm sm:col-span-2">{isEst ? "Terms" : "Footer"}
              <textarea className={`${areaCls} mt-1`} value={(isEst ? doc.terms : (doc as Invoice).footer) || ""} onChange={(e) => patch(isEst ? { terms: e.target.value } : { footer: e.target.value } as Partial<Doc>)} />
            </label>
          </section>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || locked}>{busy ? "Saving…" : "Save"}</Button>
            {doc.id && isEst && doc.status !== "converted" && doc.status !== "archived" ? (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => act(`estimates/${doc.id}/archive`, {}, "Archived")}>Archive</Button>
            ) : null}
            {doc.id && !isEst && doc.status !== "paid" && doc.status !== "void" ? (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => { if (confirm("Void this invoice? It cannot be deleted.")) act(`invoices/${doc.id}/void`, {}, "Voided") }}>Void</Button>
            ) : null}
          </div>

          {doc.id && (doc.timeline?.length || !isEst && (doc as Invoice).payments?.length) ? (
            <section>
              <div className="text-section-title">Activity</div>
              <ol className="mt-3 divide-y divide-border border-y border-border">
                {(doc.timeline || []).map((ev) => (
                  <li key={ev.id} className="flex justify-between gap-3 py-3 text-sm">
                    <span>{ev.summary}</span>
                    <span className="shrink-0 text-meta text-muted-foreground">{shortDate(ev.at)} <AgentMark by={ev.actor} /></span>
                  </li>
                ))}
              </ol>
              {doc.contact?.id ? <p className="mt-3 text-sm"><Link className="text-primary underline-offset-4 hover:underline" href={`/app/agent-lab/contacts/${doc.contact.id}`}>Open in CRM</Link></p> : null}
            </section>
          ) : null}
        </form>

        <div className="lg:sticky lg:top-20">
          <p className="mb-3 text-meta text-muted-foreground">Live document</p>
          {preview ? (
            <div className="shadow-sm transition-transform duration-300 ease-out-soft hover:-translate-y-px">
              <Document kind={kind} doc={preview as Estimate & Invoice} branding={brand} />
            </div>
          ) : null}
        </div>
      </div>

      <Sheet open={payOpen} onOpenChange={setPayOpen}>
        <SheetContent>
          <SheetHeader><SheetTitle>Record a payment</SheetTitle></SheetHeader>
          <div className="space-y-3 p-4">
            <Input type="number" min={0} step={0.01} placeholder="Amount" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} />
            <select className={inputCls} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              <option value="cash">Cash</option>
              <option value="check">Check</option>
              <option value="other">Other</option>
              <option value="card">Card (already collected)</option>
            </select>
            <Button disabled={busy} onClick={async () => {
              await act(`invoices/${doc.id}/payments`, { amount: Number(payAmt), method: payMethod }, "Payment recorded")
              setPayOpen(false)
            }}>Save payment</Button>
            <p className="text-meta text-muted-foreground">Card payments through the customer&apos;s own Stripe will appear automatically once Payments is connected. PAY_LIVE is off, so the public Pay button is test mode only.</p>
          </div>
        </SheetContent>
      </Sheet>
    </BillingPage>
  )
}
