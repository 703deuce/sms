"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { PageHeader } from "@/components/app/page-primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { billing, useBillingLive } from "@/lib/billing/client"
import type { Branding, CatalogItem, Contact, Estimate, Invoice, Line, Section } from "@/lib/billing/types"
import { shortDate } from "@/lib/billing/format"
import { AgentMark, BillingPage, ErrorLine, areaCls, inputCls } from "./ui"
import { Document, type DocShape } from "./document"
import { ItemsTab, emptyLine } from "./editor-items"
import { ProposalTab } from "./editor-proposal"
import { EstimateInsights, InvoiceJourney } from "./editor-insights"
import { TemplateGallery } from "./template-gallery"
import { Link2, FileDown } from "lucide-react"
import { toast } from "sonner"

type Kind = "estimate" | "invoice"
type Doc = (Estimate | Invoice) & { lines: Line[]; deposit_kind?: string; deposit_value?: number }
type SavedTemplate = { id: string; name: string }

export function Editor({ kind, id }: { kind: Kind; id?: string }) {
  const router = useRouter()
  const isEst = kind === "estimate"
  const listHref = isEst ? "/app/agent-lab/estimates" : "/app/agent-lab/invoices"
  const [doc, setDoc] = useState<Doc | null>(id ? null : {
    id: "", number: "Draft", status: "draft", currency: "usd", title: "", contact_id: "",
    lines: [emptyLine()], subtotal_cents: 0, discount_cents: 0, tax_cents: 0, total_cents: 0,
    deposit_kind: "none", deposit_value: 0, deposit_cents: 0, notes: "", terms: "",
    amount_paid_cents: 0, amount_due_cents: 0, created_at: new Date().toISOString(),
    created_by: "owner", public_token: "", view_count: 0, updated_at: "", sections: [],
  } as Doc)
  const [contacts, setContacts] = useState<Contact[]>([])
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [branding, setBranding] = useState<Branding | null>(null)
  const [pastEstimates, setPast] = useState<Estimate[]>([])
  const [saved, setSaved] = useState<SavedTemplate[]>([])
  const [q, setQ] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [payAmt, setPayAmt] = useState("")
  const [payMethod, setPayMethod] = useState("check")
  const [tab, setTab] = useState("details")

  const load = useCallback(async () => {
    try {
      const [cts, cat, tp] = await Promise.all([
        billing<{ items: Contact[] }>("contacts"),
        billing<{ items: CatalogItem[] }>("catalog"),
        billing<{ branding: Branding }>("templates"),
      ])
      setContacts(cts.items)
      setCatalog(cat.items)
      setBranding(tp.branding)
      if (id) {
        if (isEst) setDoc((await billing<{ estimate: Estimate }>(`estimates/${id}`)).estimate as Doc)
        else setDoc((await billing<{ invoice: Invoice }>(`invoices/${id}`)).invoice as Doc)
      }
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load")
    }
  }, [id, isEst])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (id || !isEst) return
    void Promise.all([billing<{ items: Estimate[] }>("estimates?view=all"), billing<{ templates: SavedTemplate[] }>("estimate-templates")]).then(([p, s]) => { setPast(p.items.slice(0, 30)); setSaved(s.templates) }).catch(() => {})
  }, [id, isEst])
  useBillingLive(() => { if (id) void load() })

  const patch = (p: Partial<Doc>) => setDoc((d) => (d ? ({ ...d, ...p } as Doc) : d))

  async function save(extra?: Record<string, unknown>) {
    if (!doc) return null
    setBusy(true)
    try {
      const contact = doc.contact_id || q
      const body = {
        contact_id: contact, title: doc.title, notes: doc.notes, terms: doc.terms,
        discount_cents: doc.discount_cents, deal_id: doc.deal_id, template_id: doc.template_id ?? "",
        lines: doc.lines.filter((l) => l.name.trim()).map((l) => ({
          name: l.name, description: l.description, quantity_milli: l.quantity_milli,
          unit_price_cents: l.unit_price_cents, optional: l.optional, selected: l.selected,
          option_group: l.option_group || null, catalog_item_id: l.catalog_item_id,
          cost_cents: l.cost_cents ?? null, kind: l.kind || "other", photo_id: l.photo_id ?? null, qty_editable: !!l.qty_editable,
        })),
        ...(isEst ? {
          deposit_kind: doc.deposit_kind, deposit_value: doc.deposit_value, expires_at: (doc as Estimate).expires_at, chosen_option_group: (doc as Estimate).chosen_option_group,
          sections: (doc as Estimate).sections ?? [], financing_on: (doc as Estimate).financing_on ?? true,
        } : {
          due_date: (doc as Invoice).due_date, appointment_id: (doc as Invoice).appointment_id, footer: (doc as Invoice).footer,
        }),
        ...extra,
      }
      const r = doc.id
        ? await billing<{ estimate?: Estimate; invoice?: Invoice }>(`${isEst ? "estimates" : "invoices"}/${doc.id}`, { method: "PATCH", body })
        : await billing<{ estimate?: Estimate; invoice?: Invoice }>(isEst ? "estimates" : "invoices", { method: "POST", body })
      const savedDoc = (r.estimate || r.invoice) as Doc
      setDoc(savedDoc)
      setErr(null)
      if (!id && savedDoc.id) router.replace(`${listHref}/${savedDoc.id}`)
      return savedDoc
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
      const r = await billing<{ estimate?: Estimate; invoice?: Invoice }>(path, { method: "POST", body })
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

  const contact = useMemo(() => contacts.find((c) => c.id === doc?.contact_id) || doc?.contact, [contacts, doc])
  const preview = doc ? ({ ...doc, contact } as DocShape) : null
  const locked = !!doc && ["accepted", "converted", "paid", "void", "archived"].includes(doc.status)

  if (!doc) {
    return <BillingPage><div className="skeleton-shimmer h-96 rounded-[var(--radius-panel)]" /></BillingPage>
  }

  const estDoc = doc as Estimate
  const invDoc = doc as Invoice
  const tabs = [
    { v: "details", l: "Details" },
    { v: "items", l: "Items" },
    ...(isEst ? [{ v: "proposal", l: "Proposal" }] : []),
    { v: "design", l: "Design" },
    ...(doc.id ? [{ v: "track", l: isEst ? "Activity" : "Send and pay" }, { v: "history", l: "History" }] : []),
  ]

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
                <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={() => window.open(`/api/agent-lab/billing/${isEst ? "estimates" : "invoices"}/${doc.id}/pdf`, "_blank")}>
                  <FileDown className="size-4" /> PDF
                </Button>
                <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={() => { void navigator.clipboard.writeText((invDoc.short_url || doc.public_url) ?? ""); toast.success("Link copied") }}>
                  <Link2 className="size-4" /> Copy link
                </Button>
                {isEst && doc.status === "accepted" ? <Button size="sm" className="h-11 sm:h-9" disabled={busy} onClick={() => act(`estimates/${doc.id}/convert`, {}, "Converted")}>Convert to invoice</Button> : null}
                {isEst && doc.status !== "accepted" && doc.status !== "converted" ? <Button size="sm" className="h-11 sm:h-9" disabled={busy} onClick={() => act(`estimates/${doc.id}/send`, { channels: ["sms", "email"] }, "Sent (dry run until approved)")}>Send</Button> : null}
              </>
            ) : (
              <Button size="sm" className="h-11 sm:h-9" disabled={busy} onClick={() => void save()}>Save draft</Button>
            )}
          </div>
        }
      />
      <ErrorLine>{err}</ErrorLine>

      {!id && isEst && (saved.length > 0 || pastEstimates.length > 0) ? (
        <div className="mb-6 grid gap-3 rounded-[var(--radius-card)] border border-border p-4 sm:grid-cols-2">
          <label className="text-sm">Start from a saved template
            <select className={`${inputCls} mt-1 h-11`} defaultValue="" onChange={async (e) => { if (!e.target.value) return; const r = await billing<{ estimate: Estimate }>(`estimate-templates/${e.target.value}/use`, { method: "POST", body: {} }).catch((x: Error) => { toast.error(x.message); return null }); if (r?.estimate) router.replace(`${listHref}/${r.estimate.id}`) }}>
              <option value="">Choose a template</option>{saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="text-sm">Or copy a past estimate
            <select className={`${inputCls} mt-1 h-11`} defaultValue="" onChange={async (e) => { if (!e.target.value) return; const r = await billing<{ estimate: Estimate }>(`estimates/${e.target.value}/duplicate`, { method: "POST", body: {} }).catch((x: Error) => { toast.error(x.message); return null }); if (r?.estimate) router.replace(`${listHref}/${r.estimate.id}`) }}>
              <option value="">Choose an estimate</option>{pastEstimates.map((p) => <option key={p.id} value={p.id}>{p.number}, {p.title || p.contact?.name || "Untitled"}</option>)}
            </select>
          </label>
        </div>
      ) : null}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="min-w-0">
          <Tabs value={tab} onValueChange={setTab} className="gap-5">
            <TabsList variant="line" className="w-full justify-start overflow-x-auto border-b border-border">
              {tabs.map((x) => <TabsTrigger key={x.v} value={x.v} className="h-11 flex-none px-3">{x.l}</TabsTrigger>)}
            </TabsList>

            <TabsContent value="details" className="space-y-6">
              <section className="space-y-3">
                <label className="text-section-title" htmlFor="billing-customer">Customer</label>
                <input id="billing-customer" list="billing-contacts" className={`${inputCls} h-11`} placeholder="Search name or +phone"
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
                <Input className="h-11" value={doc.title || ""} onChange={(e) => patch({ title: e.target.value })} placeholder="Title (optional)" aria-label="Title" />
                {contact?.id ? <p className="text-sm"><Link className="text-primary underline-offset-4 hover:underline" href={`/app/agent-lab/contacts/${contact.id}`}>Open in CRM</Link></p> : null}
              </section>
              <section className="grid gap-3 sm:grid-cols-2">
                {isEst ? (
                  <>
                    <label className="text-sm">Deposit
                      <div className="mt-1 flex gap-2">
                        <select className={`${inputCls} h-11`} value={doc.deposit_kind} onChange={(e) => patch({ deposit_kind: e.target.value })}>
                          <option value="none">None</option><option value="percent">Percent</option><option value="fixed">Fixed</option>
                        </select>
                        {doc.deposit_kind !== "none" ? <Input className="h-11" type="number" min={0} value={doc.deposit_value} onChange={(e) => patch({ deposit_value: Number(e.target.value) })} aria-label="Deposit amount" /> : null}
                      </div>
                    </label>
                    <label className="text-sm">Expires
                      <Input className="mt-1 h-11" type="date" value={(estDoc.expires_at || "").slice(0, 10)} onChange={(e) => patch({ expires_at: e.target.value ? `${e.target.value}T00:00:00Z` : null } as Partial<Doc>)} />
                    </label>
                  </>
                ) : (
                  <>
                    <label className="text-sm">Due date
                      <Input className="mt-1 h-11" type="date" value={(invDoc.due_date || "").slice(0, 10)} onChange={(e) => patch({ due_date: e.target.value ? `${e.target.value}T00:00:00Z` : null } as Partial<Doc>)} />
                    </label>
                    <label className="text-sm">Appointment
                      <Input className="mt-1 h-11" value={invDoc.appointment_id || ""} onChange={(e) => patch({ appointment_id: e.target.value || null } as Partial<Doc>)} placeholder="ap_..." />
                    </label>
                  </>
                )}
                <label className="text-sm sm:col-span-2">Notes
                  <textarea className={`${areaCls} mt-1`} value={doc.notes || ""} onChange={(e) => patch({ notes: e.target.value })} />
                </label>
                <label className="text-sm sm:col-span-2">{isEst ? "Terms" : "Footer"}
                  <textarea className={`${areaCls} mt-1`} value={(isEst ? doc.terms : invDoc.footer) || ""} onChange={(e) => patch(isEst ? { terms: e.target.value } : { footer: e.target.value } as Partial<Doc>)} />
                </label>
              </section>
            </TabsContent>

            <TabsContent value="items">
              <ItemsTab lines={doc.lines} catalog={catalog} isEst={isEst} discountCents={doc.discount_cents} currency={doc.currency} onChange={(lines) => patch({ lines })} onDiscount={(c) => patch({ discount_cents: c })} />
            </TabsContent>

            {isEst ? (
              <TabsContent value="proposal">
                <ProposalTab sections={(estDoc.sections ?? []) as Section[]} title={doc.title || ""} financingOn={estDoc.financing_on ?? true}
                  onChange={(s) => patch({ sections: s } as Partial<Doc>)} onFinancing={(v) => patch({ financing_on: v } as Partial<Doc>)} />
              </TabsContent>
            ) : null}

            <TabsContent value="design" className="space-y-3">
              <p className="text-sm text-muted-foreground">Pick how this {kind} looks on the web page, in the PDF, and in the email. Logo, colors, and fonts come from <Link className="text-primary underline-offset-4 hover:underline" href="/app/agent-lab/invoices/settings?tab=templates">settings</Link>.</p>
              <TemplateGallery columns={2} withDefault value={doc.template_id} onChange={(t) => patch({ template_id: t || null } as Partial<Doc>)} branding={branding} />
            </TabsContent>

            {doc.id ? (
              <TabsContent value="track">
                {isEst ? <EstimateInsights doc={estDoc} onDoc={(e) => setDoc(e as Doc)} /> : <InvoiceJourney doc={invDoc} onDoc={(i) => setDoc(i as Doc)} onPay={() => setPayOpen(true)} />}
              </TabsContent>
            ) : null}

            {doc.id ? (
              <TabsContent value="history">
                {(doc.timeline?.length ?? 0) > 0 ? (
                  <ol className="divide-y divide-border border-y border-border">
                    {(doc.timeline || []).map((ev) => (
                      <li key={ev.id} className="flex justify-between gap-3 py-3 text-sm">
                        <span>{ev.summary}</span>
                        <span className="shrink-0 text-meta text-muted-foreground">{shortDate(ev.at)} <AgentMark by={ev.actor} /></span>
                      </li>
                    ))}
                  </ol>
                ) : <p className="text-sm text-muted-foreground">Nothing has happened yet.</p>}
              </TabsContent>
            ) : null}
          </Tabs>

          <div className="mt-6 flex flex-wrap gap-2">
            <Button type="button" className="h-11" disabled={busy || locked} onClick={() => void save()}>{busy ? "Saving" : "Save"}</Button>
            {doc.id && isEst && doc.status !== "converted" && doc.status !== "archived" ? (
              <Button type="button" variant="ghost" className="h-11" disabled={busy} onClick={() => act(`estimates/${doc.id}/archive`, {}, "Archived")}>Archive</Button>
            ) : null}
            {doc.id && !isEst && doc.status !== "paid" && doc.status !== "void" ? (
              <Button type="button" variant="ghost" className="h-11" disabled={busy} onClick={() => { if (confirm("Void this invoice? It cannot be deleted.")) act(`invoices/${doc.id}/void`, {}, "Voided") }}>Void</Button>
            ) : null}
          </div>
        </div>

        <div className="lg:sticky lg:top-20">
          <p className="mb-3 text-meta text-muted-foreground">Live document</p>
          {preview ? (
            <div className="shadow-sm transition-transform duration-300 ease-out-soft hover:-translate-y-px">
              <Document kind={kind} doc={preview} branding={branding} style={{ template: doc.template_id || undefined }} preview />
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
              <option value="zelle">Zelle</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="other">Other</option>
              <option value="card">Card (already collected)</option>
            </select>
            <Button disabled={busy} onClick={async () => {
              await act(`invoices/${doc.id}/payments`, { amount: Number(payAmt), method: payMethod }, "Payment recorded")
              setPayOpen(false)
            }}>Save payment</Button>
            <p className="text-meta text-muted-foreground">Payments customers make online through your own Stripe or Square account appear here by themselves once Payments is connected. Use this for cash, checks, and Zelle.</p>
          </div>
        </SheetContent>
      </Sheet>
    </BillingPage>
  )
}
